# Release qualification

## Identity and web shell

- Product name: **Agreement Review**
- Bundle identifier: `org.local.agreementreview`
- Canonical artwork: [`branding/agreement-review.svg`](branding/agreement-review.svg)
- Tauri icons: `src-tauri/icons/` at the repository root, generated from the canonical SVG for Android, iOS, macOS, and Windows.
- Standalone web manifest: `public/manifest.webmanifest`.
- Web cache: `public/sw.js`. It caches same-origin app responses only, uses network-first navigation with a cached shell fallback, and clears prior app-shell cache versions on activation. It does not enumerate or persist user document files.

The Vite build uses relative asset URLs so the same frontend bundle can be served under a repository release page path or the harness's here.now origin. Service worker registration is in the browser entry point and is skipped for Tauri's `tauri:` protocol.

## Local qualification record

Run date: 2026-12-26 UTC environment. This record distinguishes checks that ran here from device and harness checks that cannot run in this Linux lane.

| Target/check | Result | Evidence / limitation |
| --- | --- | --- |
| Frontend production build | Passed | `npm ci` and `npm run build` in `app/` completed successfully; Vite emitted `dist/index.html`, the hashed JS/CSS, manifest, icon PNGs, and service worker. |
| Tauri Linux compile | Passed | `CARGO_HOME=/tmp/agreement-review-cargo cargo check --manifest-path src-tauri/Cargo.toml` and `CARGO_HOME=/tmp/agreement-review-cargo npm --prefix app exec tauri build -- --no-bundle` completed successfully. The release executable is `src-tauri/target/release/agreement-review`; this is a Linux binary build, not a packaged installer. |
| Android APK install and launch | Blocked here | Android initialization stopped because Java is unavailable; `ANDROID_HOME` and `ANDROID_SDK_ROOT` are also unset. Run on a configured Android runner/device and record device/API, install, cold launch, and relaunch. |
| Android AAB-derived install | Blocked here | Build/sign the AAB, derive a device install with `bundletool`, then record install and launch on a configured Android device. Signing keystore and SDK evidence are not present in this lane. |
| iOS install and launch | Blocked here | Requires macOS, Xcode, a signing team/profile, and an iOS simulator or device. None are available in this Linux lane. |
| macOS installer install and launch | Blocked here | Requires a macOS runner. Developer ID signing/notarization evidence is not present in this lane. |
| Windows installer install and launch | Blocked here | Requires a Windows runner. Authenticode signing evidence is not present in this lane. |
| Standalone here.now offline relaunch | Pending harness | The harness URL is not available in this lane. After publishing, open online once, wait for the service worker to become active, reload once, switch offline, and reload. Record the here.now URL and browser/version. |
| Published artifact hashes and links | Pending harness | Fill the release table below after the harness publishes artifacts. Never mark links available before checking them. |

Local output hashes (these are build evidence, not published installer hashes):

- Linux release executable: `67dc970d6860a5363e7a4972e1f3cb11afd1a1d4811e6c12b0eed2c248d51c8c`
- Desktop PNG icon: `1d09a879f429a9efd0b30669b4be4d7378e0e4abfc9f5568cc13679382b33e1a`
- macOS ICNS icon: `725b8111aea30b6d29e58d5f8b154a0414dbc80a987f250e324ffa988614a776`
- Windows ICO icon: `e6c8e82d598f477c2f68bd6f1438e04a54d9b2cb87165bb48c075499d3bdf34e`
- Emitted production service worker: `8762df4976983ce09a0c92dc25bab29e7ad30d779530df3ecf9dd6b307df83d2`

## Published artifacts

Fill this table after harness publication. Record SHA-256 from the exact published bytes and verify each URL downloads the corresponding artifact.

| Platform/artifact | SHA-256 | Public download URL | Install/launch evidence |
| --- | --- | --- | --- |
| Android APK | Pending | Pending | Pending |
| Android AAB | Pending | Pending | Pending |
| iOS package | Pending | Pending | Pending |
| macOS installer | Pending | Pending | Pending |
| Windows installer | Pending | Pending | Pending |
| here.now web app | Pending | Pending | Online and offline relaunch pending |

## Signing and release evidence still required

No signing credentials are stored in this repository. Supply signing through the harness's protected CI configuration. Before claiming a release is qualified, attach successful build logs, install-and-launch observations for each target, SHA-256 values for the published bytes, and verified public download links. For Android, include both a direct APK install and an AAB-derived device install.
