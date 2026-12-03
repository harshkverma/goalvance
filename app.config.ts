import type { ExpoConfig } from "expo/config";

const IS_PROD = process.env.APP_VARIANT === "production";
const env = (k: string, fallback = "") => process.env[k] ?? fallback;

// Google's public test app ids — replace via env for production builds.
const ADMOB_ANDROID_APP_ID = env("ADMOB_ANDROID_APP_ID", "ca-app-pub-3940256099942544~3347511713");
const ADMOB_IOS_APP_ID = env("ADMOB_IOS_APP_ID", "ca-app-pub-3940256099942544~1458002511");

const config: ExpoConfig = {
  name: IS_PROD ? "Goalvance" : "Goalvance (Dev)",
  slug: "goalvance",
  scheme: "goalvance",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",          // enables light/dark/system
  ios: {
    bundleIdentifier: IS_PROD ? "com.goalvance.app" : "com.goalvance.app.dev",
    supportsTablet: true,
    usesAppleSignIn: true,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      // Lets the share studio detect and open Instagram/Facebook Stories and WhatsApp directly.
      LSApplicationQueriesSchemes: ["instagram", "instagram-stories", "facebook-stories", "fb", "whatsapp"],
      NSUserTrackingUsageDescription:
        "This lets us show you more relevant ads when you choose to watch one for free AI credits.",
    },
  },
  android: {
    package: IS_PROD ? "com.goalvance.app" : "com.goalvance.app.dev",
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      monochromeImage: "./assets/adaptive-icon-monochrome.png", // Android 13+ themed icons
      backgroundColor: "#050211",                                 // matches the Goalvance logo background
    },
    permissions: ["POST_NOTIFICATIONS", "SCHEDULE_EXACT_ALARM"],
  },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-localization",
    "expo-apple-authentication",
    "expo-web-browser",
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",   // full Goalvance logo (mark + wordmark)
        imageWidth: 220,
        backgroundColor: "#050211",
        dark: { backgroundColor: "#050211" },
      },
    ],
    ["expo-notifications", { color: "#5B5BF7" }],
    ["expo-speech-recognition", {
      microphonePermission: "Goalvance uses the microphone so you can talk to your AI coach.",
      speechRecognitionPermission: "Goalvance turns your voice into text so your AI coach can understand you.",
    }],
    ["expo-media-library", { savePhotosPermission: "Goalvance saves your achievement cards to your photos.", isAccessMediaLocationEnabled: false }],
    ["expo-image-picker", { photosPermission: "Goalvance uses your photos so you can choose a profile picture.", cameraPermission: false, microphonePermission: false }],
    [
      "@react-native-google-signin/google-signin",
      { iosUrlScheme: env("GOOGLE_IOS_URL_SCHEME", "com.googleusercontent.apps.REPLACE_ME") },
    ],
    [
      "react-native-google-mobile-ads",
      {
        androidAppId: ADMOB_ANDROID_APP_ID,
        iosAppId: ADMOB_IOS_APP_ID,
        userTrackingUsageDescription:
          "This lets us show you more relevant ads when you choose to watch one for free AI credits.",
      },
    ],
    ["expo-build-properties", { ios: { deploymentTarget: "16.4" } }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: { projectId: env("EAS_PROJECT_ID") },
  },
  runtimeVersion: { policy: "appVersion" },
  updates: { url: env("EAS_UPDATE_URL") || undefined },
};

export default config;
