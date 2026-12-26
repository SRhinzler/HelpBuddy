const { app, BrowserWindow, ipcMain, desktopCapturer, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');

let mainWindow = null;
let controlProcess = null;
let controlBuffer = '';

const isDev = !app.isPackaged && process.env.HELPBUDDY_DEV === '1';
const devUrl = process.env.HELPBUDDY_DEV_URL || 'http://localhost:3000';

function helperPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'control.ps1');
  return path.join(__dirname, 'control.ps1');
}

function deviceFilePath() {
  return path.join(app.getPath('userData'), 'device.json');
}

function newDeviceId() {
  let id = '';
  do {
    id = '';
    for (let i = 0; i < 9; i += 1) id += String(crypto.randomInt(0, 10));
  } while (id.startsWith('0'));
  return id;
}

function readDeviceInfo() {
  const name = (os.hostname() || '').trim().slice(0, 48) || 'Windows PC';
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(deviceFilePath(), 'utf8')) || {};
  } catch {
    saved = {};
  }
  let id = String(saved.id || '');
  if (!/^\d{9}$/.test(id)) {
    id = newDeviceId();
    try {
      fs.mkdirSync(path.dirname(deviceFilePath()), { recursive: true });
      fs.writeFileSync(deviceFilePath(), JSON.stringify({ id, name }, null, 2));
    } catch {
      // The ID still works for this run, but it may change after a restart.
    }
  }
  return { id, name };
}

function writeDeviceId(id) {
  if (!/^\d{9}$/.test(String(id || ''))) return readDeviceInfo();
  const current = readDeviceInfo();
  const next = { id: String(id), name: current.name };
  try {
    fs.mkdirSync(path.dirname(deviceFilePath()), { recursive: true });
    fs.writeFileSync(deviceFilePath(), JSON.stringify(next, null, 2));
  } catch {
    // Keep running with the new ID for this session.
  }
  return next;
}

function createWindow() {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 660,
    backgroundColor: '#f2f7f6',
    title: 'HelpBuddy',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('enter-full-screen', () => {
    if (mainWindow) mainWindow.webContents.send('hb:fullscreen-changed', true);
  });
  mainWindow.on('leave-full-screen', () => {
    if (mainWindow) mainWindow.webContents.send('hb:fullscreen-changed', false);
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    stopControl();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist-web', 'index.html'));
  }
}

function stopControl() {
  if (!controlProcess) return;
  const child = controlProcess;
  controlProcess = null;
  controlBuffer = '';
  try {
    if (!child.killed && child.stdin.writable) child.stdin.write('quit\n');
  } catch {
    // The helper may already be closed.
  }
  const timer = setTimeout(() => {
    try {
      if (!child.killed) child.kill();
    } catch {
      // The helper already exited.
    }
  }, 900);
  child.once('exit', () => clearTimeout(timer));
}

function startControl() {
  return new Promise((resolve) => {
    if (controlProcess && !controlProcess.killed) {
      resolve({ ok: true });
      return;
    }
    const script = helperPath();
    if (!fs.existsSync(script)) {
      resolve({ ok: false, error: 'The Windows control helper is missing.' });
      return;
    }
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    let child;
    try {
      child = spawn(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
      );
    } catch (error) {
      resolve({ ok: false, error: error?.message || 'Could not start the Windows control helper.' });
      return;
    }
    controlProcess = child;
    controlBuffer = '';

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => {
      controlBuffer += text;
      if (controlBuffer.includes('READY')) finish({ ok: true });
      if (controlBuffer.length > 2000) controlBuffer = controlBuffer.slice(-200);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text) => {
      if (controlBuffer.length < 8000) controlBuffer += text;
    });
    child.on('error', (error) => {
      if (controlProcess === child) controlProcess = null;
      finish({ ok: false, error: error?.message || 'Could not start the Windows control helper.' });
    });
    child.on('exit', () => {
      if (controlProcess === child) controlProcess = null;
      finish({ ok: false, error: 'The Windows control helper stopped before it was ready.' });
    });

    const timer = setTimeout(() => {
      if (!settled) {
        // A slow first PowerShell start can still become ready. Keep it alive and
        // tell the UI to retry instead of killing a helper that may work shortly.
        finish({ ok: false, error: 'Windows remote control is taking too long to start. Try again.' });
      }
    }, 15000);
  });
}

function setupIpc() {
  ipcMain.handle('hb:screen-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 0, height: 0 },
      fetchWindowIcons: false,
    });
    return sources.map((source) => ({ id: source.id, name: source.name }));
  });

  ipcMain.handle('hb:device-info', async () => readDeviceInfo());

  ipcMain.handle('hb:set-device-id', async (_event, id) => writeDeviceId(id).id);

  ipcMain.handle('hb:set-fullscreen', async (event, on) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    win.setFullScreen(Boolean(on));
    return win.isFullScreen();
  });

  ipcMain.handle('hb:control-start', async () => startControl());

  ipcMain.handle('hb:control-stop', async () => {
    stopControl();
    return true;
  });

  ipcMain.on('hb:control-input', (_event, line) => {
    if (!controlProcess || controlProcess.killed || !controlProcess.stdin.writable) return;
    if (typeof line !== 'string' || line.length > 6000 || /[\r\n]/.test(line)) return;
    const allowed = /^(move|button|wheel|key|text|quit)\b/;
    if (!allowed.test(line)) return;
    try {
      controlProcess.stdin.write(`${line}\n`);
    } catch {
      stopControl();
    }
  });
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.helpbuddy.desktop');
  setupIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopControl();
  app.quit();
});

app.on('before-quit', () => {
  stopControl();
});
