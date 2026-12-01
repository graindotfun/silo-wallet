# Silo for Android

The Android app is a small Kotlin shell around the same wallet screens that run at https://silo.trading/app. The wallet files are bundled inside the app. Status: beta, not externally audited, not yet released.

## Build it

Run from the `web/` folder of this repository, on macOS (the pinned toolchain downloads are macOS only for now). Install Node 22.

```sh
npm ci
SILO_ACCEPT_ANDROID_SDK_LICENSE=yes sh mobile/toolchain/install.sh
sh apps/silo-android/build.sh release
```

The result is an unsigned APK. `build.sh release` also makes a copy signed with a throwaway test key, for an emulator only. `verify-apk.mjs` checks that the wallet files inside an APK equal this checkout, and `compare-apk.mjs` compares two APK files.

## What differs from the web wallet

`web/config.json` is the public configuration the live web page serves, with two features left out of the app: conversion through an outside exchange, and the test-network swap panel.

## What is not proven

- Byte-for-byte equality between this build and a published store file has not been checked by anyone outside the team.
- The compiled commit id is part of the bundle, so build from the commit named by the release.
- The server code and the swap maker host are not covered by this folder.
