import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HostSession, ViewerSession } from './lib/session';
import { digitsOnly, formatId, formatPassword } from './lib/codes';
import { startScreenPipeline } from './lib/bridge';
import {
  hasAndroidBridge,
  hasElectron,
  hostPlatform,
  onFullscreenChange,
  platformLabel,
  setFullscreen as setNativeFullscreen,
} from './lib/platform';
import { controlEventToWindowsLine } from './lib/windowsControl';
import {
  loadDevice,
  loadRecentDevices,
  loadTheme,
  loadUnattendedPassword,
  removeRecentDevice,
  replaceDeviceId,
  saveRecentDevice,
  saveTheme,
  saveUnattendedPassword,
} from './lib/device';
import { Brand, LogoMark } from './components/Logo';
import ChatPanel from './components/ChatPanel';
import RemoteStage from './components/RemoteStage';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DeviceIcon,
  HistoryIcon,
  KeyIcon,
  LinkIcon,
  LockIcon,
  MaximizeIcon,
  MinimizeIcon,
  MonitorIcon,
  MoonIcon,
  MouseIcon,
  ShieldIcon,
  SparkleIcon,
  SunIcon,
  UsersIcon,
  XIcon,
  KeyboardIcon,
} from './components/Icons';

const PLATFORM = hostPlatform();
let messageSequence = 0;

function makeMessage(from, text) {
  messageSequence += 1;
  return {
    id: `msg-${Date.now()}-${messageSequence}`,
    from,
    text,
    at: new Date(),
  };
}

function systemPrefersDark() {
  try {
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

function recentWhen(at) {
  if (!at) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `Today, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function SessionHeader({
  statusLabel,
  statusTone,
  dot,
  onLeave,
  theme,
  onToggleTheme,
  isFullscreen,
  onToggleFullscreen,
}) {
  return (
    <header className="topbar">
      <Brand compact />
      <div className="topbar-right">
        <span className={`status-pill tone-${statusTone}`}>
          {dot && <span className="status-dot" />}
          {statusLabel}
        </span>
        <button
          type="button"
          className="icon-button topbar-icon"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
        >
          {theme === 'dark' ? <SunIcon width={18} height={18} /> : <MoonIcon width={18} height={18} />}
        </button>
        <button
          type="button"
          className="icon-button topbar-icon"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          title={isFullscreen ? 'Exit full screen' : 'Full screen'}
        >
          {isFullscreen ? <MinimizeIcon width={18} height={18} /> : <MaximizeIcon width={18} height={18} />}
        </button>
        <button type="button" className="btn btn-quiet btn-small" onClick={onLeave}>
          End session
        </button>
      </div>
    </header>
  );
}

function RequestModal({ request, onAccept, onReject }) {
  const platform = request?.platform || 'windows';
  const helperName = request?.name || 'A helper';
  const detail =
    platform === 'android'
      ? 'The helper uses an Android device. Your screen sharing prompt comes next.'
      : platform === 'windows'
        ? 'The helper uses a Windows PC. Your screen sharing starts after you choose.'
        : 'The helper uses a web browser. Your screen sharing starts after you choose.';
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal-card request-card" role="dialog" aria-modal="true" aria-labelledby="request-title">
        <div className="request-pulse">
          <span />
          <span />
          <UsersIcon width={28} height={28} />
        </div>
        <p className="eyebrow">Connection request</p>
        <h2 id="request-title">{helperName} wants to connect</h2>
        <p className="modal-copy">
          Someone entered your ID. Accept only if you expect this person. Choose what they can do.
        </p>
        <p className="modal-detail"><MonitorIcon width={17} height={17} /> {detail}</p>
        <div className="permission-choices">
          <button type="button" className="permission-option" onClick={() => onAccept(false)}>
            <span className="permission-icon"><MonitorIcon width={21} height={21} /></span>
            <span>
              <strong>Screen only</strong>
              <small>They can see your screen, chat, and nothing more.</small>
            </span>
          </button>
          <button type="button" className="permission-option permission-option-primary" onClick={() => onAccept(true)}>
            <span className="permission-icon"><MouseIcon width={21} height={21} /></span>
            <span>
              <strong>Complete control</strong>
              <small>They can see your screen and use your device. You can switch this off later.</small>
            </span>
          </button>
        </div>
        <div className="modal-actions modal-actions-simple">
          <button type="button" className="btn btn-quiet" onClick={onReject}>Decline</button>
        </div>
        <p className="modal-note">No password was needed because you did not set an unattended access password.</p>
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState('lobby');

  const [device, setDevice] = useState({ id: '', name: '' });
  const [recentDevices, setRecentDevices] = useState(() => loadRecentDevices());
  const [unattended, setUnattended] = useState(() => loadUnattendedPassword());
  const [unattendedEditing, setUnattendedEditing] = useState(false);
  const [unattendedInput, setUnattendedInput] = useState('');
  const [unattendedError, setUnattendedError] = useState('');

  const [themeChoice, setThemeChoice] = useState(() => loadTheme());
  const [systemDark, setSystemDark] = useState(() => systemPrefersDark());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [viewerForm, setViewerForm] = useState({ id: '' });
  const [viewerError, setViewerError] = useState('');

  const [hostInfo, setHostInfo] = useState(null);
  const [hostStatus, setHostStatus] = useState('starting');
  const [hostError, setHostError] = useState('');
  const [viewerRequest, setViewerRequest] = useState(null);
  const [viewerConnected, setViewerConnected] = useState(false);
  const [hostControl, setHostControl] = useState(false);
  const [hostMessages, setHostMessages] = useState([]);
  const [hostPreview, setHostPreview] = useState(null);
  const [shareError, setShareError] = useState('');
  const [hostNotice, setHostNotice] = useState('');
  const [copied, setCopied] = useState('');

  const [viewerStatus, setViewerStatus] = useState('idle');
  const [viewerEnd, setViewerEnd] = useState(null);
  const [viewerMessages, setViewerMessages] = useState([]);
  const [remoteFrame, setRemoteFrame] = useState(null);
  const [frameSeq, setFrameSeq] = useState(0);
  const [remoteControl, setRemoteControl] = useState({ allowed: false, platform: 'windows', reason: '' });
  const [viewerPlatform, setViewerPlatform] = useState('windows');
  const [captureError, setCaptureError] = useState('');
  const [viewerText, setViewerText] = useState('');
  const [viewerNotice, setViewerNotice] = useState('');
  const [passwordWrong, setPasswordWrong] = useState(false);

  const hostSessionRef = useRef(null);
  const viewerSessionRef = useRef(null);
  const stopCaptureRef = useRef(null);
  const captureTokenRef = useRef(0);
  const previewUrlRef = useRef(null);
  const unattendedRef = useRef(unattended);

  const theme = themeChoice || (systemDark ? 'dark' : 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    let query;
    try {
      query = window.matchMedia?.('(prefers-color-scheme: dark)');
    } catch {
      query = null;
    }
    if (!query) return undefined;
    const handler = (event) => setSystemDark(Boolean(event.matches));
    if (query.addEventListener) query.addEventListener('change', handler);
    else query.addListener?.(handler);
    return () => {
      if (query.removeEventListener) query.removeEventListener('change', handler);
      else query.removeListener?.(handler);
    };
  }, []);

  useEffect(() => {
    unattendedRef.current = unattended;
  }, [unattended]);

  useEffect(() => {
    let cancelled = false;
    loadDevice()
      .then((info) => {
        if (!cancelled) setDevice(info);
      })
      .catch(() => {
        if (!cancelled) setDevice({ id: '', name: PLATFORM === 'web' ? 'Web browser' : 'This device' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('hb-fullscreen', isFullscreen);
    return () => document.body.classList.remove('hb-fullscreen');
  }, [isFullscreen]);

  useEffect(() => onFullscreenChange((value) => setIsFullscreen(Boolean(value))), []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setThemeChoice(next);
    saveTheme(next);
  };

  async function toggleFullscreen() {
    const next = !isFullscreen;
    setIsFullscreen(next);
    const ok = await setNativeFullscreen(next);
    if (!ok && next) setIsFullscreen(false);
  }

  async function leaveFullscreen() {
    setIsFullscreen(false);
    try {
      await setNativeFullscreen(false);
    } catch {
      // The window may already be closing.
    }
  }

  const pushHostMessage = useCallback((from, text) => {
    setHostMessages((previous) => [...previous.slice(-199), makeMessage(from, text)]);
  }, []);

  const pushViewerMessage = useCallback((from, text) => {
    setViewerMessages((previous) => [...previous.slice(-199), makeMessage(from, text)]);
  }, []);

  function clearPreviewUrl() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setHostPreview(null);
  }

  function stopHostCapture() {
    captureTokenRef.current += 1;
    const stop = stopCaptureRef.current;
    stopCaptureRef.current = null;
    try {
      stop?.();
    } catch {
      // The capture may already be stopped.
    }
    try {
      window.helpbuddy?.controlStop();
    } catch {
      // The helper may not be running.
    }
    clearPreviewUrl();
  }

  function startHostCapture(session) {
    stopHostCapture();
    const token = captureTokenRef.current;
    setShareError('');
    let lastPreviewAt = 0;

    startScreenPipeline({
      onFrame: (buffer) => {
        if (captureTokenRef.current !== token || hostSessionRef.current !== session) return;
        session.sendFrame(buffer);
        const now = performance.now();
        if (now - lastPreviewAt > 320) {
          lastPreviewAt = now;
          try {
            const url = URL.createObjectURL(new Blob([buffer], { type: 'image/jpeg' }));
            const previous = previewUrlRef.current;
            previewUrlRef.current = url;
            setHostPreview(url);
            if (previous) URL.revokeObjectURL(previous);
          } catch {
            // If the preview URL fails, the viewer still gets the frame.
          }
        }
      },
      onError: (error) => {
        if (captureTokenRef.current !== token || hostSessionRef.current !== session) return;
        stopHostCapture();
        const message = error?.message || 'Screen sharing stopped.';
        setShareError(message);
        setHostControl(false);
        session.setControl(false, 'Screen sharing stopped');
        session.notifyCaptureError(message);
      },
    })
      .then((stop) => {
        if (captureTokenRef.current !== token || hostSessionRef.current !== session) {
          try {
            stop?.();
          } catch {
            // Nothing to stop.
          }
          return;
        }
        stopCaptureRef.current = stop;
        setShareError('');
        session.notifyCaptureStarted();
      })
      .catch((error) => {
        if (captureTokenRef.current !== token || hostSessionRef.current !== session) return;
        const message = error?.message || 'Screen sharing was not started.';
        setShareError(message);
        setHostControl(false);
        session.setControl(false, 'Screen sharing was not started');
        session.notifyCaptureError(message);
      });
  }

  function handleHostControl(event) {
    if (PLATFORM === 'windows' && hasElectron()) {
      const line = controlEventToWindowsLine(event);
      if (line) window.helpbuddy.controlInput(line);
    } else if (PLATFORM === 'android' && hasAndroidBridge()) {
      try {
        if (event.kind === 'tap') {
          window.AndroidBridge.injectTap(Number(event.x) || 0, Number(event.y) || 0);
        } else if (event.kind === 'swipe') {
          window.AndroidBridge.injectSwipe(
            Number(event.x1) || 0,
            Number(event.y1) || 0,
            Number(event.x2) || 0,
            Number(event.y2) || 0,
            Number(event.duration) || 200,
          );
        }
      } catch {
        // If Android rejects a gesture, the session stays connected.
      }
    }
  }

  /** Turns on host-side input for the active session. Returns true when ready. */
  async function enableHostControl(session) {
    if (!session || hostSessionRef.current !== session || !session.active) return false;

    const fail = (message, viewerReason) => {
      setHostControl(false);
      setHostNotice(message);
      if (hostSessionRef.current === session) session.setControl(false, viewerReason || message);
      return false;
    };

    if (PLATFORM === 'web') {
      return fail(
        'Remote control works in the installed Windows and Android apps, not in the browser preview.',
        'Only screen viewing is available for this browser session',
      );
    }

    if (PLATFORM === 'android') {
      let enabled = false;
      try {
        enabled = Boolean(window.AndroidBridge.isAccessibilityEnabled());
      } catch {
        enabled = false;
      }
      if (!enabled) {
        return fail(
          'Touch control needs Accessibility permission. Open settings, allow this app, then switch control on again.',
          'The host must allow touch control in Android settings',
        );
      }
    }

    if (PLATFORM === 'windows' && hasElectron()) {
      try {
        const result = await window.helpbuddy.controlStart();
        if (!result?.ok) throw new Error(result?.error || 'Could not start remote control.');
      } catch (error) {
        return fail(error?.message || 'Could not start remote control.');
      }
    }

    if (hostSessionRef.current !== session || !session.active) {
      try {
        window.helpbuddy?.controlStop();
      } catch {
        // Nothing to stop.
      }
      return false;
    }

    setHostControl(true);
    setHostNotice('');
    session.setControl(true);
    return true;
  }

  function disableHostControl(session) {
    setHostControl(false);
    setHostNotice('');
    if (session) session.setControl(false);
    try {
      window.helpbuddy?.controlStop();
    } catch {
      // The helper may not be running.
    }
  }

  function resetHostState() {
    setHostInfo(null);
    setHostStatus('starting');
    setHostError('');
    setViewerRequest(null);
    setViewerConnected(false);
    setHostControl(false);
    setHostMessages([]);
    setShareError('');
    setHostNotice('');
    setCopied('');
    clearPreviewUrl();
  }

  function startHostSession(explicitId) {
    const id = explicitId || device.id;
    if (!id) return;
    const previous = hostSessionRef.current;
    hostSessionRef.current = null;
    stopHostCapture();
    try {
      previous?.destroy();
    } catch {
      // The old session may already be closed.
    }

    resetHostState();
    setHostInfo({ id });
    setHostStatus('starting');
    setScreen('host');

    const session = new HostSession({
      id,
      getPassword: () => unattendedRef.current,
      getDeviceName: () => device.name,
      onState: (state) => {
        if (hostSessionRef.current === session) setHostStatus(state);
      },
      onViewerRequest: (request) => {
        if (hostSessionRef.current === session) setViewerRequest(request);
      },
      onViewerJoined: ({ control, unattended: unattendedJoin }) => {
        if (hostSessionRef.current !== session) return;
        setViewerRequest(null);
        setViewerConnected(true);
        setHostControl(false);
        setHostNotice('');
        setShareError('');
        setHostMessages((previousMessages) => [
          ...previousMessages.slice(-199),
          makeMessage(
            'system',
            unattendedJoin
              ? 'Helper connected with unattended access and full control.'
              : control
                ? 'Helper joined. You gave them complete control.'
                : 'Helper joined. They can only see your screen.',
          ),
        ]);
        startHostCapture(session);
        if (control) {
          enableHostControl(session);
        } else {
          session.setControl(false);
        }
      },
      onViewerLeft: () => {
        if (hostSessionRef.current !== session) return;
        stopHostCapture();
        setViewerConnected(false);
        setHostControl(false);
        setViewerRequest(null);
        setShareError('');
        setHostNotice('');
        pushHostMessage('system', 'Helper disconnected. This device is ready for a new request.');
      },
      onChat: (message) => {
        if (hostSessionRef.current === session) pushHostMessage('viewer', message.text);
      },
      onControl: (event) => handleHostControl(event),
      onError: (message) => {
        if (hostSessionRef.current === session) setHostError(message);
      },
      onFatal: (message, type) => {
        if (hostSessionRef.current !== session) return;
        if (type === 'unavailable-id') {
          replaceDeviceId()
            .then((newId) => {
              if (hostSessionRef.current !== session) return;
              setDevice((current) => ({ ...current, id: newId }));
              startHostSession(newId);
            })
            .catch(() => {
              if (hostSessionRef.current === session) {
                setHostStatus('fatal');
                setHostError(message);
              }
            });
          return;
        }
        setHostStatus('fatal');
        setHostError(message);
      },
    });

    hostSessionRef.current = session;
    session.start();
  }

  function leaveHost() {
    const session = hostSessionRef.current;
    hostSessionRef.current = null;
    stopHostCapture();
    try {
      session?.destroy();
    } catch {
      // The session may already be closed.
    }
    resetHostState();
    leaveFullscreen();
    setScreen('lobby');
  }

  function toggleHostControl() {
    const session = hostSessionRef.current;
    if (!session || !viewerConnected) return;
    if (hostControl) {
      disableHostControl(session);
    } else {
      enableHostControl(session);
    }
  }

  function openAccessibilitySettings() {
    try {
      window.AndroidBridge.openAccessibilitySettings();
    } catch {
      // The bridge is only present in the Android app.
    }
    setHostNotice('After you turn on HelpBuddy in Accessibility settings, return here and switch control on.');
  }

  function acceptViewer(control) {
    const session = hostSessionRef.current;
    if (!session) return;
    session.accept(Boolean(control));
  }

  function rejectViewer() {
    hostSessionRef.current?.reject();
    setViewerRequest(null);
  }

  function disconnectViewer() {
    hostSessionRef.current?.disconnectViewer();
  }

  function sendHostChat(text) {
    const session = hostSessionRef.current;
    if (session?.sendChat(text)) {
      pushHostMessage('host', text.trim());
      return true;
    }
    return false;
  }

  function setupUnattended(event) {
    event.preventDefault();
    const value = digitsOnly(unattendedInput, 6);
    if (value.length !== 6) {
      setUnattendedError('Enter 6 digits for the unattended password.');
      return;
    }
    const saved = saveUnattendedPassword(value);
    setUnattended(saved);
    unattendedRef.current = saved;
    setUnattendedEditing(false);
    setUnattendedInput('');
    setUnattendedError('');
  }

  function turnOffUnattended() {
    saveUnattendedPassword('');
    setUnattended('');
    unattendedRef.current = '';
    setUnattendedEditing(false);
    setUnattendedInput('');
    setUnattendedError('');
  }

  function startViewer(rawId) {
    const id = digitsOnly(rawId, 9);
    if (id.length !== 9) {
      setViewerError('Enter the 9-digit HelpBuddy ID.');
      return;
    }

    const oldSession = viewerSessionRef.current;
    viewerSessionRef.current = null;
    try {
      oldSession?.destroy(false);
    } catch {
      // The old session may already be closed.
    }

    setViewerError('');
    setViewerEnd(null);
    setViewerStatus('connecting');
    setViewerMessages([]);
    setRemoteFrame(null);
    setFrameSeq(0);
    setCaptureError('');
    setRemoteControl({ allowed: false, platform: 'windows', reason: '' });
    setViewerPlatform('windows');
    setViewerText('');
    setViewerNotice('');
    setPasswordWrong(false);
    setScreen('viewer');

    const session = new ViewerSession({
      hostId: id,
      name: device.name || undefined,
      onState: (state) => {
        if (viewerSessionRef.current === session && state === 'waiting') {
          setViewerStatus((current) => (current === 'password' ? current : 'waiting'));
        }
      },
      onPasswordRequired: (wrong) => {
        if (viewerSessionRef.current !== session) return;
        setPasswordWrong(Boolean(wrong));
        setViewerStatus('password');
      },
      onAccepted: ({ platform, control, unattended: unattendedJoin, deviceName }) => {
        if (viewerSessionRef.current !== session) return;
        setViewerStatus('connected');
        setPasswordWrong(false);
        setViewerPlatform(platform);
        setRemoteControl({ allowed: Boolean(control), platform, reason: '' });
        setCaptureError('');
        setRecentDevices((current) =>
          saveRecentDevice({
            id,
            name: deviceName || `HelpBuddy ${formatId(id)}`,
            platform,
          }).length
            ? loadRecentDevices()
            : current,
        );
        pushViewerMessage(
          'system',
          unattendedJoin
            ? 'Connected with unattended access. You have complete control.'
            : control
              ? 'Connected. The host gave you complete control.'
              : 'Connected. The host gave you screen view only.',
        );
      },
      onFrame: (buffer) => {
        if (viewerSessionRef.current !== session) return;
        setRemoteFrame(buffer);
        setFrameSeq((value) => value + 1);
      },
      onChat: (message) => {
        if (viewerSessionRef.current === session) pushViewerMessage('host', message.text);
      },
      onControlState: (state) => {
        if (viewerSessionRef.current !== session) return;
        setRemoteControl(state);
        if (state.platform) setViewerPlatform(state.platform);
        if (state.allowed) setViewerNotice('');
      },
      onCaptureError: (message) => {
        if (viewerSessionRef.current === session) setCaptureError(message);
      },
      onCaptureStarted: () => {
        if (viewerSessionRef.current === session) setCaptureError('');
      },
      onEnded: ({ reason, message }) => {
        if (viewerSessionRef.current !== session) return;
        setViewerPlatform('windows');
        setViewerStatus('ended');
        setViewerEnd({ reason, message });
        leaveFullscreen();
        session.destroy(false);
      },
      onError: (message) => {
        if (viewerSessionRef.current === session) setViewerError(message);
      },
    });

    viewerSessionRef.current = session;
    session.start();
  }

  function connectViewer(event) {
    event?.preventDefault();
    startViewer(viewerForm.id);
  }

  function connectRecent(item) {
    setViewerForm({ id: item.id });
    startViewer(item.id);
  }

  function forgetRecent(event, id) {
    event.stopPropagation();
    setRecentDevices(removeRecentDevice(id));
  }

  function submitViewerPassword(password) {
    const session = viewerSessionRef.current;
    if (!session) return;
    setPasswordWrong(false);
    setViewerStatus('waiting');
    session.submitPassword(password);
  }

  function leaveViewer() {
    const session = viewerSessionRef.current;
    viewerSessionRef.current = null;
    try {
      session?.destroy(true);
    } catch {
      // The session may already be closed.
    }
    leaveFullscreen();
    setScreen('lobby');
    setViewerStatus('idle');
    setViewerEnd(null);
    setViewerError('');
    setViewerMessages([]);
    setRemoteFrame(null);
    setFrameSeq(0);
    setCaptureError('');
    setRemoteControl({ allowed: false, platform: 'windows', reason: '' });
    setViewerPlatform('windows');
    setViewerText('');
    setViewerNotice('');
    setPasswordWrong(false);
  }

  const sendViewerControl = useCallback((payload) => {
    viewerSessionRef.current?.sendControl(payload);
  }, []);

  function sendViewerChat(text) {
    const session = viewerSessionRef.current;
    if (session?.sendChat(text)) {
      pushViewerMessage('viewer', text.trim());
      return true;
    }
    return false;
  }

  function sendRemoteText(event) {
    event.preventDefault();
    const text = viewerText;
    if (!text.trim()) return;
    if (viewerSessionRef.current?.sendControl({ kind: 'text', text })) {
      setViewerText('');
      setViewerNotice('Sent');
      window.setTimeout(() => setViewerNotice(''), 1600);
    }
  }

  async function copyValue(value, key) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error('Clipboard API is not available.');
      }
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        // The user can still read the ID on screen.
      }
      area.remove();
    }
    setCopied(key);
    window.setTimeout(() => setCopied((current) => (current === key ? '' : current)), 1600);
  }

  useEffect(() => {
    const cleanup = () => {
      try {
        stopCaptureRef.current?.();
      } catch {
        // Capture may not be running.
      }
      try {
        hostSessionRef.current?.destroy();
      } catch {
        // No active host session.
      }
      try {
        viewerSessionRef.current?.destroy();
      } catch {
        // No active viewer session.
      }
      try {
        window.helpbuddy?.controlStop();
      } catch {
        // No helper process.
      }
    };
    window.addEventListener('beforeunload', cleanup);
    return () => {
      window.removeEventListener('beforeunload', cleanup);
      cleanup();
    };
  }, []);

  const hostStatusLabel = (() => {
    if (hostStatus === 'fatal') return 'Connection problem';
    if (hostStatus === 'starting') return 'Starting…';
    if (hostStatus === 'reconnecting') return 'Reconnecting…';
    if (viewerConnected) return shareError ? 'Screen sharing paused' : 'Sharing screen';
    if (viewerRequest) return 'Approval needed';
    return unattended ? 'Unattended · ready' : 'Ready for a helper';
  })();

  const hostStatusTone = (() => {
    if (hostStatus === 'fatal') return 'error';
    if (hostStatus === 'starting' || hostStatus === 'reconnecting') return 'warn';
    if (viewerRequest) return 'warn';
    if (viewerConnected) return shareError ? 'warn' : 'ok';
    return 'ok';
  })();

  const viewerStatusLabel = (() => {
    if (viewerStatus === 'connected') return remoteControl.allowed ? 'Connected · Control on' : 'Connected · View only';
    if (viewerStatus === 'password') return 'Password needed';
    if (viewerStatus === 'waiting') return 'Waiting for approval';
    if (viewerStatus === 'ended') return 'Session ended';
    return 'Connecting…';
  })();

  const viewerStatusTone = (() => {
    if (viewerStatus === 'connected') return remoteControl.allowed ? 'ok' : 'info';
    if (viewerStatus === 'ended') return 'error';
    return 'warn';
  })();

  return (
    <div className="app-root">
      {screen === 'lobby' && (
        <div className="lobby-shell">
          <header className="lobby-nav">
            <Brand />
            <div className="lobby-nav-right">
              <button
                type="button"
                className="icon-button topbar-icon theme-toggle"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              >
                {theme === 'dark' ? <SunIcon width={19} height={19} /> : <MoonIcon width={19} height={19} />}
              </button>
              <span className="free-badge"><SparkleIcon width={15} height={15} /> Free for everyone</span>
            </div>
          </header>

          <main className="lobby-main">
            <section className="hero">
              <div className="eyebrow"><span className="eyebrow-dot" /> Remote support without the clock</div>
              <h1>
                Remote help,
                <br />
                <span className="hero-highlight">without the meter running.</span>
              </h1>
              <p className="hero-copy">
                Share your screen or help someone else from anywhere. No account, no subscription, no time limit,
                and no session fees.
              </p>
              <ul className="hero-points">
                <li><CheckIcon width={17} height={17} /> One stable ID on each device</li>
                <li><CheckIcon width={17} height={17} /> You choose screen only or full control</li>
                <li><CheckIcon width={17} height={17} /> Windows PC and Android</li>
              </ul>
            </section>

            <section className="action-grid" aria-label="Start a session">
              <article className="action-card host-card">
                <div className="action-glow" aria-hidden="true" />
                <div className="action-icon"><MonitorIcon width={26} height={26} /></div>
                <p className="action-kicker">I need help</p>
                <h2>Share this screen</h2>
                <p className="action-copy">
                  Your device has one private ID. Give it to your helper. You still choose what they can do.
                </p>
                <button
                  type="button"
                  className="btn btn-amber btn-wide"
                  onClick={() => startHostSession()}
                  disabled={!device.id}
                >
                  Share this screen
                  <ArrowRightIcon width={19} height={19} />
                </button>
                <div className="action-meta">
                  <ShieldIcon width={16} height={16} /> ID: {device.id ? formatId(device.id) : 'creating…'}
                </div>
              </article>

              <article className="action-card join-card">
                <div className="action-icon action-icon-light"><LinkIcon width={26} height={26} /></div>
                <p className="action-kicker">I want to help</p>
                <h2>Control a device</h2>
                <p className="action-copy">
                  Enter the HelpBuddy ID shown on the other device. No password is needed unless the owner set one.
                </p>
                <form className="join-form" onSubmit={connectViewer} noValidate>
                  <label htmlFor="join-id">HelpBuddy ID</label>
                  <input
                    id="join-id"
                    className="code-input"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="000 000 000"
                    maxLength={11}
                    value={formatId(viewerForm.id)}
                    onChange={(event) => {
                      setViewerForm({ id: digitsOnly(event.target.value, 9) });
                      setViewerError('');
                    }}
                  />
                  {viewerError && (
                    <div className="form-error" role="alert"><AlertIcon width={16} height={16} /> {viewerError}</div>
                  )}
                  <button type="submit" className="btn btn-primary btn-wide">
                    Connect to device
                    <ArrowRightIcon width={19} height={19} />
                  </button>
                </form>
                <div className="action-meta action-meta-muted">
                  <LockIcon width={16} height={16} /> No sign-up needed
                </div>
              </article>
            </section>
          </main>

          <section className="lobby-extra" aria-label="This device and recent devices">
            <article className="panel device-card">
              <div className="panel-heading">
                <span className="panel-icon"><DeviceIcon width={19} height={19} /></span>
                <div>
                  <h2>This device</h2>
                  <p>{device.name || 'Loading device name…'}</p>
                </div>
              </div>

              <div className="device-id-row">
                <div>
                  <span className="device-id-label">Unique HelpBuddy ID</span>
                  <strong className="device-id-value">{device.id ? formatId(device.id) : '··· ··· ···'}</strong>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-small copy-id-btn"
                  onClick={() => copyValue(device.id, 'device-id')}
                  disabled={!device.id}
                  aria-label="Copy your HelpBuddy ID"
                >
                  {copied === 'device-id' ? <CheckIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
                  {copied === 'device-id' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="micro-note">
                <ShieldIcon width={16} height={16} />
                <span>HelpBuddy makes this ID once and keeps it on this device. It stays the same after restarts.</span>
              </p>

              <div className="unattended-block">
                <div className="unattended-head">
                  <span className="panel-icon panel-icon-amber"><KeyIcon width={18} height={18} /></span>
                  <div>
                    <h3>Unattended access</h3>
                    <p>
                      {unattended
                        ? 'On. A helper with your password can connect without approval and gets complete control.'
                        : 'Off. You approve every connection.'}
                    </p>
                  </div>
                </div>

                {unattendedEditing ? (
                  <form className="unattended-form" onSubmit={setupUnattended} noValidate>
                    <label htmlFor="unattended-password">New 6-digit unattended password</label>
                    <input
                      id="unattended-password"
                      className="password-input"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="000 000"
                      maxLength={7}
                      value={formatPassword(unattendedInput)}
                      onChange={(event) => {
                        setUnattendedInput(digitsOnly(event.target.value, 6));
                        setUnattendedError('');
                      }}
                    />
                    {unattendedError && (
                      <div className="form-error" role="alert"><AlertIcon width={16} height={16} /> {unattendedError}</div>
                    )}
                    <div className="unattended-actions">
                      <button type="submit" className="btn btn-primary btn-small" disabled={unattendedInput.length !== 6}>
                        Save password
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet btn-small"
                        onClick={() => {
                          setUnattendedEditing(false);
                          setUnattendedInput('');
                          setUnattendedError('');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="unattended-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => {
                        setUnattendedInput('');
                        setUnattendedError('');
                        setUnattendedEditing(true);
                      }}
                    >
                      {unattended ? 'Change password' : 'Set unattended password'}
                    </button>
                    {unattended && (
                      <button type="button" className="text-button danger-text" onClick={turnOffUnattended}>
                        Turn off
                      </button>
                    )}
                  </div>
                )}

                <p className="unattended-note">
                  Unattended access works while HelpBuddy is open on this device and you start “Share this screen”.
                  Keep the app open while you are away. Share the password only with people you trust.
                </p>
              </div>
            </article>

            <article className="panel recent-card">
              <div className="panel-heading">
                <span className="panel-icon"><HistoryIcon width={19} height={19} /></span>
                <div>
                  <h2>Recently connected</h2>
                  <p>Devices you connected to before. Choose one to connect again.</p>
                </div>
              </div>

              {recentDevices.length === 0 ? (
                <div className="recent-empty">
                  <HistoryIcon width={26} height={26} />
                  <p>No recent devices yet.</p>
                  <span>After you connect to a device, it appears here for quick access.</span>
                </div>
              ) : (
                <ul className="recent-list">
                  {recentDevices.map((item) => (
                    <li key={item.id} className="recent-row">
                      <button type="button" className="recent-item" onClick={() => connectRecent(item)}>
                        <span className="recent-icon">
                          {item.platform === 'android' ? <DeviceIcon width={19} height={19} /> : <MonitorIcon width={19} height={19} />}
                        </span>
                        <span className="recent-copy">
                          <strong>{item.name}</strong>
                          <small>{formatId(item.id)} · {platformLabel(item.platform)} · {recentWhen(item.at)}</small>
                        </span>
                        <ArrowRightIcon width={18} height={18} />
                      </button>
                      <button
                        type="button"
                        className="icon-button recent-remove"
                        onClick={(event) => forgetRecent(event, item.id)}
                        aria-label={`Remove ${item.name} from recent devices`}
                        title="Remove"
                      >
                        <XIcon width={16} height={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </section>

          <footer className="lobby-footer">
            <span>Session data travels directly between devices and is encrypted in transit.</span>
            <span>HelpBuddy 2.0 · Independent remote assistance</span>
          </footer>
        </div>
      )}

      {screen === 'host' && hostInfo && (
        <div className="session-shell">
          <SessionHeader
            statusLabel={hostStatusLabel}
            statusTone={hostStatusTone}
            dot={hostStatus !== 'fatal'}
            onLeave={leaveHost}
            theme={theme}
            onToggleTheme={toggleTheme}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />
          <main className="session-main">
            <div className="session-title-row">
              <div>
                <p className="eyebrow">You are sharing</p>
                <h1>{viewerConnected ? 'Your screen is connected.' : 'Let a helper in.'}</h1>
              </div>
              {!viewerConnected && (
                <button type="button" className="btn btn-quiet btn-small" onClick={() => startHostSession()}>
                  Restart sharing
                </button>
              )}
            </div>

            {hostError && (
              <div className="banner banner-error" role="alert">
                <AlertIcon width={19} height={19} />
                <span>{hostError}</span>
                {hostStatus === 'fatal' && (
                  <button type="button" className="text-button" onClick={() => startHostSession()}>Try again</button>
                )}
              </div>
            )}

            <div className="host-grid">
              <section className="panel share-card">
                <div className="share-top">
                  <div>
                    <p className="section-kicker">Share this ID with your helper</p>
                    <p className="share-sub">They enter it in HelpBuddy. You then choose screen only or complete control.</p>
                  </div>
                  <span className={`status-pill tone-${hostStatusTone}`}>
                    {hostStatus !== 'fatal' && <span className="status-dot" />}
                    {hostStatusLabel}
                  </span>
                </div>

                <div className="code-grid">
                  <div className="code-block">
                    <span className="code-label">Your HelpBuddy ID</span>
                    <strong>{formatId(hostInfo.id)}</strong>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => copyValue(hostInfo.id, 'id')}
                      aria-label="Copy HelpBuddy ID"
                    >
                      {copied === 'id' ? <CheckIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
                      {copied === 'id' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <p className="micro-note">
                  {unattended ? <KeyIcon width={17} height={17} /> : <ShieldIcon width={17} height={17} />}
                  <span>
                    {unattended
                      ? 'Unattended access is on. A helper with your password connects without approval and gets complete control.'
                      : 'No password is needed. You approve every connection and choose what the helper can do.'}
                  </span>
                </p>

                <div className="share-stage">
                  {viewerConnected ? (
                    shareError ? (
                      <div className="capture-error-box">
                        <span className="overlay-icon overlay-icon-warn"><AlertIcon width={26} height={26} /></span>
                        <h3>Screen sharing is paused</h3>
                        <p>{shareError}</p>
                        <button
                          type="button"
                          className="btn btn-primary btn-small"
                          onClick={() => hostSessionRef.current && startHostCapture(hostSessionRef.current)}
                        >
                          Try sharing again
                        </button>
                      </div>
                    ) : hostPreview ? (
                      <div className="preview-wrap">
                        <img src={hostPreview} alt="Live preview of your shared screen" />
                        <div className="preview-tag"><span className="live-dot" /> LIVE · Your screen is being shared</div>
                      </div>
                    ) : (
                      <div className="waiting-state">
                        <Spinner />
                        <h3>Starting screen share…</h3>
                        <p>Accept the screen sharing prompt if one appears.</p>
                      </div>
                    )
                  ) : (
                    <div className="waiting-state radar-state">
                      <div className="radar" aria-hidden="true">
                        <span /><span /><span />
                        <LogoMark size={46} />
                      </div>
                      <h3>
                        {hostStatus === 'online'
                          ? unattended
                            ? 'Unattended access is ready'
                            : 'Waiting for your helper'
                          : hostStatus === 'reconnecting'
                            ? 'Reconnecting to the network…'
                            : hostStatus === 'fatal'
                              ? 'Could not open the connection'
                              : 'Opening a secure connection…'}
                      </h3>
                      <p>
                        {hostStatus === 'online'
                          ? unattended
                            ? 'A helper with your unattended password can connect now. Other helpers wait for your approval.'
                            : 'Give them your ID. Their request will appear here. You choose screen only or complete control.'
                          : hostStatus === 'fatal'
                            ? 'Use “Restart sharing” above to try again.'
                            : 'Keep this window open. Your ID stays the same while HelpBuddy connects.'}
                      </p>
                    </div>
                  )}
                </div>

                {viewerConnected && (
                  <div className="share-footnote">
                    <span className="live-dot" /> Keep this window open while you share. On Android, keep HelpBuddy in the foreground.
                  </div>
                )}
              </section>

              <aside className="side-stack">
                <section className="panel control-card">
                  <div className="panel-heading">
                    <span className="panel-icon"><MouseIcon width={19} height={19} /></span>
                    <div>
                      <h2>Remote control</h2>
                      <p>You decide if the helper can use your device.</p>
                    </div>
                  </div>

                  {viewerConnected ? (
                    <>
                      <button
                        type="button"
                        className={`toggle-row ${hostControl ? 'on' : ''}`}
                        role="switch"
                        aria-checked={hostControl}
                        onClick={toggleHostControl}
                      >
                        <span className="toggle-track"><span className="toggle-thumb" /></span>
                        <span className="toggle-copy">
                          <strong>{hostControl ? 'Complete control is on' : 'Screen only'}</strong>
                          <small>
                            {hostControl
                              ? PLATFORM === 'android'
                                ? 'The helper can tap and swipe on your screen.'
                                : 'The helper can use your mouse and keyboard.'
                              : 'The helper can only view your screen and chat.'}
                          </small>
                        </span>
                      </button>

                      {hostNotice && (
                        <div className="inline-notice">
                          <p>{hostNotice}</p>
                          {PLATFORM === 'android' && (
                            <button type="button" className="text-button" onClick={openAccessibilitySettings}>
                              Open Accessibility settings
                            </button>
                          )}
                        </div>
                      )}

                      <div className="control-foot">
                        <button type="button" className="text-button danger-text" onClick={disconnectViewer}>
                          Disconnect helper
                        </button>
                      </div>
                    </>
                  ) : (
                    <ol className="steps-list">
                      <li><span>1</span><p>Share your ID with someone you trust.</p></li>
                      <li><span>2</span><p>Accept their request. Choose screen only or complete control.</p></li>
                      <li><span>3</span><p>Switch control off at any time during the session.</p></li>
                    </ol>
                  )}
                </section>

                <ChatPanel
                  messages={hostMessages}
                  self="host"
                  onSend={sendHostChat}
                  disabled={!viewerConnected}
                  disabledText="Chat opens after you accept"
                />
              </aside>
            </div>
          </main>

          {viewerRequest && (
            <RequestModal
              request={viewerRequest}
              onAccept={(control) => acceptViewer(control)}
              onReject={rejectViewer}
            />
          )}
        </div>
      )}

      {screen === 'viewer' && (
        <div className="session-shell">
          <SessionHeader
            statusLabel={viewerStatusLabel}
            statusTone={viewerStatusTone}
            dot={viewerStatus !== 'ended'}
            onLeave={leaveViewer}
            theme={theme}
            onToggleTheme={toggleTheme}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />
          <main className="session-main">
            {viewerError && (
              <div className="banner banner-error" role="alert">
                <AlertIcon width={19} height={19} />
                <span>{viewerError}</span>
              </div>
            )}

            {viewerStatus === 'ended' ? (
              <div className="ended-wrap">
                <section className="panel ended-card">
                  <span className={`ended-icon ${viewerEnd?.reason === 'ended' ? 'neutral' : ''}`}>
                    {viewerEnd?.reason === 'ended' ? <CheckIcon width={28} height={28} /> : <AlertIcon width={28} height={28} />}
                  </span>
                  <p className="eyebrow">HelpBuddy session</p>
                  <h1>Session ended</h1>
                  <p className="ended-text">{viewerEnd?.message || 'The session is over.'}</p>
                  <div className="ended-actions">
                    <button type="button" className="btn btn-primary" onClick={leaveViewer}>
                      Back to home
                    </button>
                  </div>
                  <p className="micro-note centered">No charge was made. HelpBuddy is free.</p>
                </section>
              </div>
            ) : (
              <div className="viewer-grid">
                <section className="viewer-main">
                  <div className="stage-head">
                    <div>
                      <p className="section-kicker">Remote session</p>
                      <h1>
                        {viewerStatus === 'connected'
                          ? `Connected to ${formatId(viewerForm.id)}`
                          : viewerStatus === 'password'
                            ? `Password needed for ${formatId(viewerForm.id)}`
                            : viewerStatus === 'waiting'
                              ? `Request sent to ${formatId(viewerForm.id)}`
                              : `Connecting to ${formatId(viewerForm.id)}`}
                      </h1>
                    </div>
                    {viewerStatus === 'connected' && (
                      <span className="platform-chip">
                        <MonitorIcon width={15} height={15} /> {platformLabel(viewerPlatform)}
                      </span>
                    )}
                  </div>

                  <div className={`stage-shell ${viewerStatus === 'connected' ? 'connected' : ''}`}>
                    <RemoteStage
                      viewerStatus={viewerStatus}
                      hostId={digitsOnly(viewerForm.id, 9)}
                      frame={remoteFrame}
                      frameSeq={frameSeq}
                      control={remoteControl}
                      sendControl={sendViewerControl}
                      captureError={captureError}
                      passwordWrong={passwordWrong}
                      onSubmitPassword={submitViewerPassword}
                    />
                  </div>

                  {viewerStatus === 'connected' && remoteControl.allowed && viewerPlatform !== 'android' && (
                    <form className="remote-text-form" onSubmit={sendRemoteText}>
                      <KeyboardIcon width={19} height={19} />
                      <input
                        type="text"
                        value={viewerText}
                        onChange={(event) => setViewerText(event.target.value)}
                        placeholder="Type text on the remote PC…"
                        aria-label="Text to type on the remote PC"
                        maxLength={2000}
                        autoComplete="off"
                      />
                      <button type="submit" className="btn btn-secondary btn-small" disabled={!viewerText.trim()}>
                        Type on PC
                      </button>
                      {viewerNotice && <span className="sent-note">{viewerNotice}</span>}
                    </form>
                  )}

                  {viewerStatus === 'connected' && (
                    <p className="stage-tip">
                      {remoteControl.allowed
                        ? viewerPlatform === 'android'
                          ? 'Tap to touch. Drag to swipe or scroll. The host must keep HelpBuddy open.'
                          : 'Click the screen, then type. Keys go to the remote PC while the screen has focus.'
                        : 'You are viewing only. Chat works while control is off.'}
                      {' '}Use the full-screen button above for a larger view.
                    </p>
                  )}
                </section>

                <aside className="side-stack">
                  <section className="panel control-card">
                    <div className="panel-heading">
                      <span className="panel-icon"><MouseIcon width={19} height={19} /></span>
                      <div>
                        <h2>Control</h2>
                        <p>Whether you can use the remote device.</p>
                      </div>
                    </div>

                    {viewerStatus === 'connected' ? (
                      remoteControl.allowed ? (
                        <div className="control-live">
                          <span className="control-live-dot" />
                          <div>
                            <strong>{viewerPlatform === 'android' ? 'Touch control is on' : 'Complete control is on'}</strong>
                            <p>
                              {viewerPlatform === 'android'
                                ? 'Tap the screen to touch. Drag to swipe or scroll.'
                                : 'Click inside the screen, then use your keyboard. Use the text box for easy typing from a phone.'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="control-live off">
                          <span className="control-live-dot" />
                          <div>
                            <strong>Screen only</strong>
                            <p>{remoteControl.reason || 'The host gave you screen viewing only. Ask them to switch on Complete control in their HelpBuddy window.'}</p>
                          </div>
                        </div>
                      )
                    ) : (
                      <p className="muted-copy">
                        Enter the ID of the device you want to help. The owner then chooses screen only or complete control.
                      </p>
                    )}

                    <div className="control-foot">
                      <button type="button" className="text-button danger-text" onClick={leaveViewer}>
                        {viewerStatus === 'connected' ? 'End session' : 'Cancel request'}
                      </button>
                    </div>
                  </section>

                  <ChatPanel
                    messages={viewerMessages}
                    self="viewer"
                    onSend={sendViewerChat}
                    disabled={viewerStatus !== 'connected'}
                    disabledText="Chat opens after the host accepts"
                  />
                </aside>
              </div>
            )}
          </main>
        </div>
      )}

      {isFullscreen && (
        <button type="button" className="fullscreen-exit" onClick={leaveFullscreen}>
          <MinimizeIcon width={17} height={17} />
          Exit full screen
        </button>
      )}
    </div>
  );
}
