import React, { useCallback, useEffect, useRef, useState } from 'react';
import { vkForCode } from '../lib/keymap';
import { AlertIcon, KeyIcon, LockIcon } from './Icons';

const clamp01 = (value) => Math.min(1, Math.max(0, value));

async function decodeFrame(buffer) {
  const blob = new Blob([buffer], { type: 'image/jpeg' });
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close?.(),
    };
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Frame decode failed.'));
      element.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export default function RemoteStage({
  viewerStatus,
  hostId,
  frame,
  frameSeq,
  control,
  sendControl,
  captureError,
  passwordWrong,
  onSubmitPassword,
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const sendRef = useRef(sendControl);
  const pointerRef = useRef({ down: false });
  const pressedKeys = useRef(new Set());
  const wheelRef = useRef({ accum: 0, lastAt: 0 });
  const [hasFrame, setHasFrame] = useState(false);
  const [remoteSize, setRemoteSize] = useState(null);
  const [passwordText, setPasswordText] = useState('');

  const showPassword = viewerStatus === 'password';

  useEffect(() => {
    if (!showPassword) setPasswordText('');
  }, [showPassword]);

  const submitPassword = (event) => {
    event.preventDefault();
    const value = passwordText.replace(/\D/g, '').slice(0, 6);
    if (value.length !== 6) return;
    onSubmitPassword?.(value);
  };

  const ready = viewerStatus === 'connected';
  const canControl = ready && Boolean(control?.allowed);
  const platform = control?.platform || 'windows';

  sendRef.current = sendControl;

  useEffect(() => {
    if (viewerStatus !== 'connected') {
      setHasFrame(false);
      setRemoteSize(null);
    }
  }, [viewerStatus]);

  useEffect(() => {
    if (!frame) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const decoded = await decodeFrame(frame);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) {
          decoded.release();
          return;
        }
        if (canvas.width !== decoded.width || canvas.height !== decoded.height) {
          canvas.width = decoded.width;
          canvas.height = decoded.height;
        }
        const context = canvas.getContext('2d', { alpha: false });
        context.drawImage(decoded.source, 0, 0);
        setRemoteSize((previous) => {
          if (previous?.w === decoded.width && previous?.h === decoded.height) return previous;
          return { w: decoded.width, h: decoded.height };
        });
        decoded.release();
        if (!cancelled) setHasFrame(true);
      } catch {
        // A damaged frame is ignored. The next frame replaces it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [frame, frameSeq]);

  const releaseKeys = useCallback(() => {
    for (const code of pressedKeys.current) {
      const mapped = vkForCode(code);
      if (mapped) sendRef.current?.({ kind: 'key', vk: mapped.vk, down: false, extended: mapped.extended });
    }
    pressedKeys.current.clear();
  }, []);

  useEffect(() => {
    if (!canControl || platform === 'android') releaseKeys();
  }, [canControl, platform, releaseKeys]);

  useEffect(
    () => () => {
      releaseKeys();
    },
    [releaseKeys],
  );

  const toNormalized = useCallback(
    (clientX, clientY) => {
      const element = stageRef.current;
      if (!element) return { x: 0, y: 0 };
      const rect = element.getBoundingClientRect();
      let left = rect.left;
      let top = rect.top;
      let width = rect.width;
      let height = rect.height;
      if (remoteSize?.w && remoteSize?.h) {
        const remoteAspect = remoteSize.w / remoteSize.h;
        const boxAspect = rect.width / rect.height;
        if (remoteAspect > boxAspect) {
          width = rect.width;
          height = width / remoteAspect;
          top = rect.top + (rect.height - height) / 2;
        } else {
          height = rect.height;
          width = height * remoteAspect;
          left = rect.left + (rect.width - width) / 2;
        }
      }
      return {
        x: clamp01((clientX - left) / Math.max(1, width)),
        y: clamp01((clientY - top) / Math.max(1, height)),
      };
    },
    [remoteSize],
  );

  const handlePointerDown = (event) => {
    if (!canControl || pointerRef.current.down) return;
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;
    stageRef.current?.focus({ preventScroll: true });
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional.
    }
    const point = toNormalized(event.clientX, event.clientY);
    if (platform === 'android') {
      pointerRef.current = {
        down: true,
        pointerId: event.pointerId,
        start: point,
        last: point,
        startX: event.clientX,
        startY: event.clientY,
        moved: 0,
        startedAt: performance.now(),
      };
    } else {
      const button = event.pointerType === 'mouse' && event.button === 2 ? 'right' : 'left';
      pointerRef.current = { down: true, pointerId: event.pointerId, button };
      sendRef.current?.({ kind: 'mouse', action: 'down', button, x: point.x, y: point.y });
    }
  };

  const handlePointerMove = (event) => {
    const state = pointerRef.current;
    if (!state.down || state.pointerId !== event.pointerId || !canControl) return;
    const point = toNormalized(event.clientX, event.clientY);
    if (platform === 'android') {
      state.last = point;
      const distance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
      if (distance > state.moved) state.moved = distance;
    } else {
      const now = performance.now();
      if (now - (state.lastMoveSent || 0) >= 28) {
        state.lastMoveSent = now;
        sendRef.current?.({ kind: 'mouse', action: 'move', x: point.x, y: point.y });
      }
    }
  };

  const finishPointer = (event, cancelled = false) => {
    const state = pointerRef.current;
    if (!state.down || state.pointerId !== event.pointerId) return;
    pointerRef.current = { down: false };
    if (platform === 'android') {
      if (cancelled) return;
      const point = toNormalized(event.clientX, event.clientY);
      const duration = Math.min(650, Math.max(90, Math.round(performance.now() - state.startedAt)));
      if (state.moved < 12 && duration < 550) {
        sendRef.current?.({ kind: 'tap', x: state.start.x, y: state.start.y });
      } else {
        sendRef.current?.({
          kind: 'swipe',
          x1: state.start.x,
          y1: state.start.y,
          x2: point.x,
          y2: point.y,
          duration,
        });
      }
    } else {
      sendRef.current?.({ kind: 'mouse', action: 'up', button: state.button });
    }
  };

  const handleKeyDown = (event) => {
    if (!canControl || platform === 'android') return;
    const mapped = vkForCode(event.code);
    if (!mapped) return;
    event.preventDefault();
    event.stopPropagation();
    pressedKeys.current.add(event.code);
    sendRef.current?.({ kind: 'key', vk: mapped.vk, down: true, extended: mapped.extended });
  };

  const handleKeyUp = (event) => {
    if (!canControl || platform === 'android') return;
    const mapped = vkForCode(event.code);
    if (!mapped) return;
    event.preventDefault();
    event.stopPropagation();
    pressedKeys.current.delete(event.code);
    sendRef.current?.({ kind: 'key', vk: mapped.vk, down: false, extended: mapped.extended });
  };

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return undefined;
    const onWheel = (event) => {
      if (!canControl) return;
      event.preventDefault();
      if (platform === 'android') {
        const now = performance.now();
        if (now - wheelRef.current.lastAt < 140 || !event.deltaY) return;
        wheelRef.current.lastAt = now;
        const up = event.deltaY > 0;
        sendRef.current?.({ kind: 'swipe', x1: 0.5, y1: up ? 0.4 : 0.6, x2: 0.5, y2: up ? 0.7 : 0.3, duration: 180 });
        return;
      }
      wheelRef.current.accum += event.deltaY;
      while (Math.abs(wheelRef.current.accum) >= 32) {
        const direction = wheelRef.current.accum > 0 ? -1 : 1;
        wheelRef.current.accum -= direction * 32;
        sendRef.current?.({ kind: 'mouse', action: 'wheel', delta: direction * 120 });
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [canControl, platform]);

  const showConnecting = viewerStatus === 'connecting';
  const showWaiting = viewerStatus === 'waiting';
  const passwordFormatted = [passwordText.slice(0, 3), passwordText.slice(3, 6)].filter(Boolean).join(' ');

  return (
    <div
      ref={stageRef}
      className={`remote-stage ${canControl ? 'can-control' : ''} ${hasFrame ? 'has-frame' : ''}`}
      tabIndex={canControl ? 0 : -1}
      role="application"
      aria-label={canControl ? 'Remote screen. Click and type to control it.' : 'Remote screen view'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishPointer(event)}
      onPointerCancel={(event) => finishPointer(event, true)}
      onLostPointerCapture={(event) => {
        if (pointerRef.current.down) finishPointer(event, true);
      }}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={releaseKeys}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="remote-canvas" width="1280" height="720" />

      {ready && hasFrame && (
        <>
          {!canControl && (
            <div className="stage-badge stage-badge-view">
              <LockIcon width={14} height={14} />
              View only{control?.reason ? ` · ${control.reason}` : ''}
            </div>
          )}
          {canControl && (
            <div className="stage-badge stage-badge-control">
              {platform === 'android' ? 'Touch control is on' : 'Control is on · Click the screen to type'}
            </div>
          )}
        </>
      )}

      {ready && captureError && (
        <div className="stage-alert" role="alert">
          <AlertIcon width={17} height={17} />
          <span>{captureError}</span>
        </div>
      )}

      {showConnecting && (
        <div className="stage-overlay">
          <div className="overlay-card">
            <Spinner />
            <h2>Connecting to the host…</h2>
            <p>Looking for HelpBuddy ID {hostId ? hostId.replace(/(\d{3})(?=\d)/g, '$1 ') : ''}.</p>
          </div>
        </div>
      )}

      {showWaiting && (
        <div className="stage-overlay">
          <div className="overlay-card">
            <Spinner />
            <h2>Waiting for approval</h2>
            <p>The host must accept your request. Only they can let you in.</p>
          </div>
        </div>
      )}

      {showPassword && (
        <div className="stage-overlay password-overlay">
          <form className="overlay-card password-card" onSubmit={submitPassword}>
            <span className="overlay-icon password-icon"><KeyIcon width={24} height={24} /></span>
            <h2>Unattended password needed</h2>
            <p>
              This device needs its unattended access password. Enter the 6-digit password set on that device.
            </p>
            <label className="password-label" htmlFor="remote-password">Unattended password</label>
            <input
              id="remote-password"
              className="password-input"
              inputMode="numeric"
              autoComplete="off"
              placeholder="000 000"
              maxLength={7}
              value={passwordFormatted}
              onChange={(event) => setPasswordText(event.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus
            />
            {passwordWrong && (
              <p className="password-error" role="alert">That password is not correct. Try again.</p>
            )}
            <button type="submit" className="btn btn-primary btn-wide" disabled={passwordText.length !== 6}>
              Send password
            </button>
          </form>
        </div>
      )}

      {ready && !hasFrame && (
        <div className="stage-overlay">
          {captureError ? (
            <div className="overlay-card">
              <span className="overlay-icon overlay-icon-warn"><AlertIcon width={24} height={24} /></span>
              <h2>Screen is not available</h2>
              <p>{captureError}</p>
              <p className="overlay-sub">You can still use chat. The host can try sharing again.</p>
            </div>
          ) : (
            <div className="overlay-card">
              <Spinner />
              <h2>Connecting to the host's screen…</h2>
              <p>The host may be choosing a screen or granting permission.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
