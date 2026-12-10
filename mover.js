// Native cursor control with no compiled addon to rebuild (koffi ships prebuilt binaries).
// Windows: user32 mouse_event (real input, resets the OS idle timer) + SetCursorPos to restore.
// Linux X11: XTest fake motion events (real input, resets the idle timer).
// Linux Wayland: falls back to `ydotool` when it is installed.
const { execFile, execFileSync } = require('child_process');

function createWindows() {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const POINT = koffi.struct('CA_POINT', { x: 'int32', y: 'int32' });
  const GetCursorPos = user32.func('bool __stdcall GetCursorPos(_Out_ CA_POINT *p)');
  const SetCursorPos = user32.func('bool __stdcall SetCursorPos(int x, int y)');
  const mouseEvent = user32.func(
    'void __stdcall mouse_event(uint32 flags, int32 dx, int32 dy, uint32 data, uintptr extra)'
  );
  const MOUSEEVENTF_MOVE = 0x0001;
  return {
    name: 'win32',
    position() {
      const p = {};
      return GetCursorPos(p) ? p : null;
    },
    nudge(dx, dy) {
      mouseEvent(MOUSEEVENTF_MOVE, dx, dy, 0, 0);
    },
    restore(p) {
      if (p) SetCursorPos(p.x, p.y);
    },
  };
}

function createX11() {
  const koffi = require('koffi');
  const x11 = koffi.load('libX11.so.6');
  const xtst = koffi.load('libXtst.so.6');
  const XOpenDisplay = x11.func('void *XOpenDisplay(const char *name)');
  const XDefaultRootWindow = x11.func('unsigned long XDefaultRootWindow(void *d)');
  const XFlush = x11.func('int XFlush(void *d)');
  const XQueryPointer = x11.func(
    'int XQueryPointer(void *d, unsigned long w, _Out_ unsigned long *root, _Out_ unsigned long *child, _Out_ int *rx, _Out_ int *ry, _Out_ int *wx, _Out_ int *wy, _Out_ unsigned int *mask)'
  );
  const XTestFakeRelativeMotionEvent = xtst.func(
    'int XTestFakeRelativeMotionEvent(void *d, int x, int y, unsigned long delay)'
  );
  const XTestFakeMotionEvent = xtst.func(
    'int XTestFakeMotionEvent(void *d, int screen, int x, int y, unsigned long delay)'
  );
  const display = XOpenDisplay(null);
  if (!display) throw new Error('Cannot open X display');
  const root = XDefaultRootWindow(display);
  return {
    name: 'x11',
    position() {
      const r = [0], c = [0], rx = [0], ry = [0], wx = [0], wy = [0], m = [0];
      return XQueryPointer(display, root, r, c, rx, ry, wx, wy, m) ? { x: rx[0], y: ry[0] } : null;
    },
    nudge(dx, dy) {
      XTestFakeRelativeMotionEvent(display, dx, dy, 0);
      XFlush(display);
    },
    restore(p) {
      if (!p) return;
      XTestFakeMotionEvent(display, -1, p.x, p.y, 0);
      XFlush(display);
    },
  };
}

function createYdotool() {
  execFileSync('ydotool', ['help'], { stdio: 'ignore', timeout: 2000 });
  return {
    name: 'ydotool',
    position: () => null,
    nudge(dx, dy) {
      execFile('ydotool', ['mousemove', '-x', String(dx), '-y', String(dy)], () => {});
    },
    restore() {},
  };
}

function createMover() {
  if (process.platform === 'win32') return createWindows();
  if (process.platform === 'linux') {
    const wayland = process.env.XDG_SESSION_TYPE === 'wayland' || !process.env.DISPLAY;
    if (wayland) {
      try { return createYdotool(); } catch (_) { /* fall through to XWayland */ }
    }
    return createX11();
  }
  throw new Error('Unsupported platform: ' + process.platform);
}

module.exports = { createMover };
