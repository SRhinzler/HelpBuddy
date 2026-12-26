#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Toolchain paths can be overridden. By default the script uses the local
# .toolchain folder that this workspace used for the prepared builds.
JAVA_HOME="${HELPBUDDY_JAVA_HOME:-$ROOT/.toolchain/jdk}"
ANDROID_HOME="${HELPBUDDY_ANDROID_HOME:-$ROOT/.toolchain/android-sdk}"
GRADLE="${HELPBUDDY_GRADLE:-$ROOT/.toolchain/gradle/gradle-8.9/bin/gradle}"

if [ ! -x "$JAVA_HOME/bin/java" ]; then
  echo "JDK 17 was not found at $JAVA_HOME. Set HELPBUDDY_JAVA_HOME." >&2
  exit 1
fi
if [ ! -d "$ANDROID_HOME/platforms/android-35" ]; then
  echo "Android SDK Platform 35 was not found at $ANDROID_HOME. Set HELPBUDDY_ANDROID_HOME." >&2
  exit 1
fi
if [ ! -x "$GRADLE" ]; then
  if command -v gradle >/dev/null 2>&1; then
    GRADLE="$(command -v gradle)"
  else
    echo "Gradle 8.9 was not found at $GRADLE. Set HELPBUDDY_GRADLE." >&2
    exit 1
  fi
fi

export JAVA_HOME
export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/35.0.0:$PATH"

if [ ! -f "$ROOT/android/app/src/main/assets/www/index.html" ]; then
  echo "Android web assets are missing. Run: npm run build && node scripts/copy-android-assets.mjs" >&2
  exit 1
fi

KEYSTORE_DIR="$ROOT/android/keystore"
KEYSTORE="$KEYSTORE_DIR/helpbuddy-release.jks"
KEYSTORE_PROPERTIES="$ROOT/android/keystore.properties"

if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$KEYSTORE_DIR"
  "$JAVA_HOME/bin/keytool" -genkeypair -noprompt \
    -keystore "$KEYSTORE" \
    -storepass helpbuddy -keypass helpbuddy \
    -alias helpbuddy -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=HelpBuddy, OU=HelpBuddy, O=HelpBuddy, L=Local, ST=Local, C=US"
fi

if [ ! -f "$KEYSTORE_PROPERTIES" ]; then
  cat > "$KEYSTORE_PROPERTIES" <<'EOF'
storeFile=keystore/helpbuddy-release.jks
storePassword=helpbuddy
keyAlias=helpbuddy
keyPassword=helpbuddy
EOF
fi

"$GRADLE" --no-daemon --console=plain -p android :app:assembleRelease

APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$APK" ]; then
  echo "Release APK was not produced." >&2
  exit 1
fi

mkdir -p "$ROOT/dist"
cp "$APK" "$ROOT/dist/HelpBuddy-Android-1.0.0.apk"
cp "$APK" "$ROOT/dist/HelpBuddy.apk"

echo "Android APK: $ROOT/dist/HelpBuddy-Android-1.0.0.apk"
