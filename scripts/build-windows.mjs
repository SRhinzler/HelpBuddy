import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = '1.0.0';

function run(command, args, { allowFailure = false, cwd = root, quiet = false, env = {} } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
      ELECTRON_BUILDER_ALLOW_UNRESOLVED_DEPENDENCIES: 'true',
      ...env,
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) process.exit(result.status ?? 1);
  return result;
}

function findMakensis() {
  const local = run('bash', ['-lc', 'command -v makensis'], { allowFailure: true, quiet: true });
  const found = (local.stdout || '').trim();
  if (found && fs.existsSync(found)) return found;

  const cache = process.env.ELECTRON_BUILDER_CACHE;
  const roots = [
    cache,
    path.join(os.homedir(), '.cache', 'electron-builder'),
    path.join(os.homedir(), 'AppData', 'Local', 'electron-builder', 'Cache'),
  ].filter(Boolean);

  const stack = roots.filter((dir) => fs.existsSync(dir)).map((dir) => ({ dir, depth: 0 }));
  while (stack.length) {
    const { dir, depth } = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isFile() && entry.name === 'makensis' && full.split(path.sep).includes('linux')) return full;
      if (entry.isDirectory() && depth < 5) stack.push({ dir: full, depth: depth + 1 });
    }
  }
  return null;
}

function buildPortableExe(builder) {
  const code = run(builder, ['--win', 'portable', '--x64', '--publish', 'never'], { allowFailure: true }).status;
  if (code !== 0) return false;
  const outputDir = path.join(root, 'dist', 'windows');
  const name = `HelpBuddy-${version}-Windows-x64.exe`;
  const file = path.join(outputDir, name);
  if (!fs.existsSync(file)) return false;
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.copyFileSync(file, path.join(root, 'dist', name));
  console.log(`Windows portable app: ${path.join(root, 'dist', name)}`);
  return true;
}

function buildSetupExe(builder) {
  const dirResult = run(builder, ['--win', 'dir', '--x64', '--publish', 'never'], { allowFailure: true });
  if (dirResult.status !== 0) return false;

  let makensis = findMakensis();
  if (!makensis) {
    console.log('NSIS compiler is not cached yet. Preparing Windows packaging tools...');
    run(builder, ['--win', 'portable', '--x64', '--publish', 'never'], { allowFailure: true, quiet: true });
    makensis = findMakensis();
  }
  if (!makensis) {
    console.error('makensis was not found. Install NSIS or build the Windows package on Windows.');
    return false;
  }

  const setupName = `HelpBuddy-${version}-Windows-x64-Setup.exe`;
  const setupPath = path.join(root, 'dist', setupName);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.rmSync(setupPath, { force: true });

  const compile = run(makensis, [
    `-DSTAGE=${path.join(root, 'dist', 'windows', 'win-unpacked')}`,
    `-DOUTFILE=${setupPath}`,
    `-DAPP_VERSION=${version}`,
    path.join(root, 'build', 'installer.nsi'),
  ], { allowFailure: true, env: { NSISDIR: path.dirname(path.dirname(makensis)) } });
  if (compile.status !== 0 || !fs.existsSync(setupPath)) return false;

  fs.copyFileSync(setupPath, path.join(root, 'dist', 'HelpBuddy-Windows-Setup.exe'));
  console.log(`Windows installer: ${setupPath}`);

  const zipCheck = run('zip', ['-v'], { allowFailure: true, quiet: true });
  if (zipCheck.status === 0) {
    const zipPath = path.join(root, 'dist', `HelpBuddy-${version}-Windows-x64-portable.zip`);
    fs.rmSync(zipPath, { force: true });
    const zipResult = run('zip', ['-qr', zipPath, '.'], { cwd: path.join(root, 'dist', 'windows', 'win-unpacked'), allowFailure: true, quiet: true });
    if (zipResult.status === 0) {
      console.log(`Windows portable folder: ${zipPath}`);
    }
  }
  return true;
}

if (!fs.existsSync(path.join(root, 'dist-web', 'index.html'))) {
  console.error('dist-web is missing. Run "npm run build" first.');
  process.exit(1);
}

if (!fs.existsSync(path.join(root, 'build', 'icon.ico'))) {
  run(process.execPath, [path.join(root, 'scripts', 'make-icons.mjs')]);
}

const builder = path.join(root, 'node_modules', '.bin', 'electron-builder');
fs.rmSync(path.join(root, 'dist', 'windows'), { recursive: true, force: true });

let ok = false;
if (process.platform === 'win32') {
  ok = buildPortableExe(builder);
} else {
  ok = buildSetupExe(builder);
}
if (!ok) {
  console.error('Windows build failed.');
  process.exit(1);
}
