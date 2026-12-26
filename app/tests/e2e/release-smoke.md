# Release smoke checks

Run these checks against the harness-built artifacts and published here.now app. Record OS/device model, OS version, app version, result, and log or screenshot location for every target.

## Shared checks

1. Confirm the branded Agreement Review icon is visible in the launcher/task switcher and no framework placeholder remains.
2. Cold launch and relaunch the app. Confirm the first screen renders and the legal disclaimer is visible.
3. Use airplane mode or disable networking and relaunch. Confirm no request or sign-in is required for the local shell.
4. Confirm a local document remains available only through the app's local flow; inspect network activity for unintended document uploads.
5. Record installer/package SHA-256 and compare it with the published release entry.

## Platform install matrix

| Platform | Install path | Required observation |
| --- | --- | --- |
| Android APK | Install the APK on a physical device or emulator | Install succeeds, launcher identity is branded, cold launch and offline relaunch succeed. |
| Android AAB | Build the release AAB, use bundletool to produce/install the device APK set | AAB-derived installation and cold/offline relaunch succeed. Record bundletool and device API versions. |
| iOS | Install the signed build on simulator/device | Install and launch succeed; record signing profile/team and OS version without exposing secrets. |
| macOS | Install the generated package on a clean macOS account | Gatekeeper/install path and launch succeed; test offline relaunch. |
| Windows | Install the generated installer on a clean Windows account | Installer and launch succeed; test offline relaunch. |

## Standalone here.now cache check

1. Open the published web URL online and wait until `navigator.serviceWorker.controller` is non-null after a reload.
2. Load the app once more online so the document and same-origin assets have entered the app-shell cache.
3. Use browser offline mode and reload. Confirm the shell starts and bundled resources render without network access.
4. Restore the network and reload. Confirm a newer release can replace the prior shell cache.
5. Record the URL, browser/version, cache/controller observations, and result in `RELEASE.md`.
