import Peer from 'peerjs';
import { peerIdFor } from './codes';
import { hostPlatform } from './platform';

const CHUNK_SIZE = 16 * 1024;
const MAX_BUFFER = 1_000_000;
const MAX_TEXT = 4000;
const MAX_PASSWORD_ATTEMPTS = 5;
const AUTH_TIMEOUT = 45_000;
const REQUEST_TIMEOUT = 60_000;
const PLATFORMS = ['windows', 'android', 'web'];

function cleanText(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
}

function cleanName(value) {
  return String(value ?? '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 60);
}

function cleanPlatform(value) {
  return PLATFORMS.includes(value) ? value : 'windows';
}

function safeSend(conn, payload) {
  try {
    if (conn?.open) conn.send(payload);
  } catch {
    // The data channel closed between the state check and the send.
  }
}

function closeSoon(conn) {
  window.setTimeout(() => {
    try {
      conn.close();
    } catch {
      // The channel may already be closed.
    }
  }, 250);
}

function isBinary(data) {
  return (
    data instanceof ArrayBuffer ||
    ArrayBuffer.isView(data) ||
    (typeof Blob !== 'undefined' && data instanceof Blob)
  );
}

async function binaryToBytes(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof Blob !== 'undefined' && data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  return null;
}

export function friendlyPeerError(error) {
  switch (error?.type) {
    case 'network':
    case 'disconnected':
      return 'Cannot reach the connection service. Check your internet connection.';
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'The connection service is busy. Wait a moment and try again.';
    case 'peer-unavailable':
      return 'No device was found with this ID. Make sure HelpBuddy is open on that device.';
    case 'browser-incompatible':
      return 'This browser does not support the connection features HelpBuddy needs.';
    case 'webrtc':
      return 'This network blocked the direct connection. Try another network.';
    case 'unavailable-id':
      return 'This device ID could not be used. HelpBuddy will try a new one.';
    default:
      return error?.message || 'The connection failed. Try again.';
  }
}

/**
 * Host side. The host keeps one stable ID. A viewer connects and sends an
 * access request over the encrypted data channel. The host chooses the
 * permission (view only or full control) in the approval dialog. If the host
 * set an unattended password, the correct password is accepted at once with
 * full control and no dialog.
 */
export class HostSession {
  constructor({
    id,
    getPassword,
    getDeviceName,
    onState,
    onViewerRequest,
    onViewerJoined,
    onViewerLeft,
    onChat,
    onControl,
    onError,
    onFatal,
  }) {
    this.id = id;
    this.peerId = peerIdFor(id);
    this.getPassword = typeof getPassword === 'function' ? getPassword : () => '';
    this.getDeviceName = typeof getDeviceName === 'function' ? getDeviceName : () => '';
    this.callbacks = {
      onState,
      onViewerRequest,
      onViewerJoined,
      onViewerLeft,
      onChat,
      onControl,
      onError,
      onFatal,
    };
    this.peer = null;
    this.pending = null;
    this.active = null;
    this.auth = null;
    this.pendingTimer = null;
    this.authTimer = null;
    this.retryTimer = null;
    this.controlAllowed = false;
    this.controlReason = '';
    this.frameId = 0;
    this.destroyed = false;
    this.wasOnline = false;
  }

  start() {
    const peer = new Peer(this.peerId, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.wasOnline = true;
      this.callbacks.onState('online');
    });

    peer.on('connection', (conn) => this.handleConnection(conn));

    peer.on('disconnected', () => {
      if (this.destroyed) return;
      this.callbacks.onState('reconnecting');
      window.clearTimeout(this.retryTimer);
      this.retryTimer = window.setTimeout(() => {
        if (!this.destroyed && this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch {
            // A later reconnect attempt can still succeed.
          }
        }
      }, 1500);
    });

    peer.on('error', (error) => {
      if (this.destroyed) return;
      if (error.type === 'unavailable-id') {
        this.callbacks.onFatal(friendlyPeerError(error), 'unavailable-id');
      } else if (!this.wasOnline && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(error.type)) {
        this.callbacks.onFatal(friendlyPeerError(error), error.type);
      } else if (!['peer-unavailable', 'disconnected'].includes(error.type)) {
        this.callbacks.onError(friendlyPeerError(error));
      }
    });
  }

  handleConnection(conn) {
    conn.on('open', () => {
      if (this.destroyed) {
        conn.close();
        return;
      }
      const meta = conn.metadata || {};
      if (meta.role !== 'viewer') {
        conn.close();
        return;
      }
      if (this.active || this.pending || this.auth) {
        safeSend(conn, { t: 'busy' });
        closeSoon(conn);
        return;
      }
      const auth = { conn, attempts: 0, name: '', platform: 'windows' };
      this.auth = auth;
      this.authTimer = window.setTimeout(() => {
        if (this.auth === auth) {
          this.auth = null;
          safeSend(conn, { t: 'request-expired' });
          closeSoon(conn);
        }
      }, AUTH_TIMEOUT);
    });

    conn.on('data', (data) => this.handleData(conn, data));
    conn.on('close', () => this.handleClose(conn));
    conn.on('error', () => {
      // Close events handle cleanup. Connection errors can also be harmless.
    });
  }

  clearAuth() {
    window.clearTimeout(this.authTimer);
    this.authTimer = null;
    this.auth = null;
  }

  handleData(conn, data) {
    if (this.destroyed || isBinary(data) || !data || typeof data !== 'object') return;

    if (conn === this.active) {
      if (data.t === 'chat') {
        const text = cleanText(data.text);
        if (text) this.callbacks.onChat({ from: 'viewer', text });
      } else if (data.t === 'control' && this.controlAllowed) {
        this.callbacks.onControl(data);
      } else if (data.t === 'bye') {
        conn.close();
      }
      return;
    }

    if (conn === this.pending) {
      if (data.t === 'bye') conn.close();
      return;
    }

    if (this.auth?.conn === conn) {
      if (data.t === 'access-request') this.handleAccessRequest(conn, data);
      else if (data.t === 'bye') conn.close();
    }
  }

  handleAccessRequest(conn, data) {
    const auth = this.auth;
    if (!auth || auth.conn !== conn) return;

    auth.name = cleanName(data.name);
    auth.platform = cleanPlatform(data.platform);

    const password = String(this.getPassword() || '');
    if (password) {
      if (String(data.password ?? '') === password) {
        this.clearAuth();
        this.activate(conn, { control: true, unattended: true });
        return;
      }
      auth.attempts += 1;
      if (auth.attempts >= MAX_PASSWORD_ATTEMPTS) {
        this.clearAuth();
        safeSend(conn, { t: 'rejected', message: 'Too many wrong passwords. Ask the host to try again.' });
        closeSoon(conn);
      } else {
        safeSend(conn, { t: 'password-required', wrong: Boolean(data.password) });
      }
      return;
    }

    this.clearAuth();
    this.pending = conn;
    this.callbacks.onViewerRequest({
      peer: conn.peer,
      name: auth.name || 'A helper',
      platform: auth.platform,
    });
    window.clearTimeout(this.pendingTimer);
    this.pendingTimer = window.setTimeout(() => {
      if (this.pending === conn) {
        safeSend(conn, { t: 'request-expired' });
        this.pending = null;
        this.callbacks.onViewerRequest(null);
        closeSoon(conn);
      }
    }, REQUEST_TIMEOUT);
  }

  activate(conn, { control, unattended }) {
    window.clearTimeout(this.pendingTimer);
    this.pending = null;
    this.active = conn;
    this.controlAllowed = Boolean(control);
    this.controlReason = '';
    safeSend(conn, {
      t: 'accepted',
      platform: hostPlatform(),
      control: this.controlAllowed,
      unattended: Boolean(unattended),
      deviceName: cleanName(this.getDeviceName()),
    });
    this.callbacks.onViewerJoined({ control: this.controlAllowed, unattended: Boolean(unattended) });
  }

  handleClose(conn) {
    if (this.auth?.conn === conn) {
      this.clearAuth();
    }
    if (this.pending === conn) {
      window.clearTimeout(this.pendingTimer);
      this.pending = null;
      this.callbacks.onViewerRequest(null);
    }
    if (this.active === conn) {
      this.active = null;
      this.controlAllowed = false;
      this.callbacks.onViewerLeft();
    }
  }

  /** Accepts the waiting helper. Pass true to allow full control. */
  accept(control = false) {
    if (!this.pending) return false;
    this.activate(this.pending, { control: Boolean(control), unattended: false });
    return true;
  }

  reject(message = '') {
    if (!this.pending) return;
    window.clearTimeout(this.pendingTimer);
    const conn = this.pending;
    this.pending = null;
    safeSend(conn, message ? { t: 'rejected', message: cleanText(message) } : { t: 'rejected' });
    closeSoon(conn);
  }

  setControl(allowed, reason = '') {
    this.controlAllowed = Boolean(allowed);
    this.controlReason = reason || '';
    if (this.active) {
      safeSend(this.active, {
        t: 'control-state',
        allowed: this.controlAllowed,
        platform: hostPlatform(),
        reason: this.controlReason,
      });
    }
  }

  disconnectViewer() {
    if (!this.active) return;
    const conn = this.active;
    safeSend(conn, { t: 'ended' });
    window.setTimeout(() => {
      try {
        conn.close();
      } catch {
        // The viewer may have closed the channel first.
      }
    }, 150);
  }

  notifyCaptureError(message) {
    if (this.active) safeSend(this.active, { t: 'capture-error', message: cleanText(message) || 'The host could not share the screen.' });
  }

  notifyCaptureStarted() {
    if (this.active) safeSend(this.active, { t: 'capture-started' });
  }

  sendChat(text) {
    const value = cleanText(text);
    if (!value || !this.active) return false;
    safeSend(this.active, { t: 'chat', text: value });
    return true;
  }

  sendFrame(buffer) {
    const conn = this.active;
    if (this.destroyed || !conn?.open) return false;
    if ((conn.bufferSize || 0) > MAX_BUFFER) return false;
    const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    if (!bytes.byteLength) return false;
    const id = (this.frameId += 1);
    try {
      conn.send({ t: 'frame-start', id, total: bytes.byteLength });
      for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
        const chunk = bytes.slice(offset, offset + CHUNK_SIZE);
        conn.send(chunk.buffer);
      }
      conn.send({ t: 'frame-end', id });
      return true;
    } catch {
      return false;
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    window.clearTimeout(this.pendingTimer);
    window.clearTimeout(this.authTimer);
    window.clearTimeout(this.retryTimer);
    if (this.active?.open) safeSend(this.active, { t: 'ended' });
    try {
      this.auth?.conn?.close();
      this.pending?.close();
      this.active?.close();
      this.peer?.destroy();
    } catch {
      // The peer may already be gone.
    }
    this.auth = null;
    this.pending = null;
    this.active = null;
  }
}

/**
 * Viewer side. The viewer enters the host's 9-digit ID. If the host has an
 * unattended password, the host answers "password-required" and the viewer
 * enters the password. Otherwise the host approves the request and picks the
 * permission.
 */
export class ViewerSession {
  constructor({
    hostId,
    name,
    onState,
    onAccepted,
    onPasswordRequired,
    onFrame,
    onChat,
    onControlState,
    onCaptureError,
    onCaptureStarted,
    onEnded,
    onError,
  }) {
    this.hostId = hostId;
    this.peerId = peerIdFor(hostId);
    this.viewerName = cleanName(name) || 'A helper';
    this.password = '';
    this.callbacks = {
      onState,
      onAccepted,
      onPasswordRequired,
      onFrame,
      onChat,
      onControlState,
      onCaptureError,
      onCaptureStarted,
      onEnded,
      onError,
    };
    this.peer = null;
    this.conn = null;
    this.accepted = false;
    this.controlAllowed = false;
    this.hostPlatform = 'windows';
    this.frameState = null;
    this.dataChain = Promise.resolve();
    this.destroyed = false;
    this.ended = false;
  }

  start() {
    const peer = new Peer(undefined, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      const conn = peer.connect(this.peerId, {
        reliable: true,
        metadata: { role: 'viewer' },
      });
      this.conn = conn;
      this.bindConnection(conn);
    });

    peer.on('error', (error) => {
      if (this.destroyed || this.ended) return;
      if (error.type === 'peer-unavailable') {
        this.finish('not-found', friendlyPeerError(error));
      } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(error.type)) {
        this.finish(error.type, friendlyPeerError(error));
      } else {
        this.callbacks.onError(friendlyPeerError(error));
      }
    });
  }

  sendAccessRequest() {
    if (!this.conn?.open || this.destroyed) return;
    safeSend(this.conn, {
      t: 'access-request',
      name: this.viewerName,
      platform: hostPlatform(),
      password: this.password,
    });
  }

  /** Sends the unattended password to the host. */
  submitPassword(password) {
    if (this.destroyed || this.accepted || !this.conn?.open) return false;
    this.password = String(password ?? '').replace(/\D/g, '').slice(0, 12);
    this.sendAccessRequest();
    return true;
  }

  bindConnection(conn) {
    conn.on('open', () => {
      if (this.destroyed || this.accepted) return;
      this.callbacks.onState('waiting');
      this.sendAccessRequest();
    });
    conn.on('data', (data) => {
      this.dataChain = this.dataChain.then(() => this.handleData(data)).catch(() => {});
    });
    conn.on('close', () => {
      if (this.destroyed || this.ended) return;
      if (this.accepted) this.finish('closed', 'The connection to the device was lost.');
      else this.finish('closed', 'The connection could not be established.');
    });
    conn.on('error', () => {
      // A close event follows and gives the user a clean message.
    });
  }

  async handleData(data) {
    if (this.destroyed) return;
    if (isBinary(data)) {
      const bytes = await binaryToBytes(data);
      const frame = this.frameState;
      if (!frame || !bytes) return;
      if (frame.offset + bytes.byteLength > frame.total) {
        this.frameState = null;
        return;
      }
      frame.buffer.set(bytes, frame.offset);
      frame.offset += bytes.byteLength;
      return;
    }
    if (!data || typeof data !== 'object') return;

    switch (data.t) {
      case 'frame-start': {
        const total = Number(data.total);
        if (Number.isFinite(total) && total > 0 && total <= 8_000_000) {
          this.frameState = { id: data.id, total, offset: 0, buffer: new Uint8Array(total) };
        } else {
          this.frameState = null;
        }
        break;
      }
      case 'frame-end': {
        const frame = this.frameState;
        this.frameState = null;
        if (frame && frame.id === data.id && frame.offset === frame.total) {
          this.callbacks.onFrame(frame.buffer.buffer);
        }
        break;
      }
      case 'accepted': {
        this.accepted = true;
        this.controlAllowed = Boolean(data.control);
        this.hostPlatform = cleanPlatform(data.platform);
        this.callbacks.onState('connected');
        this.callbacks.onAccepted({
          platform: this.hostPlatform,
          control: this.controlAllowed,
          unattended: Boolean(data.unattended),
          deviceName: cleanName(data.deviceName),
        });
        break;
      }
      case 'password-required':
        this.callbacks.onPasswordRequired(Boolean(data.wrong));
        break;
      case 'control-state': {
        this.controlAllowed = Boolean(data.allowed);
        if (data.platform) this.hostPlatform = cleanPlatform(data.platform);
        this.callbacks.onControlState({ allowed: this.controlAllowed, platform: this.hostPlatform, reason: data.reason || '' });
        break;
      }
      case 'chat': {
        const text = cleanText(data.text);
        if (text) this.callbacks.onChat({ from: 'host', text });
        break;
      }
      case 'capture-start':
      case 'capture-started':
        this.callbacks.onCaptureStarted?.();
        break;
      case 'capture-error':
        this.callbacks.onCaptureError?.(cleanText(data.message) || 'The host could not share the screen.');
        break;
      case 'rejected':
        this.finish('rejected', cleanText(data.message) || 'The host declined the connection.');
        break;
      case 'busy':
        this.finish('busy', 'This device already has an active helper.');
        break;
      case 'request-expired':
        this.finish('expired', 'The request expired before the host answered.');
        break;
      case 'ended':
        this.finish('ended', 'The host ended the session.');
        break;
      default:
        break;
    }
  }

  finish(reason, message) {
    if (this.ended || this.destroyed) return;
    this.ended = true;
    this.callbacks.onEnded({ reason, message });
  }

  sendChat(text) {
    const value = cleanText(text);
    if (!this.accepted || !this.conn?.open || !value) return false;
    safeSend(this.conn, { t: 'chat', text: value });
    return true;
  }

  sendControl(payload) {
    if (!this.accepted || !this.controlAllowed || !this.conn?.open) return false;
    try {
      this.conn.send({ ...payload, t: 'control' });
      return true;
    } catch {
      return false;
    }
  }

  destroy(sendBye = true) {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      if (sendBye && this.conn?.open) safeSend(this.conn, { t: 'bye' });
      this.conn?.close();
      this.peer?.destroy();
    } catch {
      // The peer may already be gone.
    }
    this.conn = null;
    this.frameState = null;
  }
}
