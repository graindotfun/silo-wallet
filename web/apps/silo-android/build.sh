#!/bin/sh
# Builds the Silo Android APK from the checked-out commit with the pinned toolchain (mobile/toolchain/install.sh).
# Usage: [SILO_PROFILE=prod|test] apps/silo-android/build.sh [debug|release|bundle]
#   SILO_PROFILE=test  devnet + stagenet configuration, API on the local test server (docs/silo-android/MOBILE_BUILDS.md),
#                      app id trading.silo.wallet.test, label "Silo TEST". Default prod.
#   debug    debuggable APK for the owner's own test device only. SILO_TEST_INSTANCE=name (test profile) makes a second,
#            separate install with its own app id and storage, for clean-restore checks.
#   release  UNSIGNED, non-debuggable APK (the file two machines compare byte for byte, see compare-apk.mjs), plus a
#            copy signed with a THROWAWAY TEST KEY made on this machine, only so the build can be installed on an
#            emulator. That key is not a release key and must never sign anything given to users: the real signing
#            key is the owner's and is not handled by this script.
#   bundle   UNSIGNED, non-debuggable Android App Bundle (.aab) for a Play upload. Play needs it signed with the owner's
#            upload key (or Play App Signing); this script never signs it. Its bundled web files are checked like an APK's.
set -eu
KIND="${1:-debug}"
PROFILE="${SILO_PROFILE:-prod}"
case "$PROFILE" in prod|test) ;; *) echo "SILO_PROFILE must be prod or test" >&2; exit 2;; esac
HERE=$(cd "$(dirname "$0")" && pwd)
ENV="${SILO_TOOLCHAIN:-$HOME/.silo-toolchain}/env.sh"
[ -f "$ENV" ] || { echo "Toolchain missing. Run: SILO_ACCEPT_ANDROID_SDK_LICENSE=yes sh mobile/toolchain/install.sh" >&2; exit 2; }
. "$ENV"
[ -z "$(git -C "$HERE" status --porcelain)" ] || { echo "Uncommitted changes: commit first, so the manifest commit describes this build." >&2; exit 3; }
node "$HERE/web/build.mjs" --profile "$PROFILE"
cd "$HERE/android"
case "$KIND" in
 debug)
  ./gradlew --no-daemon -q -PsiloProfile="$PROFILE" ${SILO_TEST_INSTANCE:+-PsiloTestInstance="$SILO_TEST_INSTANCE"} :app:assembleDebug
  APK="$HERE/android/app/build/outputs/apk/debug/app-debug.apk";;
 release)
  ./gradlew --no-daemon -q -PsiloProfile="$PROFILE" :app:clean :app:assembleRelease
  APK="$HERE/android/app/build/outputs/apk/release/app-release-unsigned.apk"
  KEYDIR="${SILO_TOOLCHAIN:-$HOME/.silo-toolchain}/throwaway-test-key"
  KS="$KEYDIR/throwaway-test.jks"
  # Not a secret: this password protects a key that is worthless by design.
  PASS=throwaway-test-only
  if [ ! -f "$KS" ]; then
   mkdir -p "$KEYDIR"
   keytool -genkeypair -keystore "$KS" -storepass "$PASS" -keypass "$PASS" -alias throwaway -keyalg RSA -keysize 2048 \
    -validity 365 -dname "CN=Silo THROWAWAY TEST KEY - not a release key" >/dev/null 2>&1
  fi
  SIGNED="$HERE/android/app/build/outputs/apk/release/app-release-throwaway-signed.apk"
  "$ANDROID_HOME/build-tools/35.0.0/apksigner" sign --ks "$KS" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
   --ks-key-alias throwaway --out "$SIGNED" "$APK"
  echo "Throwaway-signed copy (emulator only): $SIGNED";;
 bundle)
  ./gradlew --no-daemon -q -PsiloProfile="$PROFILE" :app:clean :app:bundleRelease
  APK="$HERE/android/app/build/outputs/bundle/release/app-release.aab";;
 *) echo "Usage: build.sh [debug|release|bundle]" >&2; exit 2;;
esac
[ -z "$(git -C "$HERE" status --porcelain)" ] || { echo "Source changed during the build: refused." >&2; exit 4; }
echo "APK: $APK"
shasum -a 256 "$APK"
node "$HERE/verify-apk.mjs" "$APK"
