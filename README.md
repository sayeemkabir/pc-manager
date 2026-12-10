# PC Manager

A small Windows + Linux tray app. Its first feature is **Cursor Adjustment**: when your PC has had
no mouse or keyboard activity for 3 minutes, it moves the cursor a few pixels (left/right, up/down,
diagonally) for about 5 seconds, then puts it back exactly where it was. The PC counts that as
activity, so it stays awake and "active".

## Download

Grab the latest build from **[Releases](../../releases/latest)**:

| System  | File | How |
|---------|------|-----|
| Windows | `PC-Manager-Setup-x.y.z.exe` | Installer (recommended) |
| Windows | `PC-Manager-Portable-x.y.z.exe` | No install, just run |
| Linux   | `PC-Manager-x.y.z-x86_64.AppImage` | `chmod +x PC-Manager-*.AppImage && ./PC-Manager-*.AppImage` |
| Linux   | `pc-manager_x.y.z_amd64.deb` | `sudo apt install ./pc-manager_*_amd64.deb` |

Windows may show a SmartScreen warning because the app isn't code-signed: click **More info → Run anyway**.

## Using it

- The app opens **paused**. Press **▶ Start** to turn Cursor Adjustment on, **❚❚ Pause** to stop it.
  Start/Pause are also in the tray icon menu (blue icon = running, gray = paused).
- Closing the window doesn't quit the app; it keeps running in the tray. Use **Quit** in the tray menu to exit.
- **Move cursor after idle for**: 1, 2, 3 (default), 5, 10 or 15 minutes.
- **Open at login**: starts hidden in the tray when you sign in. Your Start/Pause choice is remembered.
- **Test: move the cursor now**: runs one 5-second move right away.

## How light is it?

- While paused, nothing runs: no timer at all.
- While running, it makes one cheap OS call every 5 seconds (`how long has the PC been idle?`).
- GPU acceleration is off, and closing the window frees the window's memory.
- The cursor moves through the OS input system (`user32` on Windows, XTest on Linux/X11)
  via [koffi](https://koffi.dev), so there is no native addon to compile.

## Linux notes

- **X11** sessions work out of the box (needs `libxtst6`, installed on almost every desktop).
- **Wayland** (default on recent GNOME/Ubuntu) doesn't let apps move the real cursor. Install
  [`ydotool`](https://github.com/ReimuNotMoe/ydotool) and run its daemon (`ydotoold`), and PC Manager
  will use it automatically. Or pick "Ubuntu on Xorg" on the login screen.
- On GNOME the tray icon needs the *AppIndicator* extension (preinstalled on Ubuntu).

## Develop

```bash
npm install
npm start            # run from source
npm run dist:win     # build Windows installer + portable into dist/
npm run dist:linux   # build AppImage + .deb (run on Linux)
```

Pushing a tag like `v1.0.1` builds both platforms on GitHub Actions and publishes a release.

Code layout: `main.js` (app, tray, idle timer), `mover.js` (OS cursor control), `ui.html` +
`preload.js` (window), `scripts/make-icons.js` (draws the icons).
