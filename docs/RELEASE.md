# Release checklist: App Store + Google Play (December launch)

## Timeline

| When | What |
|---|---|
| **Now** | Create the Apple Developer ($99/year) and Google Play ($25) accounts. Start the Supabase, OpenAI, RevenueCat and AdMob setup (README + `docs/SUBSCRIPTIONS.md`). Publish your Privacy Policy and Terms pages. |
| **Week 1** | `npm run setup`, development build on your phone, test everything, apply your tweaks. |
| **By about Dec 1** | Upload the Android build to **Closed testing** with 15–20 testers. Google requires 12 testers opted in for 14 continuous days before production on new personal accounts. Upload the iOS build to **TestFlight**. |
| **Dec 1–14** | Fix tester feedback. Prepare store listings and screenshots. |
| **About Dec 15** | Submit iOS for review. Apply for Play production access once the 14 days are complete. |
| **Before Dec 31** | Live on both stores, ready for New Year's resolution season. |

## Build and submit commands

```bash
npm i -g eas-cli && eas login
eas init                                   # creates the EAS project; put its id in EAS_PROJECT_ID
eas build --profile development --platform all     # install on your own phones
eas build --profile production --platform all
eas submit --platform ios                  # → App Store Connect → TestFlight
eas submit --platform android              # → Play Console (start with the internal or closed track)
```

Before production builds, set the environment for the `production` profile on expo.dev (Project → Environment variables) or in `eas.json`:
- All `EXPO_PUBLIC_*` values
- Real AdMob app ids and ad units
- `GOOGLE_IOS_URL_SCHEME`

Don't use the test values.

## Store listing (draft copy)

- **Name:** Goalvance: AI Habit Tracker
- **Subtitle (iOS, 30 characters):** Goals, streaks & an AI coach
- **Short description (Play, 80 characters):** Tell an AI coach your goal. Get a plan, track streaks, earn badges.
- **Keywords (iOS, 100 characters):** habit tracker,goals,streak,routine,ai coach,planner,motivation,savings goal,daily,discipline
- **Description:**

> Build habits that actually stick.
>
> Tell Goalvance's AI coach what you want to achieve: hit the gym, meditate daily, code every day, read more, or save for your first home. In seconds you get a clear plan with milestones, and every goal becomes trackable.
>
> • AI coach: say it in your own words, typed or spoken ("I want to buy a car"). Your coach asks what and when, then builds your plan.
> • Milestones with rewards: every goal is broken into steps. Hit a milestone, claim your reward, move on to the next one, until the goal is done.
> • Habits and targets: daily, weekly or monthly habits, plus savings and number goals with a live progress bar that shows when you'll get there.
> • Unlimited goals, free: every goal shows what you're after, when, and exactly what pace gets you there. Use an emoji or your own photo.
> • Streaks and badges: earn badges at 3, 7, 30 and 100 days, a year, and beyond. Share stunning story cards to Instagram, WhatsApp and Facebook.
> • Your reminders, your way: daily, weekdays, 3× a week, weekly, or off.
> • Beautiful and simple: one-tap logging, voice mode, and light and dark mode.
>
> Goalvance Plus unlocks 300 AI coach messages a month, Streak Shields to protect a streak after a missed day, advanced insights and custom colors.
>
> Payment is charged to your App Store / Google Play account. Subscriptions renew automatically unless cancelled at least 24 hours before the end of the period. Manage or cancel anytime in your account settings.
> Terms: <your terms URL> · Privacy: <your privacy URL>

## Screenshots

Use the iOS Simulator (iPhone 6.9") and an Android emulator with a seeded demo account. Suggested set:

1. Chart overview: "See your progress at a glance"
2. AI coach creating a plan: "Tell your coach any goal"
3. House savings goal with its projected date: "Know exactly when you'll get there"
4. Badge celebration: "Earn streak badges"
5. Achievements grid: "From 3 days to 5 years"
6. Dark mode: "Looks great day and night"

Add a short caption above each screenshot (Figma or any screenshot-framing tool).

## App Store review notes (paste into "App Review Information")

> Sign in with Apple is available, so no demo account is needed. Goals and tracking are free and unlimited. The AI coach uses monthly credits (10 free). Goalvance Plus (monthly or yearly auto-renewing subscription) adds more AI messages, Streak Shields and insights. It's purchasable from Profile → Subscription or when AI credits run out. Rewarded ads are optional and only shown when the user taps "Watch a short ad" on the AI credits screen. Account deletion: Profile → Delete account.

## Privacy forms

**Apple, App Privacy:**
- Contact info (name, email): App functionality. Linked to the user. No tracking.
- User content (goals, chats, photos): App functionality. Linked.
- Audio: voice mode transcribes speech with the device's speech recognition service (Apple or Google). Goalvance never stores audio; only the transcribed text is sent to the coach.
- Purchases: App functionality. Linked.
- Identifiers and usage data (advertising): only if you serve personalized ads, in which case mark it as used for tracking. The app already shows Apple's App Tracking Transparency prompt (`NSUserTrackingUsageDescription`).

**Google, Data safety:**
- Data is encrypted in transit.
- Users can request deletion in-app.
- Collected: name, email, photos (optional), user-generated content, purchase history, and app interactions. Device or other IDs too, if ads are personalized.
- Shared with: OpenAI (chat content, to provide the coach) and Google AdMob (ad data).

**Content rating:** fill out the questionnaire; expect Everyone / 4+. On iOS, set the age rating per Apple's questionnaire (the AI chat may push it to 12+ or 13+).

**Privacy policy** must mention:
- Supabase (hosting)
- OpenAI (AI processing of chat messages)
- RevenueCat (purchases)
- Google AdMob (ads)
- Data export and deletion, both available in-app

## Final pre-submit checklist

- [ ] Production Supabase project, all migrations pushed, all 6 functions deployed, secrets set
- [ ] OpenAI spending limit set; `OPENAI_MODEL` verified with one test message
- [ ] Supabase spend cap on; daily backups (Pro plan)
- [ ] RevenueCat webhook test event returns 200; sandbox purchase works on both platforms
- [ ] AdMob: real app ids and units, SSV callback verified, consent message (UMP) published in AdMob → Privacy & messaging
- [ ] Sign-in works with Apple, Google and Facebook on real devices (Facebook needs the app in **Live** mode)
- [ ] App icon, splash screen, version 1.0.0; screenshots uploaded
- [ ] Privacy Policy, Terms and support email live
- [ ] `EXPO_PUBLIC_SHARE_URL` points to a live page that redirects to the right store (the QR code on every share card uses it)
- [ ] `EXPO_PUBLIC_FACEBOOK_APP_ID` set; Instagram/Facebook Stories sharing tested on a real device
- [ ] OpenAI budget cap (`ai_monthly_budget_usd`) set to what you're comfortable spending
- [ ] Tested light, dark and large-text (Dynamic Type) modes
