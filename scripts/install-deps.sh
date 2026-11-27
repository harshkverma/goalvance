#!/usr/bin/env bash
# Installs Expo SDK + native modules at versions matched to the SDK.
# `npx expo install` resolves the compatible version of each native package,
# which is why they are not hard-pinned in package.json.
set -euo pipefail
cd "$(dirname "$0")/.."

npm install
npm install expo@^58.0.0

npx expo install \
  expo-router expo-constants expo-linking expo-status-bar expo-system-ui expo-splash-screen \
  expo-font @expo-google-fonts/inter @expo/vector-icons expo-image expo-linear-gradient expo-blur \
  expo-haptics expo-localization expo-notifications expo-sharing expo-web-browser expo-auth-session \
  expo-crypto expo-apple-authentication expo-dev-client expo-build-properties \
  expo-image-picker expo-image-manipulator expo-file-system expo-store-review expo-application \
  expo-media-library @react-native-community/datetimepicker react-native-share react-native-qrcode-svg \
  expo-speech expo-speech-recognition \
  @react-navigation/native @react-navigation/bottom-tabs react react-native react-native-screens react-native-safe-area-context react-native-gesture-handler \
  react-native-reanimated react-native-worklets react-native-svg react-native-view-shot \
  @react-native-async-storage/async-storage react-native-url-polyfill \
  @react-native-google-signin/google-signin react-native-google-mobile-ads react-native-purchases

npx expo install --fix
echo "Dependencies installed. Copy .env.example to .env and fill it in."
