
import type { ExpoConfig } from "expo/config";

const IS_PROD = process.env.APP_VARIANT === "production";
// Trim values: a stray space or line break pasted into an env var would otherwise fail validation.
const env = (k: string, fallback = "") => (process.env[k] ?? "").trim() || fallback;

/** Masks a value for error messages: shows the start/end and length, never the full value. */
const describe = (v: string) =>
  !v ? "(empty)" : `"${v.slice(0, 14)}…${v.slice(-4)}" (${v.length} chars)`;

// AdMob application IDs.
// Google test IDs are available for development.
const ADMOB_ANDROID_APP_ID = env(
  "ADMOB_ANDROID_APP_ID",
  "ca-app-pub-3940256099942544~3347511713"
);

const EXPO_PUBLIC_ADMOB_APP_ID_IOS = env(
  "EXPO_PUBLIC_ADMOB_APP_ID_IOS",
  "ca-app-pub-3940256099942544~1458002511"
);

const GOOGLE_IOS_URL_SCHEME = env(
  "GOOGLE_IOS_URL_SCHEME",
  "com.googleusercontent.apps.REPLACE_ME"
);

// Production configuration validation.
// EAS reads this config once WITHOUT the expo.dev environment variables (to find the project ID
// it needs to download them), then again with them. Validating on that first read would always
// fail, so only validate on EAS build servers (EAS_BUILD=true) or when a value is actually provided.
const ON_EAS_BUILDER = process.env.EAS_BUILD === "true";
const shouldCheck = (k: string) => ON_EAS_BUILDER || process.env[k] !== undefined;

if (IS_PROD) {
  if (
    shouldCheck("EXPO_PUBLIC_ADMOB_APP_ID_IOS") && (
    !/^ca-app-pub-\d{16}~\d{10}$/.test(
      EXPO_PUBLIC_ADMOB_APP_ID_IOS
    ) ||
    EXPO_PUBLIC_ADMOB_APP_ID_IOS.startsWith(
      "ca-app-pub-3940256099942544"
    ))
  ) {
    throw new Error(
      "A valid production EXPO_PUBLIC_ADMOB_APP_ID_IOS is required " +
        "(format ca-app-pub-<16 digits>~<10 digits>, not Google's test ID). " +
        `Received ${process.env.EXPO_PUBLIC_ADMOB_APP_ID_IOS === undefined ? "nothing: the variable is not set for this build" : describe(EXPO_PUBLIC_ADMOB_APP_ID_IOS)}.`
    );
  }

  if (
    shouldCheck("GOOGLE_IOS_URL_SCHEME") && (
    !GOOGLE_IOS_URL_SCHEME.startsWith(
      "com.googleusercontent.apps."
    ) ||
    GOOGLE_IOS_URL_SCHEME.includes("REPLACE_ME"))
  ) {
    throw new Error(
      "A valid production GOOGLE_IOS_URL_SCHEME is required (com.googleusercontent.apps.…). " +
        `Received ${process.env.GOOGLE_IOS_URL_SCHEME === undefined ? "nothing: the variable is not set for this build" : describe(GOOGLE_IOS_URL_SCHEME)}.`
    );
  }
}

// The app cannot start without Supabase (src/lib/env.ts throws), so never ship a build missing it.
if (IS_PROD && ON_EAS_BUILDER) {
  for (const k of ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_ANON_KEY"]) {
    if (!(process.env[k] ?? "").trim()) {
      throw new Error(
        `${k} is not set for this production build. Add it to the "production" environment on expo.dev ` +
          "(eas env:create --environment production ...) or the app will crash on launch."
      );
    }
  }
}

// Voice mode (AI coach). Apple rejects builds without these purpose strings (ITMS-90683).
const MICROPHONE_DESCRIPTION = "Goalvance uses the microphone so you can talk to your AI coach.";
const SPEECH_DESCRIPTION = "Goalvance turns your voice into text so your AI coach can understand you.";

// "Add to calendar" opens the system event editor; Goalvance never reads your calendar.
// Without explicit strings, expo-calendar's auto-applied plugin inserts a generic default.
const CALENDAR_DESCRIPTION = "Goalvance adds focus sessions for your goals to your calendar when you ask it to.";
const REMINDERS_DESCRIPTION = "Goalvance does not use your reminders.";

const TRACKING_DESCRIPTION =
  "This permission allows Goalvance to show more relevant advertisements.";

const config: ExpoConfig = {
  name: IS_PROD ? "Goalvance" : "Goalvance (Dev)",
  slug: "goalvance",
  owner: "harsh-k-verma",
  scheme: "goalvance",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",

  ios: {
    bundleIdentifier: IS_PROD
      ? "com.goalvance.app"
      : "com.goalvance.app.dev",

    // iPhone-only for v1: avoids required iPad screenshots/iPad review. (iPad support can be added later,
    // but can never be removed once shipped.)
    supportsTablet: false,
    usesAppleSignIn: true,

    config: {
      usesNonExemptEncryption: false,
    },

    infoPlist: {
      NSMicrophoneUsageDescription: MICROPHONE_DESCRIPTION,
      NSSpeechRecognitionUsageDescription: SPEECH_DESCRIPTION,
      NSCalendarsUsageDescription: CALENDAR_DESCRIPTION,
      NSCalendarsWriteOnlyAccessUsageDescription: CALENDAR_DESCRIPTION,
      NSCalendarsFullAccessUsageDescription: CALENDAR_DESCRIPTION,
      NSRemindersUsageDescription: REMINDERS_DESCRIPTION,
      NSRemindersFullAccessUsageDescription: REMINDERS_DESCRIPTION,
      LSApplicationQueriesSchemes: [
        "instagram",
        "instagram-stories",
        "facebook-stories",
        "fb",
        "whatsapp",
      ],

      NSUserTrackingUsageDescription:
        TRACKING_DESCRIPTION,
    },
  },

  android: {
    package: IS_PROD
      ? "com.goalvance.app"
      : "com.goalvance.app.dev",

    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      monochromeImage: "./assets/adaptive-icon-monochrome.png", // Android 13+ themed icons
      backgroundColor: "#050211",                                 // matches the Goalvance logo background
    },

    permissions: [
      "POST_NOTIFICATIONS",
    ],
    // SCHEDULE_EXACT_ALARM is restricted on Google Play to alarm/calendar apps; reminders don't need it.
    // Calendar: "Add to calendar" uses Android's insert-event screen, which needs no permission.
    blockedPermissions: [
      "android.permission.SCHEDULE_EXACT_ALARM",
      "android.permission.USE_EXACT_ALARM",
      "android.permission.READ_CALENDAR",
      "android.permission.WRITE_CALENDAR",
    ],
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
        // Light mode: navy + indigo logo on the app's light background.
        image: "./assets/splash-icon-light.png",
        imageWidth: 200,
        backgroundColor: "#F7F7FB",
        // Dark mode: white + indigo logo on the app's dark background.
        dark: {
          image: "./assets/splash-icon.png",
          backgroundColor: "#0B0B12",
        },
      },
    ],

    [
      "expo-notifications",
      {
        color: "#5B5BF7",
      },
    ],

    [
      "expo-speech-recognition",
      {
        microphonePermission: MICROPHONE_DESCRIPTION,
        speechRecognitionPermission: SPEECH_DESCRIPTION,
      },
    ],

    [
      "expo-calendar",
      {
        calendarPermission: CALENDAR_DESCRIPTION,
        remindersPermission: REMINDERS_DESCRIPTION,
      },
    ],

    [
      "expo-media-library",
      {
        savePhotosPermission:
          "Goalvance saves your achievement cards to your photos.",
        isAccessMediaLocationEnabled: false,
      },
    ],

    [
      "expo-image-picker",
      {
        photosPermission:
          "Goalvance uses your photos so you can choose a profile picture.",
        cameraPermission: false,
        // Must NOT be false: `false` deletes NSMicrophoneUsageDescription, which voice mode needs.
        microphonePermission: MICROPHONE_DESCRIPTION,
      },
    ],

    [
      "@react-native-google-signin/google-signin",
      {
        iosUrlScheme: GOOGLE_IOS_URL_SCHEME,
      },
    ],

    [
      "react-native-google-mobile-ads",
      {
        androidAppId: ADMOB_ANDROID_APP_ID,
        iosAppId: EXPO_PUBLIC_ADMOB_APP_ID_IOS,
        userTrackingUsageDescription:
          TRACKING_DESCRIPTION,
      },
    ],

    [
      "expo-build-properties",
      {
        ios: {
          deploymentTarget: "16.4",
        },
      },
    ],
  ],

  experiments: {
    typedRoutes: true,
  },

  extra: {
    eas: {
      projectId: "52fd403a-8663-49f3-b36a-d96693f9d63e",
    },
  },

  runtimeVersion: {
    policy: "appVersion",
  },

  updates: {
    url: "https://u.expo.dev/52fd403a-8663-49f3-b36a-d96693f9d63e",
  },
};

export default config;
