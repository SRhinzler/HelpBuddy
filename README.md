# HelpBuddy

HelpBuddy is an independent, free remote-assistance app for Windows and Android. A host shares their screen with a helper. The helper can view, chat, and use the remote device only after the host allows it.

**This is a clean-room project. It does not contain AnyDesk code, branding, licence checks, or payment bypasses. No AnyDesk installer files were present in the workspace, and no reverse engineering was done. HelpBuddy is not affiliated with or endorsed by AnyDesk Software GmbH.** AnyDesk is a trademark of its owner.

HelpBuddy is designed around simple, free sessions. It is not a clone of AnyDesk, and no speed comparison against AnyDesk was measured. See [Limits](#limits-and-notes) for the real technical limits.

![HelpBuddy desktop lobby](docs/screenshots/01-lobby-desktop.png)

## Download and install

| Platform | File | Notes |
| --- | --- | --- |
| Windows 10/11 x64 | [HelpBuddy-1.0.0-Windows-x64-Setup.exe](https://github.com/SRhinzler/HelpBuddy/releases/download/v1.0.0/HelpBuddy-1.0.0-Windows-x64-Setup.exe) | Per-user installer. No admin prompt. Unsigned, so Windows SmartScreen may warn you. |
| Windows portable | [HelpBuddy-1.0.0-Windows-x64-portable.zip](https://github.com/SRhinzler/HelpBuddy/releases/download/v1.0.0/HelpBuddy-1.0.0-Windows-x64-portable.zip) | Unzip the whole folder, then run `HelpBuddy.exe`. |
| Android 8.0+ | [HelpBuddy-Android-1.0.0.apk](https://github.com/SRhinzler/HelpBuddy/releases/download/v1.0.0/HelpBuddy-Android-1.0.0.apk) | Signed release APK (v2 signature). Allow install from this source when Android asks. |

These files are attached to the [version 1.0.0 release](https://github.com/SRhinzler/HelpBuddy/releases/tag/v1.0.0). A local build also writes short aliases `dist/HelpBuddy-Windows-Setup.exe` and `dist/HelpBuddy.apk`; they are byte-for-byte copies.

### Windows

1. Run `HelpBuddy-1.0.0-Windows-x64-Setup.exe`.
2. If SmartScreen appears, choose **More info → Run anyway**. The file is not code-signed.
3. HelpBuddy installs for the current user in `%LOCALAPPDATA%\Programs\HelpBuddy` and adds Start Menu and desktop shortcuts.
4. Remove it from **Settings → Apps → Installed apps → HelpBuddy**, or use the shortcut in the HelpBuddy Start Menu folder.

The installer is a 32-bit NSIS launcher that installs the 64-bit HelpBuddy app.

### Android

1. Open `HelpBuddy-Android-1.0.0.apk` on the device.
2. Allow **Install unknown apps** for the app you use to open the file, if Android asks.
3. Install and open **HelpBuddy**. If Play Protect shows a warning for an unknown developer, choose to install anyway only if you trust the file source.

## How to use HelpBuddy

### Host: share your screen

1. Open HelpBuddy and choose **Share this screen**.
2. Give your helper the 9-digit **HelpBuddy ID** and 6-digit **Password**.
3. When **A helper wants to connect** appears, check that you expect this person, then choose **Accept & share screen**.
4. On Android, allow screen sharing in the system dialog. A notification appears while sharing. Use **Stop sharing** there, or end the session in HelpBuddy, to stop.
5. The helper starts in **View only** mode. Turn on **Remote control** only if you want them to use the device.

On Android, keep HelpBuddy open in the foreground during a session. A lock-screen or home-button trip can pause the WebView and stop frames.

### Helper: connect to a device

1. Choose **Control a device**, enter the 9-digit ID and 6-digit password, then choose **Connect to device**.
2. Wait for the host to accept.
3. Use **Chat** at any time during the session.
4. If the host turns on **Remote control**, the screen becomes interactive:
   - **Windows host:** click inside the screen, then type with your keyboard. Use the **Type on the remote PC** box to send text, which is easier from a phone. Mouse buttons, drag, wheel, and most keyboard keys are forwarded.
   - **Android host:** tap to touch. Drag to swipe or scroll. Typing text is not supported on Android hosts.
5. Choose **End session** to leave. The host can also choose **Disconnect helper** or end the whole session.

### Android host permissions

- **Screen sharing:** Android shows a MediaProjection consent dialog each time you accept a helper. This is required by Android.
- **Remote touch (optional):** turn on **Settings → Accessibility → HelpBuddy touch control**, then enable **Remote control** in HelpBuddy. The accessibility service is used only to send tap and swipe gestures that the helper makes while control is on. Turn it off at any time in Accessibility settings.
- A green/teal foreground notification stays visible while the screen is shared.

## Features

- No account, no subscription, no payment screen, and no session time limit built into HelpBuddy.
- Host approval is always required, even when the password is correct.
- Wrong passwords are rejected before the host sees a request.
- Remote control is off by default and must be switched on by the host for each viewer.
- One active viewer per session. Other connection attempts get a clear “already has a helper” message.
- Screen sharing uses JPEG frames sent over a WebRTC data channel in 16 KB chunks. Windows and browser hosts cap the long edge at 1440 px; Android hosts cap it at 1280 px with JPEG quality 58. Frames are sent at roughly 8–13 frames per second when bandwidth allows; frames are dropped instead of queuing if the channel is busy.
- Local preview of the shared screen on the host.
- Two-way text chat inside the session.
- Windows remote control uses mouse and keyboard events. Android remote control uses tap and swipe gestures.
- Responsive layout for desktop and phone-sized screens.
- Browser preview can also act as a host for view-only screen sharing and chat. Remote control is available only in the installed Windows and Android apps.

## Limits and notes

HelpBuddy is free, but “no limits” cannot describe every technical detail. Be aware of these limits:

- **Connection relay:** HelpBuddy uses the public PeerJS broker for signaling and public STUN servers for direct WebRTC connections. There is no TURN relay server configured. Some strict corporate, mobile-carrier, or symmetric-NAT networks can block a direct connection. In that case the connection fails instead of falling back to a relay.
- **Public broker availability:** The free PeerJS cloud service is not under this project's control and may rate-limit or be unavailable. For dependable service, self-host a PeerJS server and add TURN, then point the app's PeerJS config at it.
- **Not built yet:** audio sharing, file transfer, clipboard sync, multiple viewers, multiple monitor selection, unattended access, saved device lists, accounts, iOS, and a settings screen for custom servers.
- **Primary screen only:** Windows and Android capture the main display. Multi-monitor selection is not implemented. Android landscape/portrait rotation during a session is not renegotiated; restart the share after rotating.
- **Performance:** this is frame-based screen viewing, not hardware video encoding. It is suitable for support and reading steps, not for smooth video or gaming. No benchmark against AnyDesk was made.
- **Security model:** password plus host approval, with session data carried over a WebRTC data channel (DTLS-encrypted in transit). The session ID is visible to the signaling broker. There is no separate end-to-end encryption layer beyond the data channel, no session audit log, and no formal security review. Do not share the ID and password publicly.
- **Windows executable is unsigned.** SmartScreen can warn. Windows remote control needs Windows PowerShell 5.1, which is included with supported Windows versions.
- **Android APK is self-signed with a local development key.** The key is generated on first build in `android/keystore/` and ignored by git. Keep that folder safe if you want to install future updates over this APK. Replace it with your own release key before any public store release. The default key password in the local build script is `helpbuddy` and is not suitable as-is for a public release.
- **Android screen sharing needs a foreground app and notification.** If Android stops the projection (from the system status bar, notification, or by killing the app), sharing stops and the host must accept again.
- **Android touch control depends on Accessibility.** Some apps and secure screens block injected gestures. Unlocking the lock screen remotely is not supported.
- **Use only with consent.** Only connect to devices you own or are authorised to help with. HelpBuddy is intended for legitimate remote support.

## Screenshots

The screen content in these screenshots is a synthetic test pattern from the automated browser check, not a real desktop.

| Host waiting | Approval request |
| --- | --- |
| ![Host waiting](docs/screenshots/03-host-waiting.png) | ![Host approval request](docs/screenshots/05-host-request.png) |

| Host sharing | Helper on a phone-sized screen |
| --- | --- |
| ![Host sharing](docs/screenshots/07-host-sharing.png) | ![Viewer connected on mobile](docs/screenshots/06-viewer-connected-mobile.png) |

## How it is built

- **Shared UI:** React 19 + Vite 8. Fonts are bundled locally (no external font requests). The session protocol lives in `src/lib/session.js` and uses PeerJS 1.5.5 for WebRTC data channels and signaling.
- **Windows:** Electron 45 wrapper. `electron/main.cjs` exposes screen sources and a small PowerShell helper. `electron/control.ps1` uses `user32.dll` calls (`SetCursorPos`, `mouse_event`, `keybd_event`) to forward mouse, wheel, key, and Unicode text input. It runs only while the host has remote control switched on.
- **Android:** a small native Java WebView app using AndroidX WebKit's asset loader. `ScreenCaptureService.java` uses `MediaProjection`, `ImageReader`, and JPEG compression to provide frames. `BuddyAccessibilityService.java` dispatches tap and swipe gestures. `MainActivity.java` bridges the WebView to these services. No Capacitor, Cordova, or native Node modules are used.
- **Frame protocol:** JSON control messages and binary frame chunks share one reliable data connection. The host sends `frame-start`, 16 KB binary chunks, then `frame-end`. The viewer reassembles the frame and draws it to a canvas. The same channel carries chat, control, and session messages.

## Build from source

Requirements:

- Node.js 20 or newer (tested with Node 24) and npm.
- **Android builds:** JDK 17, Android SDK Platform 35, Android Build-Tools 35.0.0, and Gradle 8.9.
- **Windows builds:** run on Windows for the one-file portable build, or on Linux for the setup executable (the script uses `electron-builder --win dir`, NSIS `makensis`, and `zip`). `npm install` downloads Electron 45.8.2.

```bash
npm install
npm run dev            # local web preview on http://localhost:3000
npm run build:android  # builds dist/HelpBuddy-Android-1.0.0.apk
npm run build:windows  # builds the setup exe and portable zip
npm run build:all      # builds both
npm run icons          # regenerates build/icon.ico and build/icon.png
```

Android toolchain lookup defaults to the folders used for the prepared build:

```text
.toolchain/jdk
.toolchain/android-sdk
.toolchain/gradle/gradle-8.9/bin/gradle
```

If your tools are elsewhere, set `HELPBUDDY_JAVA_HOME`, `HELPBUDDY_ANDROID_HOME`, and `HELPBUDDY_GRADLE`. The prepared installer outputs are already in `dist/`; the ignored `.toolchain` download cache is only needed to rebuild locally.

On Linux, `npm run build:windows` runs `electron-builder --win dir`, then compiles `build/installer.nsi` with the NSIS compiler that electron-builder caches, and creates the portable zip. On Windows, the script runs the normal electron-builder portable target instead. The Linux path is used because the standard portable target's 7-Zip append step did not work in this sandbox.

Android signing uses `android/keystore.properties` and `android/keystore/helpbuddy-release.jks`; the build script creates both with a local key when they are missing. They are in `.gitignore`.

## Project layout

```text
src/                    React UI, session protocol, key mapping, bridge helpers
electron/               Electron main process, preload bridge, PowerShell control helper
android/                Native Android project (Java, manifest, resources)
build/installer.nsi     NSIS setup script (user-level install)
build/icon*.png|ico     Generated icons
scripts/                Icon, asset copy, Android and Windows build scripts
dist/                   Built APK, Windows setup exe, and portable zip
docs/screenshots/       UI screenshots from the browser check
```

## Verification status

Checked in this workspace:

- `npm run build` completes without errors.
- Android release APK builds and verifies with `apksigner` (APK Signature Scheme v2) and passes `zipalign -c 4`. Its manifest shows package `com.helpbuddy.app`, minSdk 26, targetSdk 35, and the expected internet, foreground-service, media-projection, and notification permissions. The APK contains `assets/www/index.html`, `classes.dex`, and the native manifest.
- Windows setup exe compiles as an NSIS-3 Unicode installer and lists `HelpBuddy.exe`, `resources/app.asar`, and `resources/control.ps1` inside. The portable zip contains the same files. The packaged `app.asar` includes only the built web app, Electron main/preload, and package.json.
- Browser flow in the cloud browser, using a synthetic capture stream as the screen-capture test double:
  - wrong password is rejected and the host sees no approval dialog;
  - the host receives an approval request only for the correct password, and acceptance is required before frames appear;
  - 1280×720 test frames arrive and render at the helper, and the host sees a live local preview;
  - two-way chat works;
  - the helper starts in view-only mode;
  - ending the session, declining a request, and disconnecting a helper each produce the correct state;
  - the browser host control toggle explains that remote control needs the installed apps;
  - at a 390 px viewport the helper layout has no horizontal overflow.

Not checked here:

- **Windows runtime:** the setup exe was not executed on Windows, and the PowerShell mouse/keyboard helper was not run. Electron's real desktop capture and Windows input forwarding still need a test on a Windows 10/11 machine.
- **Android runtime:** the APK was not installed on a phone or emulator. Real MediaProjection frames, foreground-service behaviour, Android 15 edge-to-edge layout, and Accessibility gesture injection still need a test on a real device.
- **Real screen-picker path:** the cloud browser check substituted a synthetic canvas stream for the OS/browser screen picker. The native Windows desktop-capture path uses different code and remains untested.
- **Cross-platform control:** a viewer controlling a Windows host and a viewer controlling an Android host were not exercised end to end.
- **Performance:** no frame-rate, latency, CPU, or memory benchmark was recorded, and no comparison against AnyDesk was measured.

## Licence

MIT. See [LICENSE](LICENSE).
