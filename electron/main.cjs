const { app, BrowserWindow, ipcMain, desktopCapturer, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

let mainWindow = null;
let controlProcess = null;
let controlBuffer = '';

const isDev = !app.isPackaged && process.env.HELPBUDDY_DEV === '1';
const devUrl = process.env.HELPBUDDY_DEV_URL || 'http://localhost:3000';

function helperPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'control.ps1');
  return path.join(__dirname, 'control.ps1');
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
