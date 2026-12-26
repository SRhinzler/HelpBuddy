import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HostSession, ViewerSession } from './lib/session';
import {
  digitsOnly,
  formatId,
  formatPassword,
  newSessionId,
  newSessionPassword,
} from './lib/codes';
import { startScreenPipeline } from './lib/bridge';
import {
  hasAndroidBridge,
  hasElectron,
  hostPlatform,
  platformLabel,
} from './lib/platform';
import { controlEventToWindowsLine } from './lib/windowsControl';
import { Brand, LogoMark } from './components/Logo';
import ChatPanel from './components/ChatPanel';
import RemoteStage from './components/RemoteStage';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  LinkIcon,
  LockIcon,
  MonitorIcon,
  MouseIcon,
  ShieldIcon,
  SparkleIcon,
  UsersIcon,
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

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function SessionHeader({ statusLabel, statusTone, dot, onLeave }) {
  return (
    <header className="topbar">
      <Brand compact />
      <div className="topbar-right">
        <span className={`status-pill tone-${statusTone}`}>
          {dot && <span className="status-dot" />}
          {statusLabel}
        </span>
        <button type="button" className="btn btn-quiet btn-small" onClick={onLeave}>
          End session
        </button>
      </div>
    </header>
  );
}

function RequestModal({ platform, onAccept, onReject }) {
  const detail =
    platform === 'android'
      ? 'Android will ask you to allow screen sharing next.'
      : platform === 'windows'
        ? 'HelpBuddy will start sharing your main screen.'
        : 'Your browser will ask which screen to share next.';
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="request-title">
        <div className="request-pulse">
          <span />
          <span />
          <UsersIcon width={28} height={28} />
        </div>
        <p className="eyebrow">Connection request</p>
        <h2 id="request-title">A helper wants to connect</h2>
        <p className="modal-copy">
          Someone entered your ID and password. Accept only if you expect this person to see your screen.
        </p>
        <p className="modal-detail"><MonitorIcon width={17} height={17} /> {detail}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-quiet" onClick={onReject}>Decline</button>
          <button type="button" className="btn btn-primary" onClick={onAccept}>
            Accept &amp; share screen
          </button>
        </div>
        <p className="modal-note">You choose later whether the helper can control your mouse and keyboard.</p>
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState('lobby');

  const [viewerForm, setViewerForm] = useState({ id: '', password: '' });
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

  const hostSessionRef = useRef(null);
  const viewerSessionRef = useRef(null);
  const stopCaptureRef = useRef(null);
  const captureTokenRef = useRef(0);
  const previewUrlRef = useRef(null);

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
        session.setControl(false);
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
        session.setControl(false);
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

  function startHostSession() {
    const previous = hostSessionRef.current;
    hostSessionRef.current = null;
    stopHostCapture();
    try {
      previous?.destroy();
    } catch {
      // The old session may already be closed.
    }

    const id = newSessionId();
    const password = newSessionPassword();
    resetHostState();
    setHostInfo({ id, password });
    setHostStatus('starting');
    setScreen('host');

    const session = new HostSession({
      id,
      password,
      onState: (state) => {
        if (hostSessionRef.current === session) setHostStatus(state);
      },
      onViewerRequest: (request) => {
        if (hostSessionRef.current === session) setViewerRequest(request);
      },
      onViewerJoined: () => {
        if (hostSessionRef.current !== session) return;
        setViewerRequest(null);
        setViewerConnected(true);
        setHostControl(false);
        setHostNotice('');
        setShareError('');
        pushHostMessage('system', 'Helper joined. Screen sharing is starting.');
        startHostCapture(session);
      },
      onViewerLeft: () => {
        if (hostSessionRef.current !== session) return;
        stopHostCapture();
        setViewerConnected(false);
        setHostControl(false);
        setViewerRequest(null);
        setShareError('');
        setHostNotice('');
        pushHostMessage('system', 'Helper disconnected. You can wait for a new request.');
      },
      onChat: (message) => {
        if (hostSessionRef.current === session) pushHostMessage('viewer', message.text);
      },
      onControl: (event) => handleHostControl(event),
      onError: (message) => {
        if (hostSessionRef.current === session) setHostError(message);
      },
      onFatal: (message) => {
        if (hostSessionRef.current === session) {
          setHostStatus('fatal');
          setHostError(message);
        }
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
    setScreen('lobby');
  }

  async function toggleHostControl() {
    const session = hostSessionRef.current;
    if (!session || !viewerConnected) return;

    if (hostControl) {
      setHostControl(false);
      session.setControl(false);
      try {
        window.helpbuddy?.controlStop();
      } catch {
        // The helper may not be running.
      }
      setHostNotice('');
      return;
    }

    if (PLATFORM === 'web') {
      setHostNotice('Remote control works in the installed Windows and Android apps, not in the browser preview.');
      return;
    }

    if (PLATFORM === 'android') {
      let enabled = false;
      try {
        enabled = Boolean(window.AndroidBridge.isAccessibilityEnabled());
      } catch {
        enabled = false;
      }
      if (!enabled) {
        setHostNotice('Touch control needs Accessibility permission. Open settings below, turn on HelpBuddy, then return and switch control on again.');
        return;
      }
    }

    if (PLATFORM === 'windows' && hasElectron()) {
      try {
        const result = await window.helpbuddy.controlStart();
        if (!result?.ok) throw new Error(result?.error || 'Could not start remote control.');
      } catch (error) {
        setHostNotice(error?.message || 'Could not start remote control.');
        return;
      }
    }

    if (hostSessionRef.current !== session || !session.active) {
      try {
        window.helpbuddy?.controlStop();
      } catch {
        // Nothing to stop.
      }
      return;
    }

    setHostControl(true);
    setHostNotice('');
    session.setControl(true);
  }

  function openAccessibilitySettings() {
    try {
      window.AndroidBridge.openAccessibilitySettings();
    } catch {
      // The bridge is only present in the Android app.
    }
    setHostNotice('After you turn on HelpBuddy in Accessibility settings, return here and switch control on.');
  }

  function acceptViewer() {
    const session = hostSessionRef.current;
    if (!session) return;
    session.accept();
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

  function connectViewer(event) {
    event?.preventDefault();
    const id = digitsOnly(viewerForm.id, 9);
    const password = digitsOnly(viewerForm.password, 6);
    if (id.length !== 9) {
      setViewerError('Enter the 9-digit HelpBuddy ID.');
      return;
    }
    if (password.length !== 6) {
      setViewerError('Enter the 6-digit password.');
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
    setScreen('viewer');

    const session = new ViewerSession({
      hostId: id,
      password,
      onState: (state) => {
        if (viewerSessionRef.current === session && state === 'waiting') setViewerStatus('waiting');
      },
      onAccepted: ({ platform, control }) => {
        if (viewerSessionRef.current !== session) return;
        setViewerStatus('connected');
        setViewerPlatform(platform);
        setRemoteControl({ allowed: Boolean(control), platform, reason: '' });
        setCaptureError('');
        pushViewerMessage('system', 'Connected. You are viewing the host\'s screen.');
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
        if (state.allowed) {
          setViewerNotice('');
        }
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
        session.destroy(false);
      },
      onError: (message) => {
        if (viewerSessionRef.current === session) setViewerError(message);
      },
    });

    viewerSessionRef.current = session;
    session.start();
  }

  function leaveViewer() {
    const session = viewerSessionRef.current;
    viewerSessionRef.current = null;
    try {
      session?.destroy(true);
    } catch {
      // The session may already be closed.
    }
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
        // The user can still read the code on screen.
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
    return 'Ready for a helper';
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
            <span className="free-badge"><SparkleIcon width={15} height={15} /> Free for everyone</span>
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
                <li><CheckIcon width={17} height={17} /> No payments or plans</li>
                <li><CheckIcon width={17} height={17} /> You approve every connection</li>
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
                  Get a private ID and password. Give them to your helper. You still decide who gets in.
                </p>
                <button type="button" className="btn btn-amber btn-wide" onClick={startHostSession}>
                  Share this screen
                  <ArrowRightIcon width={19} height={19} />
                </button>
                <div className="action-meta">
                  <ShieldIcon width={16} height={16} /> ID and password appear on the next screen
                </div>
              </article>

              <article className="action-card join-card">
                <div className="action-icon action-icon-light"><LinkIcon width={26} height={26} /></div>
                <p className="action-kicker">I want to help</p>
                <h2>Control a device</h2>
                <p className="action-copy">Enter the ID and password shown on the other person's screen.</p>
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
                      setViewerForm((form) => ({ ...form, id: digitsOnly(event.target.value, 9) }));
                      setViewerError('');
                    }}
                  />
                  <label htmlFor="join-password">Password</label>
                  <input
                    id="join-password"
                    className="code-input"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="000 000"
                    maxLength={7}
                    value={formatPassword(viewerForm.password)}
                    onChange={(event) => {
                      setViewerForm((form) => ({ ...form, password: digitsOnly(event.target.value, 6) }));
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

          <footer className="lobby-footer">
            <span>Session data travels directly between devices and is encrypted in transit.</span>
            <span>HelpBuddy 1.0 · Independent remote assistance</span>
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
          />
          <main className="session-main">
            <div className="session-title-row">
              <div>
                <p className="eyebrow">You are sharing</p>
                <h1>{viewerConnected ? 'Your screen is connected.' : 'Let a helper in.'}</h1>
              </div>
              {!viewerConnected && (
                <button type="button" className="btn btn-quiet btn-small" onClick={startHostSession}>
                  New code
                </button>
              )}
            </div>

            {hostError && (
              <div className="banner banner-error" role="alert">
                <AlertIcon width={19} height={19} />
                <span>{hostError}</span>
                {hostStatus === 'fatal' && (
                  <button type="button" className="text-button" onClick={startHostSession}>Start a new session</button>
                )}
              </div>
            )}

            <div className="host-grid">
              <section className="panel share-card">
                <div className="share-top">
                  <div>
                    <p className="section-kicker">Share these details with your helper</p>
                    <p className="share-sub">They enter both values in HelpBuddy, then you approve them here.</p>
                  </div>
                  <span className={`status-pill tone-${hostStatusTone}`}>
                    {hostStatus !== 'fatal' && <span className="status-dot" />}
                    {hostStatusLabel}
                  </span>
                </div>

                <div className="code-grid">
                  <div className="code-block">
                    <span className="code-label">HelpBuddy ID</span>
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
                  <div className="code-block code-block-password">
                    <span className="code-label">Password</span>
                    <strong>{formatPassword(hostInfo.password)}</strong>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => copyValue(hostInfo.password, 'password')}
                      aria-label="Copy password"
                    >
                      {copied === 'password' ? <CheckIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
                      {copied === 'password' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <p className="micro-note">
                  <ShieldIcon width={17} height={17} />
                  <span>Only share these with someone you trust. Nobody can connect without your approval.</span>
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
                          ? 'Waiting for your helper'
                          : hostStatus === 'reconnecting'
                            ? 'Reconnecting to the network…'
                            : hostStatus === 'fatal'
                              ? 'Could not open the connection'
                              : 'Opening a secure connection…'}
                      </h3>
                      <p>
                        {hostStatus === 'online'
                          ? 'Give them your ID and password. Their request will appear here for approval.'
                          : hostStatus === 'fatal'
                            ? 'Use “New code” above to try again.'
                            : 'Keep this window open. Your ID and password stay the same while HelpBuddy connects.'}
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
                          <strong>{hostControl ? 'Control is on' : 'Control is off'}</strong>
                          <small>
                            {hostControl
                              ? PLATFORM === 'android'
                                ? 'The helper can tap and swipe on your screen.'
                                : 'The helper can use your mouse and keyboard.'
                              : 'The helper can only view your screen.'}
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
                      <li><span>1</span><p>Share your ID and password with someone you trust.</p></li>
                      <li><span>2</span><p>Accept their request when it appears here.</p></li>
                      <li><span>3</span><p>Choose if remote control stays off or on.</p></li>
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
            <RequestModal platform={PLATFORM} onAccept={acceptViewer} onReject={rejectViewer} />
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
                            <strong>{viewerPlatform === 'android' ? 'Touch control is on' : 'Remote control is on'}</strong>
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
                            <strong>View only</strong>
                            <p>{remoteControl.reason || 'The host has not allowed control. Ask them to switch on Remote control in their HelpBuddy window.'}</p>
                          </div>
                        </div>
                      )
                    ) : (
                      <p className="muted-copy">
                        Once the host accepts, their screen appears here. The host can choose to let you control it.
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
    </div>
  );
}
