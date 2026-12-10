// PC Manager: a small tray app. Feature 1 = Cursor Adjustment.
// When running, every few seconds it asks the OS how long the PC has had no input.
// Once that reaches the idle limit (3 minutes by default) it moves the cursor a few
// pixels for ~5 seconds, then puts it back where it was.
// The window only exists while it is open; closing it frees its memory and the app
// keeps running in the tray.
const { app, BrowserWindow, Tray, Menu, nativeImage, powerMonitor, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createMover } = require('./mover');

// Keep it light: no GPU process.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-software-rasterizer');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const CHECK_EVERY_MS = 5000;   // how often idle time is read (one cheap OS call)
const NUDGE_FOR_MS = 5000;     // how long the cursor moves once idle
const STEP_MS = 250;           // one out-and-back move per step
const PIXELS = 10;             // distance per move
const DIRECTIONS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],  // right, left, down, up
  [1, 1], [-1, -1], [1, -1], [-1, 1], // diagonals
];

const settingsFile = path.join(app.getPath('userData'), 'settings.json');
// running: false = paused. The app does nothing until Start is pressed.
let settings = { running: false, idleMinutes: 3, startAtLogin: true };
try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile, 'utf8'))); } catch (_) {}
function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
  } catch (_) {}
}

let tray = null;
let win = null;
let timer = null;
let mover = null;
let moverError = null;
let nudging = false;
let lastNudgeAt = 0;
let lastNudgeLabel = 'not yet';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function nudge() {
  if (!mover || nudging) return;
  nudging = true;
  refreshUi();
  try {
    const origin = mover.position();
    const end = Date.now() + NUDGE_FOR_MS;
    let i = Math.floor(Math.random() * DIRECTIONS.length);
    while (Date.now() < end) {
      const [dx, dy] = DIRECTIONS[i++ % DIRECTIONS.length];
      mover.nudge(dx * PIXELS, dy * PIXELS);
      await sleep(STEP_MS / 2);
      mover.nudge(-dx * PIXELS, -dy * PIXELS);
      await sleep(STEP_MS / 2);
    }
    mover.restore(origin);
    lastNudgeAt = Date.now();
    lastNudgeLabel = new Date(lastNudgeAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (err) {
    moverError = String(err && err.message ? err.message : err);
  } finally {
    nudging = false;
    refreshUi();
  }
}

function tick() {
  if (!settings.running || nudging || !mover) return;
  const limit = settings.idleMinutes * 60;
  const idle = powerMonitor.getSystemIdleTime(); // seconds since last real or injected input
  // The second check stops back-to-back runs on systems where injected input
  // does not reset the idle clock (some Wayland setups).
  if (idle >= limit && Date.now() - lastNudgeAt >= limit * 1000) nudge();
}

// The idle check only runs while started; when paused there is no timer at all.
function setRunning(on) {
  settings.running = !!on;
  saveSettings();
  clearInterval(timer);
  timer = settings.running ? setInterval(tick, CHECK_EVERY_MS) : null;
  refreshUi();
}

// ---- start at login (opens hidden in the tray) ----
function applyStartAtLogin() {
  if (!app.isPackaged) return;
  if (process.platform === 'win32') {
    app.setLoginItemSettings({ openAtLogin: settings.startAtLogin, args: ['--hidden'] });
  } else if (process.platform === 'linux') {
    const file = path.join(os.homedir(), '.config', 'autostart', 'pc-manager.desktop');
    try {
      if (settings.startAtLogin) {
        const exec = process.env.APPIMAGE || process.execPath;
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, [
          '[Desktop Entry]', 'Type=Application', 'Name=PC Manager',
          `Exec="${exec}" --hidden`, 'X-GNOME-Autostart-enabled=true', '',
        ].join('\n'));
      } else if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    } catch (_) {}
  }
}

// ---- state shared with the window and tray ----
function state() {
  return {
    running: settings.running,
    idleMinutes: settings.idleMinutes,
    startAtLogin: settings.startAtLogin,
    nudging,
    lastNudge: lastNudgeLabel,
    error: moverError,
    version: app.getVersion(),
  };
}
function statusText() {
  if (moverError) return 'Error: ' + moverError;
  if (!settings.running) return 'Paused';
  return nudging ? 'Moving cursor…' : `Running · nudges after ${settings.idleMinutes} min idle`;
}

function trayIcon(name) {
  const size = process.platform === 'win32' ? 16 : 22;
  return nativeImage.createFromPath(path.join(__dirname, 'assets', name)).resize({ width: size, height: size });
}

function refreshUi() {
  if (win && !win.isDestroyed()) win.webContents.send('state', state());
  if (!tray) return;
  tray.setImage(trayIcon(settings.running && !moverError ? 'tray.png' : 'tray-paused.png'));
  tray.setToolTip(`PC Manager\nCursor Adjustment: ${statusText()}\nLast nudge: ${lastNudgeLabel}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'PC Manager', enabled: false },
    { label: 'Cursor Adjustment: ' + statusText(), enabled: false },
    { type: 'separator' },
    { label: '▶  Start', enabled: !settings.running, click: () => setRunning(true) },
    { label: '❚❚  Pause', enabled: settings.running, click: () => setRunning(false) },
    { type: 'separator' },
    { label: 'Open PC Manager', click: openWindow },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

function openWindow() {
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 380,
    height: 440,
    resizable: false,
    maximizable: false,
    title: 'PC Manager',
    icon: path.join(__dirname, 'assets', 'tray.png'),
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'ui.html'));
  win.on('closed', () => { win = null; }); // window destroyed, renderer memory freed
}

ipcMain.handle('get-state', () => state());
ipcMain.handle('start', () => { setRunning(true); return state(); });
ipcMain.handle('pause', () => { setRunning(false); return state(); });
ipcMain.handle('test', () => { nudge(); return state(); });
ipcMain.handle('set-idle', (_e, m) => {
  const n = Number(m);
  if ([1, 2, 3, 5, 10, 15].includes(n)) { settings.idleMinutes = n; saveSettings(); refreshUi(); }
  return state();
});
ipcMain.handle('set-login', (_e, on) => {
  settings.startAtLogin = !!on; saveSettings(); applyStartAtLogin(); refreshUi();
  return state();
});

app.on('second-instance', openWindow);

app.whenReady().then(() => {
  try { mover = createMover(); } catch (err) { moverError = String(err.message || err); }
  applyStartAtLogin();
  tray = new Tray(trayIcon('tray-paused.png'));
  tray.on('click', openWindow);
  setRunning(settings.running);
  if (!process.argv.includes('--hidden')) openWindow();
});

// Closing the window keeps the app alive in the tray.
app.on('window-all-closed', (e) => e.preventDefault());
