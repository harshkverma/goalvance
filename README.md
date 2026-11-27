# Goalvance: AI habit & goal tracker (iOS + Android)

Users tell an AI coach what they want to achieve, from going to the gym and meditating to coding daily or saving for a home. The coach turns that into a trackable goal with a plan. Progress, streaks and badges update automatically, and badges can be shared as images.

| | |
|---|---|
| **App** | Expo SDK 58 · React Native (New Architecture) · TypeScript · expo-router |
| **Backend** | Supabase: Postgres + Row Level Security, Auth, Edge Functions (Deno) |
| **AI** | OpenAI Responses API with function calling (model set by env, default `gpt-6-luna`) |
| **Money** | RevenueCat (App Store / Play Billing) · AdMob rewarded ads with server-side verification |
| **State** | TanStack Query (server state, optimistic updates) · Zustand (device prefs) |

---

## Features

- **Core loop: milestones → rewards → next milestone → goal complete.**
  - The AI coach breaks every goal into 3–6 measurable milestones. Each has a measure (amount, streak or times done), a due date and a personal reward ("Test-drive day", "Movie night").
  - When a check-in reaches a milestone, the server marks it reached, gives a bonus AI credit (capped monthly), and shows a celebration with the reward and the next milestone. It can also award milestone badges.
  - Reaching the last milestone completes the goal.
- **Navigation: Goals · + · Badges · Profile.** The raised **+** opens the AI coach.
- **Goals page:**
  - Overview card: today's ring, streak, 7-day activity.
  - **In Progress** and **Completed** sections that collapse or expand (remembered between visits).
  - Each goal tab shows its current milestone, a progress bar toward it, the due date and the streak. Habits get one-tap logging with Undo.
- **Goal detail:**
  - What & When card and metrics.
  - **Milestone roadmap**: reached milestones with dates, the current one with live progress, upcoming ones with rewards.
  - Streak card with share, insights, Streak Shields, history.
- **Edit anything, anytime:** name, type, amounts, dates, emoji or photo, color, reminder time and **reminder days**, plus a milestone editor (add, edit or remove upcoming milestones).
- **AI coach:**
  - Works out intent and asks direct what/when questions ("I want to buy a car" → which car, price, by when, saved so far).
  - Creates the goal with an emoji, milestones and rewards, and re-plans upcoming milestones if you fall behind.
  - Rotating **example prompts** in the input box.
  - **Voice mode**: hands-free conversation using on-device speech recognition and text-to-speech. No extra cost; 1 credit per message, same as typing.
- **Reminders on your terms:**
  - Check-in frequency: Every day / Weekdays / 3× a week / Weekly / Custom days / Off, at your chosen time. Chosen in onboarding, changeable in Settings. Skips days you've already logged.
  - Per-goal reminders with their own weekdays.
- **Badges tab:** an app-drawer grid (3 per row), newest first, growing as your collection grows; "Next up" progress and a collapsible "Still to unlock" section.
- **Share Studio:** story cards for streaks, milestones, completed goals and badges. 5 styles, QR code to install, one tap to Instagram Stories, WhatsApp, Facebook Stories or Save to Photos.
- **Goals are free and unlimited; only AI is metered.** Free: 10 messages a month. **Goalvance Plus**: 300 a month, Streak Shields, insights, accent colors. A global monthly AI budget caps your OpenAI spend.
- **Profile & settings:** name, photo, interests; subscription; credits; theme and accent; notifications; privacy and terms; export, reset and delete. Sign in with Apple, Google or Facebook.

![Share cards](docs/share-cards-preview.png)

See **[docs/SUBSCRIPTIONS.md](docs/SUBSCRIPTIONS.md)** for store and RevenueCat setup, and **[docs/RELEASE.md](docs/RELEASE.md)** for the launch checklist and store listing copy.

## Architecture

```
┌──────────────── Expo app ────────────────┐
│ expo-router screens                      │
│ TanStack Query ── supabase-js ───────────┼──► Postgres (RLS) ◄── triggers compute
│        │                                 │      goals / check_ins / badges / credits
│        └── functions.invoke ─────────────┼──► Edge Function: ai-coach ──► OpenAI
│ RevenueCat SDK ──► App Store / Play      │          (tools run AS THE USER under RLS)
│ AdMob SDK ──► Google                     │
└──────────────────────────────────────────┘
   Google ──signed SSV callback──► Edge Function: ad-reward ──► grant_ad_reward()
   RevenueCat ──webhook──────────► Edge Function: revenuecat-webhook ──► grant_credits()
```

**The server is the source of truth.** Streaks, best streaks, progress totals, badges and credit balances are computed by Postgres triggers and `security definer` functions. Clients can only write intent (goal settings and check-ins). Column-level grants block writes to derived columns, so a modified client can't fake a 365-day badge or mint credits. The SQL test suite verifies this.

Key design choices:

- **Credits are reserved before the AI call and refunded on failure**, idempotently. Free credits reset lazily each month, with no cron. Purchased and ad credits sit in a separate bucket that never expires.
- **AI tool calls run with the user's JWT**, so even a prompt-injected model can only touch that user's own rows. Tool arguments are re-validated server-side (`_shared/coach.ts`).
- **Ad rewards are granted only from Google's ECDSA-signed SSV callback**, never by the client. The daily cap and transaction-id dedupe are enforced atomically in SQL.
- **Back-dating is limited** to 2 days, in the user's server-known timezone.

## Project structure

```
app/                      Screens (expo-router)
  (tabs)/index.tsx        Goals: overview + collapsible In Progress / Completed sections
  (tabs)/profile.tsx      Profile hub: plan, stats, achievements, settings, legal, data controls
  (tabs)/badges.tsx       Badge drawer (3-column grid, newest first)
  coach.tsx               AI coach (modal from the + button)
  share.tsx               Share Studio (story cards → Instagram, WhatsApp, Facebook, Photos)
  subscription.tsx        Paywall (free) / manage plan (Plus)
  settings.tsx            Theme, accent, notifications, haptics
  profile/edit.tsx        Photo, name, interests
  onboarding.tsx          First-run flow
  goal/[id].tsx           Goal detail: ring/ETA, streak, quick log, 5-week heatmap, plan
  goal/new.tsx            Create/edit (templates)
  log/[id].tsx            Log sheet (custom amount, note, yesterday, withdrawal)
  badge/[code].tsx        Badge detail + share
  store.tsx               Credits: rewarded ad, packs
  sign-in.tsx
src/
  api/                    React Query hooks (goals, account, coach)
  domain/                 Pure logic: dates, progress/ETA, templates (+ tests)
  components/             Design system, GoalCard, BadgeMedal, ShareCard, CelebrationHost
  lib/                    supabase, auth, ads, purchases, notifications, haptics
  theme/                  Tokens (light/dark) + ThemeProvider
supabase/
  migrations/             Schema, RLS, streak engine, credits
  functions/              ai-coach, sync-subscription, revenuecat-webhook, ad-reward, delete-account
  tests/                  SQL integration tests (102 checks)
```

## Getting started

### 1. Install

```bash
npm run setup               # installs Expo SDK 58 + native modules at SDK-matched versions
cp .env.example .env        # fill in values as you complete the steps below
```

> Native modules (ads, IAP, Google Sign-In) don't run in Expo Go. Use a development build: `eas build --profile development`, or `npx expo run:ios` / `run:android`.

### 2. Supabase

```bash
supabase link --project-ref <ref>
supabase db push                                  # applies migrations
supabase secrets set OPENAI_API_KEY=sk-... OPENAI_MODEL=gpt-6-luna \
  REVENUECAT_WEBHOOK_SECRET=<random> REVENUECAT_SECRET_KEY=sk_... ADMOB_REWARDED_AD_UNITS=<unit ids>
npm run functions:deploy
npm run db:types                                  # optional: generated DB types
```

### 3. Sign-in providers (Supabase Dashboard → Authentication → Providers)

| Provider | What to configure |
|---|---|
| **Google** | Create Web, iOS and Android OAuth clients in Google Cloud. Put the **Web** client id and secret in Supabase, and add the iOS client id under "Authorized Client IDs". Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `GOOGLE_IOS_URL_SCHEME`. Register the Android SHA-1 (from EAS credentials). |
| **Apple** | Enable Sign in with Apple on the App ID. Add the bundle id to Supabase's Apple "Client IDs". For Android/web OAuth, also create a Services ID and key. |
| **Facebook** | Create a Meta app with Facebook Login. Set the redirect URI to `https://<ref>.supabase.co/auth/v1/callback`. Add `goalvance://auth/callback` to Supabase → Auth → URL configuration → Redirect URLs. |

### 4. Monetization

- **Subscriptions and credit packs:** follow **docs/SUBSCRIPTIONS.md** step by step (App Store Connect, Play Console, RevenueCat entitlement `plus`, offerings `default` and `credits`, webhook, secret key).
- **AdMob:** create a rewarded ad unit per platform and enable **server-side verification** with callback URL `https://<ref>.supabase.co/functions/v1/ad-reward`. Put the app ids in `ADMOB_*_APP_ID` and the unit ids in `EXPO_PUBLIC_ADMOB_REWARDED_*`. Development builds always use Google's test units.

### 5. Build and ship

```bash
eas build --profile preview --platform all      # internal testers
eas build --profile production --platform all
eas submit --platform all
```

## Testing

```bash
npm test         # 30 unit tests: milestones, reminder schedules, What & When, progress/ETA, shields, coach rules, OpenAI loop, AdMob, RevenueCat, voice text
npm run test:db  # 102 SQL checks: milestones & rewards, streaks, badges, anti-cheat, RLS/grants, credits, AI budget, Plus, shields, reset, deletion
                 # needs a local Postgres 15+: PGHOST=... PGPORT=... PGUSER=... npm run test:db
```

## Costs and scale (10K–100K users)

Prices below are as of November 2026; check current pricing.

- **AI:** each message costs roughly $0.0005–0.0007 on GPT-6 Luna.
  - Free users get 10 messages a month: about $0.006 per active free user.
  - A Plus user who uses all 300 messages costs about $0.20 a month, against $2.50–4.99 of revenue.
  - Set a monthly spending cap in the OpenAI dashboard as a backstop.
- **Fixed costs:** about $50–70 a month (Supabase Pro + compute, Expo Starter, Apple's yearly fee spread monthly). About 30 yearly subscribers cover it.
- **Supabase:** every query is indexed by `user_id`, RLS uses the `(select auth.uid())` pattern, and streaks recompute per goal. Comfortable at 100K users on Pro.
- **Hard ceiling:** `ai_monthly_budget_usd` (default $150) pauses the coach for everyone once reached. Keep `ai_price_*` in sync with your model's pricing.
- **Tune without a release:** limits, allowances, rewards and the budget all live in `app_config`.

## App Store / Play compliance checklist

- [x] Sign in with Apple offered on iOS (required because Google/Facebook are offered)
- [x] In-app account deletion (`delete-account` function cascades all data)
- [x] UMP consent form before ads (GDPR/US states). ATT prompt text is set in `app.config.ts`.
- [x] Ads only on user opt-in (rewarded); no interstitials
- [x] IAP through StoreKit/Play Billing (RevenueCat); paywall shows price, period, trial, auto-renew terms, Restore, Terms and Privacy
- [x] Users are told that deleting the account doesn't cancel the store subscription
- [ ] Privacy policy and terms URLs (`EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_TERMS_URL`)
- [ ] App Privacy "nutrition labels" and Play Data Safety form (data: name, email, user content, purchase history, advertising data)
- [ ] OpenAI data processing disclosed in the privacy policy

## Roadmap ideas

- HealthKit / Health Connect step and workout import for automatic logging
- Home-screen widgets and Live Activities for streaks
- Server push "streak at risk" nudges and weekly AI recap
- Friends and leaderboards; a public badge page with a deep link
- Sentry + PostHog for crashes and product analytics; i18n
