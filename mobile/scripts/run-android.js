/**
 * Installs/launches the KSP Android app over USB.
 * Does not use Expo "development build" / Expo Go (those fail without expo-dev-client).
 */
const { execSync, spawnSync, spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PACKAGE = 'com.ksptransport.app';
const ACTIVITY = 'com.ksptransport.app.MainActivity';
const ROOT = path.resolve(__dirname, '..');
const ANDROID = path.join(ROOT, 'android');
const METRO_PORT = 8081;
const APK_DIR = path.join(ANDROID, 'app', 'build', 'outputs', 'apk', 'debug');

const args = new Set(process.argv.slice(2));
const forceRebuild = args.has('--rebuild');
const skipLaunch = args.has('--install-only');
const startMetro = args.has('--metro');

function run(cmd, opts = {}) {
  return execSync(cmd, {
    stdio: opts.silent ? 'pipe' : 'inherit',
    encoding: 'utf8',
    shell: true,
    cwd: opts.cwd,
    env: opts.env || process.env,
  });
}

function runOut(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', shell: true }).trim();
  } catch (err) {
    return String(err.stdout || err.stderr || '').trim();
  }
}

function requireDevice() {
  const out = runOut('adb devices');
  const devices = out
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.endsWith('\tdevice') || /\sdevice$/.test(line));
  if (!devices.length) {
    console.error('No Android phone/emulator found.');
    console.error('Connect USB, enable USB debugging, then run: adb devices');
    process.exit(1);
  }
  const serial = devices[0].split(/\s+/)[0];
  console.log('Device:', serial);
  return serial;
}

function findApk() {
  if (!fs.existsSync(APK_DIR)) return null;
  const files = fs
    .readdirSync(APK_DIR)
    .filter((name) => name.toLowerCase().endsWith('.apk'))
    .map((name) => {
      const full = path.join(APK_DIR, name);
      return { full, mtime: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
  return files[0]?.full || null;
}

function isInstalled() {
  const out = runOut(`adb shell pm path ${PACKAGE}`);
  return /package:/.test(out);
}

function buildApk() {
  console.log('Building debug APK (this can take several minutes)...');
  const env = {
    ...process.env,
    GRADLE_USER_HOME: path.join(process.env.USERPROFILE || process.env.HOME || '', '.gradle'),
    NODE_ENV: 'development',
  };
  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  run(`${gradlew} assembleDebug`, { cwd: ANDROID, env });
}

function installApk(apkPath) {
  console.log('Installing', apkPath);
  const remote = '/data/local/tmp/ksp.apk';
  run(`adb push "${apkPath}" ${remote}`);
  const install = spawnSync('adb', ['shell', 'pm', 'install', '-r', '--user', '0', remote], {
    encoding: 'utf8',
  });
  const combined = `${install.stdout || ''}\n${install.stderr || ''}`;
  if (install.status !== 0 || /Failure|error/i.test(combined)) {
    console.log('pm install failed, trying adb install -r ...');
    run(`adb install -r "${apkPath}"`);
  } else {
    process.stdout.write(combined);
  }
}

/**
 * The phone always asks for Metro on 8081 and the backend on 5000.
 * metroPort is the PC port KSP's Metro really runs on (8081 unless another project already uses it).
 */
function reversePorts(metroPort = METRO_PORT) {
  for (const [devicePort, pcPort] of [[METRO_PORT, metroPort], [5000, 5000]]) {
    const port = devicePort;
    const result = spawnSync('adb', ['reverse', `tcp:${devicePort}`, `tcp:${pcPort}`], {
      encoding: 'utf8',
      timeout: 8000,
    });
    if (result.error && result.error.code === 'ETIMEDOUT') {
      console.warn(`adb reverse ${port} timed out (already forwarded?).`);
    } else if (result.status !== 0) {
      console.warn(`adb reverse ${port} skipped:`, (result.stderr || result.stdout || '').trim());
    }
  }
}

function launch() {
  console.log('Opening KSP Transport on the phone...');
  // -S stops a running copy first, so the app always loads the fresh bundle from Metro.
  run(`adb shell am start -S -n ${PACKAGE}/${ACTIVITY}`);
}

/** Server IP from src/services/api.ts, so the message below never goes stale. */
function lanIp() {
  try {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'services', 'api.ts'), 'utf8');
    const m = src.match(/CURRENT_WIFI_IP\s*=\s*['"]\s*([^'"\s]+)\s*['"]/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function metroStatus(port = METRO_PORT) {
  return new Promise((resolve) => {
    const req = http.get({ host: 'localhost', port, path: '/status', timeout: 2000 }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve(body.includes('packager-status:running')));
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

/** Which Expo project a running Metro serves (its app.json slug), or null if none answers. */
function metroSlug(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: 'localhost', port, path: '/', timeout: 20000, headers: { 'expo-platform': 'android', accept: 'application/expo+json,application/json' } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            const j = JSON.parse(body);
            resolve(j?.extra?.expoClient?.slug || j?.slug || 'unknown');
          } catch {
            resolve('unknown');
          }
        });
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve('unknown'); });
  });
}

const OUR_SLUG = (() => {
  try { return require(path.join(ROOT, 'app.json')).expo.slug; } catch { return 'ksp-transport'; }
})();

/** Old Metro/Expo caches can serve untransformed React Native code (Hermes: "private properties are not supported"). */
function clearCaches() {
  const targets = [path.join(ROOT, 'node_modules', '.cache'), path.join(ROOT, '.expo')];
  const tmp = os.tmpdir();
  try {
    for (const name of fs.readdirSync(tmp)) {
      if (name.startsWith('metro-') || name.startsWith('haste-map-')) targets.push(path.join(tmp, name));
    }
  } catch { /* temp folder not readable: Metro --clear still resets its own cache */ }
  for (const t of targets) {
    try { fs.rmSync(t, { recursive: true, force: true }); } catch { /* in use: skip */ }
  }
}

async function startMetroThenLaunch() {
  // Another project's Metro (e.g. Goods Shed) on 8081 would send its own code to this app.
  let metroPort = METRO_PORT;
  if (await metroStatus(METRO_PORT)) {
    const slug = await metroSlug(METRO_PORT);
    if (slug === OUR_SLUG) {
      console.log(`KSP Metro is already running on port ${METRO_PORT}. Opening the app with it.`);
      console.log('If you see a blank screen, stop that Metro (Ctrl+C in its terminal) and run npm run android again.');
      if (!skipLaunch) { reversePorts(METRO_PORT); launch(); }
      return;
    }
    metroPort = 0;
    for (let p = METRO_PORT + 1; p <= METRO_PORT + 20; p++) {
      if (!(await metroStatus(p)) && (await metroSlug(p)) === null) { metroPort = p; break; }
    }
    if (!metroPort) {
      console.error(`Port ${METRO_PORT} is used by another project (${slug}) and no free port was found. Stop the other Metro and retry.`);
      process.exit(1);
    }
    console.log(`Port ${METRO_PORT} is used by another project (${slug}). Starting KSP Metro on port ${metroPort} instead.`);
  }
  console.log('Clearing Metro cache...');
  clearCaches();
  console.log('Starting Metro (fresh cache). Keep this terminal open.');
  const expoBin = path.join(ROOT, 'node_modules', 'expo', 'bin', 'cli');
  const child = spawn(process.execPath, [expoBin, 'start', '--clear', '--port', String(metroPort)], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code || 0));
  process.on('SIGINT', () => child.kill('SIGINT'));

  // Open the app only once Metro answers, so it never starts against a missing bundler.
  const started = Date.now();
  while (!(await metroStatus(metroPort))) {
    if (Date.now() - started > 180000) {
      console.warn('Metro did not become ready within 3 minutes. Reload the app once it is ready.');
      return;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!skipLaunch) {
    // Phone port 8081 → this Metro's PC port; phone 5000 → backend.
    reversePorts(metroPort);
    launch();
    console.log('App opened. First load after clearing the cache takes a little longer. Press "r" here to reload.');
  }
}

async function main() {
  requireDevice();
  reversePorts();

  let apk = findApk();
  const installed = isInstalled();

  if (forceRebuild || !apk) {
    buildApk();
    apk = findApk();
  }
  if (!apk) {
    console.error('No debug APK found after build.');
    process.exit(1);
  }
  if (forceRebuild || !installed) {
    installApk(apk);
  } else {
    console.log('KSP app already installed. Use npm run android -- --rebuild to reinstall.');
  }

  console.log('Local backend: http://localhost:5000  (USB via adb reverse)');
  const ip = lanIp();
  if (ip) console.log(`LAN backend:   http://${ip}:5000`);

  if (startMetro) {
    await startMetroThenLaunch();
  } else if (!skipLaunch) {
    launch();
  }
}

main().catch((err) => {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
