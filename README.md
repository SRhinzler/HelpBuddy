# HelpBuddy

HelpBuddy is an independent, free remote-assistance app for Windows and Android. Each device gets one stable HelpBuddy ID. A helper connects with that ID only. The remote device then chooses **Screen only** or **Complete control**. No account, payment, or session time limit is built in.

**This is a clean-room project. It does not contain AnyDesk code, branding, licence checks, or payment bypasses. No AnyDesk installer files were present in the workspace, and no reverse engineering was done. HelpBuddy is not affiliated with or endorsed by AnyDesk Software GmbH.** AnyDesk is a trademark of its owner.

HelpBuddy is designed around simple, free sessions. It is not a clone of AnyDesk, and no speed comparison against AnyDesk was measured. See [Limits](#limits-and-notes) for the real technical limits.

![HelpBuddy desktop lobby](docs/screenshots/01-lobby-desktop.png)

## Download and install (version 2)

| Platform | File | Notes |
| --- | --- | --- |
| Windows 10/11 x64 | [HelpBuddy-2.0.0-Windows-x64-Setup.exe](https://github.com/SRhinzler/HelpBuddy/releases/download/v2.0.0/HelpBuddy-2.0.0-Windows-x64-Setup.exe) | Per-user installer. No admin prompt. Unsigned, so Windows SmartScreen may warn you. |
| Windows portable | [HelpBuddy-2.0.0-Windows-x64-portable.zip](https://github.com/SRhinzler/HelpBuddy/releases/download/v2.0.0/HelpBuddy-2.0.0-Windows-x64-portable.zip) | Unzip the whole folder, then run `HelpBuddy.exe`. |
| Android 8.0+ | [HelpBuddy-Android-2.0.0.apk](https://github.com/SRhinzler/HelpBuddy/releases/download/v2.0.0/HelpBuddy-Android-2.0.0.apk) | Signed release APK (v2 signature). Allow install from this source when Android asks. |

These files are attached to the [version 2.0.0 release](https://github.com/SRhinzler/HelpBuddy/releases/tag/v2.0.0). The [version 1.0.0 release](https://github.com/SRhinzler/HelpBuddy/releases/tag/v1.0.0) is still available. Version 1 sessions use a different ID format, so version 1 and version 2 cannot connect to each other. Install version 2 on both devices. Version 2 uses the same Android signing key as version 1, so it can update the Android app in place.

A local build also writes short aliases `dist/HelpBuddy-Windows-Setup.exe` and `dist/HelpBuddy.apk`; they are byte-for-byte copies.

### Windows

1. Run `HelpBuddy-2.0.0-Windows-x64-Setup.exe`.
2. If SmartScreen appears, choose **More info → Run anyway**. The file is not code-signed.
3. HelpBuddy installs for the current user in `%LOCALAPPDATA%\Programs\HelpBuddy` and adds Start Menu and desktop shortcuts.
4. Remove it from **Settings → Apps → Installed apps → HelpBuddy**, or use the shortcut in the HelpBuddy Start Menu folder.

The installer is a 32-bit NSIS launcher that installs the 64-bit HelpBuddy app.

### Android

1. Open `HelpBuddy-Android-2.0.0.apk` on the device.
2. Allow **Install unknown apps** for the app you use to open the file, if Android asks.
3. Install and open **HelpBuddy**. If Play Protect shows a warning for an unknown developer, choose to install anyway only if you trust the file source.

## What is new in version 2

- **Full screen mode** for host and helper on Windows and Android. Use the full-screen button in the session header. The floating **Exit full screen** button, the Android back gesture, or Esc on Windows leaves it.
- **One stable ID per device.** HelpBuddy makes a private 9-digit ID the first time it runs and keeps it. The ID stays the same after restarts.
- **No session password.** A helper connects with the ID only. The remote device then chooses **Screen only** or **Complete control**, or declines.
- **Recently connected devices.** Every device you connect to is saved on the helper device. Choose it to connect again.
- **Unattended access password (optional).** A device owner can set a 6-digit password. A helper who enters it connects without approval and gets complete control.
- **Dark mode.** Use the moon or sun button in the lobby or session header. Without a manual choice, HelpBuddy follows the system theme.
- Access requests show the helper device name, and the host sees the permission choice before screen sharing starts.

## How to use HelpBuddy

### Host: share your screen

1. Open HelpBuddy. Your **Unique HelpBuddy ID** is shown in the lobby and in **Share this screen**.
2. Choose **Share this screen** to go online. Give your 9-digit ID to your helper.
3. When **<device> wants to connect** appears, check that you expect this person. Choose **Screen only** or **Complete control**, or **Decline**.
4. On Android, allow screen sharing in the system dialog. A notification appears while sharing. Use **Stop sharing** there, or end the session in HelpBuddy, to stop.
5. During the session you can switch between **Screen only** and **Complete control** at any time with the **Remote control** switch.
6. Use the full-screen button in the header for a larger view. Use the **End session** button to leave.

On Android, keep HelpBuddy open in the foreground during a session. A lock-screen or home-button trip can pause the app and stop frames.

### Helper: connect to a device

1. Choose **Control a device**, enter the other device's 9-digit ID, then choose **Connect to device**.
2. If that device has an unattended password, enter the 6-digit password when asked. Otherwise wait for the owner to approve your request.
3. The owner chooses what you can do:
   - **Screen only:** you can view the screen and use chat.
   - **Complete control:** you can also use the device.
4. If the owner later allows control, the screen becomes interactive:
   - **Windows host:** click inside the screen, then type with your keyboard. Use the **Type on the remote PC** box to send text, which is easier from a phone. Mouse buttons, drag, wheel, and most keyboard keys are forwarded.
   - **Android host:** tap to touch. Drag to swipe or scroll. Typing text is not supported on Android hosts.
5. Use the full-screen button for a larger view. Choose **End session** to leave.
6. The device now appears under **Recently connected** in the lobby. Choose it to connect again, or remove it with the × button.

### Unattended access

The owner sets this on the lobby screen under **This device → Unattended access**:

1. Choose **Set unattended password**, enter 6 digits, and save.
2. Choose **Share this screen** and keep HelpBuddy open. While this screen is open, a helper who enters the ID and the unattended password connects without approval and gets complete control. The owner can still disconnect the helper or switch control off.
3. **Change password** replaces the password at once. **Turn off** removes it, and every connection then needs approval again.

Unattended access is not a background service. It works only while HelpBuddy is open on the remote device and **Share this screen** is active. On Android, the system still asks for screen-sharing consent when a helper connects, and Android can stop the app in the background.

### Android host permissions

- **Screen sharing:** Android shows a MediaProjection consent dialog each time a helper connects. This is required by Android.
- **Remote touch (optional):** turn on **Settings → Accessibility → Downloaded apps → HelpBuddy touch control**, then allow **Complete control** in HelpBuddy. The accessibility service is used only to send tap and swipe gestures that the helper makes while control is on. Turn it off at any time in Accessibility settings.
- **Android 13 and newer (sideloaded APK):** Android blocks Accessibility for apps installed from a browser or file manager until you allow it. First tap **HelpBuddy touch control** once and close the blocked dialog. Then open **Settings → Apps → See all apps → HelpBuddy → three-dot menu → Allow restricted settings**. Confirm with your PIN or fingerprint. Then turn on **HelpBuddy touch control** again.
- A green/teal foreground notification stays visible while the screen is shared.

## Features

- No account, no subscription, no payment screen, and no session time limit built into HelpBuddy.
- Stable per-device ID, created once at first launch and stored locally (Windows: `%APPDATA%\helpbuddy\device.json`; Android: app private storage; browser preview: local storage).
- Host approval with a per-connection permission choice: screen only or complete control.
- Optional unattended password for each device. The password is checked on the host device and sent only over the encrypted data channel. Five wrong attempts close the connection.
- Remote control is off unless the host grants complete control or the helper used the unattended password. The host can switch it off at any time.
- One active viewer per device. Other connection attempts get a clear “already has an active helper” message.
- Recently connected devices list on the helper device (last 8 devices, stored locally).
- Full screen mode for viewer and host. On Windows and Android this uses the native window full-screen or immersive mode.
- Dark mode with a manual toggle and automatic system-theme follow.
- Screen sharing uses JPEG frames sent over a WebRTC data channel in 16 KB chunks. Windows and browser hosts cap the long edge at 1600 px; Android hosts cap it at 1280 px with JPEG quality 58. Frames are sent at roughly 8–13 frames per second when bandwidth allows; frames are dropped instead of queuing if the channel is busy.
- Local preview of the shared screen on the host, plus two-way text chat.
- Windows remote control uses mouse and keyboard events. Android remote control uses tap and swipe gestures.
- Responsive layout for desktop and phone-sized screens.
- Browser preview can also act as a host for view-only screen sharing and chat, and supports full-screen and dark mode. Native window full-screen and remote control need the installed Windows and Android apps.

## Limits and notes

HelpBuddy is free, but “no limits” cannot describe every technical detail. Be aware of these limits:

- **Connection relay:** HelpBuddy uses the public PeerJS broker for signaling and public STUN servers for direct WebRTC connections. There is no TURN relay server configured. Some strict corporate, mobile-carrier, or symmetric-NAT networks can block a direct connection. In that case the connection fails instead of falling back to a relay.
- **Public broker availability:** The free PeerJS cloud service is not under this project's control and may rate-limit or be unavailable. For dependable service, self-host a PeerJS server and add TURN, then point the app's PeerJS config at it.
- **Unattended access is not a Windows service or Android background service.** It works only while HelpBuddy is open and **Share this screen** is active. There is no auto-start at boot, no wake-on-LAN, and no unattended access when the app is closed.
- **IDs are not tied to accounts.** There is no central ID directory or account recovery. If a device's local ID file is lost or the app data is cleared, the device gets a new ID. If an ID is already in use on the network, HelpBuddy makes a new one and shows it.
- **Unattended password is stored locally on the device** (Windows: `device.json` next to the ID; Android: app private storage; browser: local storage) and is not hashed. Use it only on a device you control, and use a device lock screen.
- **Recently connected devices and device names** are stored locally in plain text. The helper sees the remote device name. No contact list is shared with other people.
- **Not built yet:** audio sharing, file transfer, clipboard sync, multiple viewers, multiple monitor selection, auto-start unattended service, accounts, iOS, and a settings screen for custom servers.
- **Primary screen only:** Windows and Android capture the main display. Multi-monitor selection is not implemented. Android landscape/portrait rotation during a session is not renegotiated; restart the share after rotating.
- **Performance:** this is frame-based screen viewing, not hardware video encoding. It is suitable for support and reading steps, not for smooth video or gaming. No benchmark against AnyDesk was made.
- **Security model:** the ID plus host approval, or the unattended password, over a WebRTC data channel (DTLS-encrypted in transit). The ID is visible to the signaling broker. There is no separate end-to-end encryption layer beyond the data channel, no session audit log, and no formal security review. Do not share the unattended password publicly.
- **Windows executable is unsigned.** SmartScreen can warn. Windows remote control needs Windows PowerShell 5.1, which is included with supported Windows versions.
- **Android APK is self-signed with a local development key.** The key is generated on first build in `android/keystore/` and ignored by git. Keep that folder safe if you want to install future updates over this APK. Replace it with your own release key before any public store release. The default key password in the local build script is `helpbuddy` and is not suitable as-is for a public release.
- **Android screen sharing needs a foreground app and notification.** If Android stops the projection (from the system status bar, notification, or by killing the app), sharing stops and the host must accept again.
- **Android touch control depends on Accessibility.** Sideloaded apps need **Allow restricted settings** first on Android 13+. Some apps and secure screens block injected gestures. Unlocking the lock screen or typing remotely is not supported on Android.
- **Use only with consent.** Only connect to devices you own or are authorised to help with. HelpBuddy is intended for legitimate remote support.

## Screenshots

The screen content in any capture screenshot is a synthetic test pattern from the automated browser check, not a real desktop. The lobby screenshots show the version 2 layout with sample entries in **Recently connected**.

| Host waiting | Approval request |
| --- | --- |
| ![Host waiting](docs/screenshots/03-host-waiting.png) | ![Host approval request](docs/screenshots/05-host-request.png) |

| Host sharing | Helper on a phone-sized screen |
| --- | --- |
| ![Host sharing](docs/screenshots/07-host-sharing.png) | ![Viewer connected on mobile](docs/screenshots/06-viewer-connected-mobile.png) |

| Lobby in dark mode |
| --- |
| ![Lobby in dark mode](docs/screenshots/09-lobby-dark.png) |

## How it is built

- **Shared UI:** React 19 + Vite 8. Fonts are bundled locally (no external font requests). The session protocol lives in `src/lib/session.js` and uses PeerJS 1.5.5 for WebRTC data channels and signaling. Device identity, recent devices, unattended password storage, and theme choice live in `src/lib/device.js` and `src/lib/codes.js`.
- **Windows:** Electron 45 wrapper. `electron/main.cjs` exposes screen sources, device ID storage, native full-screen, and a small PowerShell helper. `electron/control.ps1` uses `user32.dll` calls (`SetCursorPos`, `mouse_event`, `keybd_event`) to forward mouse, wheel, key, and Unicode text input. It runs only while the host has remote control switched on.
- **Android:** a small native Java WebView app using AndroidX WebKit's asset loader. `ScreenCaptureService.java` uses `MediaProjection`, `ImageReader`, and JPEG compression to provide frames. `BuddyAccessibilityService.java` dispatches tap and swipe gestures. `MainActivity.java` bridges the WebView to these services, stores the device ID in private preferences, and hides or shows the system bars for full-screen mode. No Capacitor, Cordova, or native Node modules are used.
- **Session protocol (version 2):** the host listens on a peer ID derived from its 9-digit device ID. The viewer connects and sends an `access-request` message over the encrypted data channel. With no unattended password the host sees the request and replies with `accepted` plus the chosen permission. With an unattended password the host checks the password itself: `password-required` asks the viewer, and the correct password gets `accepted` with complete control. JSON control messages and binary frame chunks share one reliable data connection. The host sends `frame-start`, 16 KB binary chunks, then `frame-end`. The viewer reassembles the frame and draws it to a canvas.

## Build from source

Requirements:

- Node.js 20 or newer (tested with Node 24) and npm.
- **Android builds:** JDK 17, Android SDK Platform 35, Android Build-Tools 35.0.0, and Gradle 8.9.
- **Windows builds:** run on Windows for the one-file portable build, or on Linux for the setup executable (the script uses `electron-builder --win dir`, NSIS `makensis`, and `zip`). `npm install` downloads Electron 45.8.2.

```bash
npm install
npm run dev            # local web preview on http://localhost:3000
npm run build:android  # builds dist/HelpBuddy-Android-2.0.0.apk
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

Android signing uses `android/keystore.properties` and `android/keystore/helpbuddy-release.jks`; the build script creates both with a local key when they are missing. They are in `.gitignore`. Version 2 uses the same keystore folder as version 1 so existing Android installs can update in place.

## Project layout

```text
src/                    React UI, session protocol, device storage, key mapping, bridge helpers
electron/               Electron main process, preload bridge, PowerShell control helper
android/                Native Android project (Java, manifest, resources)
build/installer.nsi     NSIS setup script (user-level install)
build/icon*.png|ico     Generated icons
scripts/                Icon, asset copy, Android and Windows build scripts
dist/                   Built APK, Windows setup exe, and portable zip
docs/screenshots/       UI screenshots from the browser check
```

## Verification status

Checked in this workspace for version 2:

- `npm run build` completes without errors.
- Android release APK 2.0.0 builds and verifies with `apksigner` (APK Signature Scheme v2) and passes `zipalign -c 4`. Its manifest shows package `com.helpbuddy.app`, versionCode 2, minSdk 26, targetSdk 35, and the expected internet, foreground-service, media-projection, and notification permissions.
- Windows setup exe 2.0.0 compiles as an NSIS-3 Unicode installer and lists `HelpBuddy.exe`, `resources/app.asar`, `resources/control.ps1`, and `resources/icon.ico` inside. The portable zip contains the same files.
- Browser flow in the cloud browser, using a synthetic capture stream as the screen-capture test double:
  - a stable 9-digit device ID is created once and kept after a reload;
  - the helper connects with the ID only and waits for host approval;
  - the host can choose **Screen only** or **Complete control**, and the helper view reflects the choice;
  - an unattended password set by the host asks the helper for the password, rejects a wrong password, and auto-accepts the correct one with complete control;
  - 1280×720 test frames arrive and render at the helper, and the host sees a live local preview;
  - two-way chat works;
  - declining a request, ending the session, and disconnecting a helper each produce the correct state;
  - the connected device is added to **Recently connected** and connects again from that list;
  - dark mode toggle changes the theme and persists after reload;
  - full screen mode opens and exits in the browser layout;
  - at a 390 px viewport the lobby and helper layouts have no horizontal overflow.

Not checked here:

- **Windows runtime:** the setup exe was not executed on Windows. The PowerShell mouse/keyboard helper, native Electron full-screen, and device ID file were not run on a Windows 10/11 machine.
- **Android runtime:** the APK was not installed on a phone or emulator. Real MediaProjection frames, foreground-service behaviour, Android 15 edge-to-edge layout, immersive full-screen, SharedPreferences device ID storage, and Accessibility gesture injection still need a test on a real device.
- **Real screen-picker path:** the cloud browser check substituted a synthetic canvas stream for the OS/browser screen picker. The native Windows desktop-capture path uses different code and remains untested.
- **Cross-platform control:** a viewer controlling a Windows host and a viewer controlling an Android host were not exercised end to end.
- **Performance:** no frame-rate, latency, CPU, or memory benchmark was recorded, and no comparison against AnyDesk was measured.

## Licence

MIT. See [LICENSE](LICENSE).
