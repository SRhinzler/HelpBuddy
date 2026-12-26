import { hasAndroidBridge, hasElectron } from './platform';

let pendingCapture = null;
let activeAndroidError = null;

if (typeof window !== 'undefined') {
  window.__hbAndroidCaptureResult = (ok, message) => {
    if (!pendingCapture) return;
    const { resolve, reject } = pendingCapture;
    pendingCapture = null;
    if (ok) resolve(true);
    else reject(new Error(message || 'Screen sharing permission was denied.'));
  };
  window.__hbAndroidCaptureStopped = (message) => {
    const handler = activeAndroidError;
    activeAndroidError = null;
    if (handler) handler(new Error(message || 'Screen sharing stopped.'));
  };
}

function androidCapture() {
  if (pendingCapture) return pendingCapture.promise;
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  pendingCapture = { resolve, reject, promise };
  try {
    window.AndroidBridge.startScreenCapture();
  } catch (error) {
    pendingCapture = null;
    reject(error);
  }
  return promise;
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Starts capturing the host screen and sends JPEG frames as ArrayBuffers.
 * Returns a stop function. The pipeline keeps running while frames are dropped
 * by the session if no viewer is connected.
 */
export async function startScreenPipeline({ onFrame, onError }) {
  if (hasAndroidBridge()) {
    await androidCapture();
    activeAndroidError = onError || null;
    try {
      window.AndroidBridge.setKeepScreenOn(true);
    } catch {
      // Keeping the screen awake is optional.
    }
    let stopped = false;
    const timer = window.setInterval(() => {
      if (stopped) return;
      try {
        const frame = window.AndroidBridge.getFrame();
        if (frame) onFrame(base64ToArrayBuffer(frame));
      } catch (error) {
        onError?.(error);
      }
    }, 90);

    return () => {
      stopped = true;
      activeAndroidError = null;
      window.clearInterval(timer);
      try {
        window.AndroidBridge.setKeepScreenOn(false);
      } catch {
        // The activity may already be closing.
      }
      try {
        window.AndroidBridge.stopScreenCapture();
      } catch {
        // The activity may already be closing.
      }
    };
  }

  let stream;
  if (hasElectron()) {
    const sources = await window.helpbuddy.getScreenSources();
    if (!sources.length) throw new Error('No screen was found to share.');
    const preferred = sources.find((source) => source.id.startsWith('screen:')) || sources[0];
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: preferred.id,
          maxWidth: 1920,
          maxHeight: 1080,
          maxFrameRate: 15,
        },
      },
    });
  } else {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('This browser cannot share a screen. Use the Windows or Android app.');
    }
    stream = await navigator.mediaDevices.getDisplayMedia({
      audio: false,
      video: { frameRate: { ideal: 12, max: 15 }, width: { max: 1920 } },
    });
  }

  return startVideoFramePipeline(stream, onFrame, onError);
}

export function startVideoFramePipeline(stream, onFrame, onError) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  let stopped = false;
  let encoding = false;
  let timer = null;
  let lastAt = 0;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer) window.clearTimeout(timer);
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };

  stream.getVideoTracks().forEach((track) => {
    track.addEventListener('ended', () => {
      if (!stopped) {
        stop();
        onError?.(new Error('Screen sharing was stopped.'));
      }
    });
  });

  const tick = () => {
    if (stopped) return;
    timer = window.setTimeout(tick, 70);
    if (encoding || video.readyState < 2 || video.videoWidth < 64 || video.videoHeight < 64) return;
    const now = performance.now();
    if (now - lastAt < 75) return;
    lastAt = now;

    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(2, Math.round(video.videoWidth * scale));
    const height = Math.max(2, Math.round(video.videoHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.drawImage(video, 0, 0, width, height);
    encoding = true;
    canvas.toBlob(
      async (blob) => {
        try {
          if (!stopped && blob) onFrame(await blob.arrayBuffer());
        } catch (error) {
          onError?.(error);
        } finally {
          encoding = false;
        }
      },
      'image/jpeg',
      0.68,
    );
  };

  video
    .play()
    .then(() => {
      tick();
    })
    .catch((error) => {
      stop();
      onError?.(error);
    });

  return stop;
}
