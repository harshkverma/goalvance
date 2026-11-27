# Goalvance: macOS setup and simulator guide

This is an Expo SDK 58 React Native project for iOS and Android.

## Prerequisites

- VS Code, Node.js LTS (Node 22 or newer), Git
- Xcode, iOS Simulator runtime, Xcode Command Line Tools, CocoaPods
- Android Studio with Android SDK and an Android virtual device for Android testing
- Supabase project for real authentication, syncing and AI backend

## Install and run on your Mac

```bash
unzip goalvance.zip
cd goalvance
npm run setup
cp .env.example .env
# Fill in Supabase project URL and publishable/anon key in .env
npx expo run:ios
```

The first `npm run setup` installs the SDK 58 native dependencies. It requires internet access.
After the first successful native build, use `npx expo start --dev-client` for JS/TS edits. Press `i` to open the installed app in the simulator.

For Android, first create/start an Android Virtual Device via Android Studio > Device Manager, then:

```bash
npx expo run:android
```

These are *native development builds*. Expo Go will not support all of this project's native modules, including ad SDKs, RevenueCat and Google Sign-In.

## GitHub (create a new PRIVATE empty repository named goalvance)

Do not include a generated README, license or gitignore in GitHub's create-repo form; this project already has files. In `goalvance/`:

```bash
git init
git branch -M main
git add .
git commit -m "Initial Goalvance application"
git remote add origin https://github.com/YOUR_USERNAME/goalvance.git
git push -u origin main
```

Authenticate GitHub via the browser, Git Credential Manager or `gh auth login` as appropriate. Never commit `.env`, API keys, certificates or service account files.

## Backend and sign-in

1. Create a Supabase project and add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `.env`.
2. Link the Supabase CLI (`npx supabase login`, `npx supabase link --project-ref YOUR_REF`) and deploy migrations (`npx supabase db push`). Review migration scripts before applying to any existing project.
3. Configure Apple/Google/Facebook providers and callback URL `goalvance://auth/callback`. OAuth provider IDs must be set correctly.
4. Configure OpenAI **server-side** in Supabase function secrets (never put the OpenAI secret in an `EXPO_PUBLIC_` variable). Deploy functions according to README.
5. Later configure RevenueCat, AdMob, app-store products and their matching identifiers per `docs/SUBSCRIPTIONS.md`.

## Branding/identifiers

- Display name: Goalvance / Goalvance (Dev)
- Expo slug/scheme: `goalvance`
- Bundle ID and Android package: `com.goalvance.app` (dev: `com.goalvance.app.dev`)
- New subscription and credit product IDs use the `goalvance_` prefix (must match the store products and RevenueCat before publishing)
- Placeholder legal, help and share endpoints point to `goalvance.com`. They will not work until you own and host those pages. Override through `.env` meanwhile.
- App icon remains the original abstract progress-bar design (it does not contain old wording). Evaluate brand visuals before release.

## Validation

```bash
npm run typecheck
npm test
npx expo config --type public
```

Run checks after `npm run setup`. A Mac with Xcode is necessary for local iOS Simulator builds, and Android Studio is necessary for local Android emulator builds. This archive has not been simulator-tested in this environment.

## Store preparation

Use TestFlight and Google Play internal/closed testing, verify onboarding and sign-in, end-to-end goals/streaks/AI, purchases, ads, permissions, account deletion, privacy policy and support endpoints. Obtain an Apple Developer account and a Google Play Console account before submitting. Check brand and trademark clearance separately from domain availability.
