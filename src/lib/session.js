import Peer from 'peerjs';
import { peerIdFor } from './codes';
import { hostPlatform } from './platform';

const CHUNK_SIZE = 16 * 1024;
const MAX_BUFFER = 1_000_000;
const MAX_TEXT = 4000;

function cleanText(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
}

function safeSend(conn, payload) {
  try {
    if (conn?.open) conn.send(payload);
  } catch {
    // The data channel closed between the state check and the send.
  }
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
      return 'No device was found with this ID. Check the ID and try again.';
    case 'browser-incompatible':
      return 'This browser does not support the connection features HelpBuddy needs.';
    case 'webrtc':
      return 'This network blocked the direct connection. Try another network.';
    case 'unavailable-id':
      return 'That session code is already in use. Start a new session.';
    default:
      return error?.message || 'The connection failed. Try again.';
  }
}

export class HostSession {
  constructor({ id, password, onState, onViewerRequest, onViewerJoined, onViewerLeft, onChat, onControl, onError, onFatal }) {
    this.id = id;
    this.password = password;
    this.peerId = peerIdFor(id);
    this.callbacks = { onState, onViewerRequest, onViewerJoined, onViewerLeft, onChat, onControl, onError, onFatal };
    this.peer = null;
    this.pending = null;
    this.active = null;
    this.pendingTimer = null;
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
        this.callbacks.onFatal(friendlyPeerError(error));
      } else if (!this.wasOnline && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(error.type)) {
        this.callbacks.onFatal(friendlyPeerError(error));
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
      if (String(meta.password ?? '') !== String(this.password)) {
        safeSend(conn, { t: 'auth-failed' });
        window.setTimeout(() => conn.close(), 250);
        return;
      }
      if (this.active || this.pending) {
        safeSend(conn, { t: 'busy' });
        window.setTimeout(() => conn.close(), 250);
        return;
      }
      this.pending = conn;
      this.callbacks.onViewerRequest({ peer: conn.peer });
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = window.setTimeout(() => {
        if (this.pending === conn) {
          safeSend(conn, { t: 'request-expired' });
          this.pending = null;
          this.callbacks.onViewerRequest(null);
          window.setTimeout(() => conn.close(), 250);
        }
      }, 60_000);
    });

    conn.on('data', (data) => this.handleData(conn, data));
    conn.on('close', () => this.handleClose(conn));
    conn.on('error', () => {
      // Close events handle cleanup. Connection errors can also be harmless.
    });
  }

  handleData(conn, data) {
    if (this.destroyed || isBinary(data) || !data || typeof data !== 'object') return;
    if (conn !== this.active) return;
    if (data.t === 'chat') {
      const text = cleanText(data.text);
      if (text) this.callbacks.onChat({ from: 'viewer', text });
    } else if (data.t === 'control' && this.controlAllowed) {
      this.callbacks.onControl(data);
    } else if (data.t === 'bye') {
      conn.close();
    }
  }

  handleClose(conn) {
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

  accept() {
    if (!this.pending) return false;
    window.clearTimeout(this.pendingTimer);
    const conn = this.pending;
    this.pending = null;
    this.active = conn;
    this.controlAllowed = false;
    this.controlReason = '';
    safeSend(conn, { t: 'accepted', platform: hostPlatform(), control: false });
    this.callbacks.onViewerJoined();
    return true;
  }

  reject() {
    if (!this.pending) return;
    window.clearTimeout(this.pendingTimer);
    const conn = this.pending;
    this.pending = null;
    safeSend(conn, { t: 'rejected' });
    window.setTimeout(() => conn.close(), 250);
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
    window.clearTimeout(this.retryTimer);
    if (this.active?.open) safeSend(this.active, { t: 'ended' });
    try {
      this.pending?.close();
      this.active?.close();
      this.peer?.destroy();
    } catch {
      // The peer may already be gone.
    }
    this.pending = null;
    this.active = null;
  }
}

export class ViewerSession {
  constructor({ hostId, password, onState, onAccepted, onFrame, onChat, onControlState, onCaptureError, onCaptureStarted, onEnded, onError }) {
    this.hostId = hostId;
    this.password = password;
    this.peerId = peerIdFor(hostId);
    this.callbacks = { onState, onAccepted, onFrame, onChat, onControlState, onCaptureError, onCaptureStarted, onEnded, onError };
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
        metadata: { role: 'viewer', password: this.password, platform: hostPlatform() },
      });
      this.conn = conn;
      this.bindConnection(conn);
    });

    peer.on('error', (error) => {
      if (this.destroyed || this.ended) return;
      if (error.type === 'peer-unavailable') {
        this.finish('not-found', 'No device was found with this ID. Check the ID and try again.');
      } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(error.type)) {
        this.finish(error.type, friendlyPeerError(error));
      } else {
        this.callbacks.onError(friendlyPeerError(error));
      }
    });
  }

  bindConnection(conn) {
    conn.on('open', () => {
      if (this.destroyed || this.accepted) return;
      this.callbacks.onState('waiting');
    });
    conn.on('data', (data) => {
      this.dataChain = this.dataChain.then(() => this.handleData(data)).catch(() => {});
    });
    conn.on('close', () => {
      if (this.destroyed || this.ended) return;
      if (this.accepted) this.finish('closed', 'The connection to the host was lost.');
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
        this.hostPlatform = data.platform || 'windows';
        this.callbacks.onState('connected');
        this.callbacks.onAccepted({ platform: this.hostPlatform, control: this.controlAllowed });
        break;
      }
      case 'control-state': {
        this.controlAllowed = Boolean(data.allowed);
        if (data.platform) this.hostPlatform = data.platform;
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
      case 'auth-failed':
        this.finish('auth', 'The password is not correct. Check it and try again.');
        break;
      case 'rejected':
        this.finish('rejected', 'The host declined the connection.');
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
