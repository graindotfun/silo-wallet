#!/bin/sh
# Reproducible Android toolchain install into ~/.silo-toolchain (user level, no sudo, nothing system-wide).
# Usage: SILO_ACCEPT_ANDROID_SDK_LICENSE=yes sh mobile/toolchain/install.sh
# Result: ~/.silo-toolchain/{jdk,gradle,android-sdk} and ~/.silo-toolchain/env.sh to source before building.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
LOCK="$HERE/toolchain.lock.json"
ROOT="${SILO_TOOLCHAIN:-$HOME/.silo-toolchain}"
DL="$ROOT/downloads"
mkdir -p "$DL" "$ROOT/jdk" "$ROOT/android-sdk/cmdline-tools"
field() { python3 -I -c "import json,sys;d=json.load(open('$LOCK'));print(d$1)"; }
fetch() { # name algo
 url=$(field "['archives']['$1']['url']"); sum=$(field "['archives']['$1']['$2']"); file="$DL/$1.archive"
 [ -f "$file" ] || curl -fL --retry 3 -o "$file" "$url"
 case "$2" in sha256) got=$(shasum -a 256 "$file" | cut -d' ' -f1);; sha1) got=$(shasum -a 1 "$file" | cut -d' ' -f1);; esac
 [ "$got" = "$sum" ] || { echo "Checksum mismatch for $1: expected $sum got $got" >&2; exit 1; }
 echo "verified $1 ($2 $got)"
}
fetch jdk sha256; fetch gradle sha256; fetch cmdlineTools sha1
[ -x "$ROOT/jdk/Contents/Home/bin/java" ] || tar -xzf "$DL/jdk.archive" -C "$ROOT/jdk" --strip-components=1
[ -d "$ROOT/gradle/gradle-8.10.2" ] || { mkdir -p "$ROOT/gradle"; unzip -q -o "$DL/gradle.archive" -d "$ROOT/gradle"; }
if [ ! -x "$ROOT/android-sdk/cmdline-tools/latest/bin/sdkmanager" ]; then
 unzip -q -o "$DL/cmdlineTools.archive" -d "$ROOT/android-sdk/cmdline-tools"
 [ -d "$ROOT/android-sdk/cmdline-tools/cmdline-tools" ] && mv "$ROOT/android-sdk/cmdline-tools/cmdline-tools" "$ROOT/android-sdk/cmdline-tools/latest"
fi
cat > "$ROOT/env.sh" <<ENV
export JAVA_HOME="$ROOT/jdk/Contents/Home"
export ANDROID_HOME="$ROOT/android-sdk"
export ANDROID_SDK_ROOT="$ROOT/android-sdk"
export GRADLE_HOME="$ROOT/gradle/gradle-8.10.2"
export PATH="\$JAVA_HOME/bin:\$GRADLE_HOME/bin:\$ANDROID_HOME/cmdline-tools/latest/bin:\$ANDROID_HOME/platform-tools:\$ANDROID_HOME/emulator:\$PATH"
ENV
. "$ROOT/env.sh"
if [ "${SILO_ACCEPT_ANDROID_SDK_LICENSE:-}" != "yes" ]; then
 echo "The Android SDK License Agreement has not been accepted. Read it with: sdkmanager --licenses" >&2
 echo "Then rerun with SILO_ACCEPT_ANDROID_SDK_LICENSE=yes" >&2
 exit 2
fi
yes | sdkmanager --licenses >/dev/null 2>&1 || true
PACKAGES=$(python3 -I -c "import json;print(' '.join('\"%s\"'%p for p in json.load(open('$LOCK'))['sdkPackages']))")
eval sdkmanager --install $PACKAGES
sdkmanager --list_installed | sed -n '1,40p'
echo "Toolchain ready. Source: . $ROOT/env.sh"
