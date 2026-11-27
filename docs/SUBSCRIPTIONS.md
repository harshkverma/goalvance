# Setting up subscriptions (Goalvance Plus) and credit packs

Goalvance sells two things:

| Product | Type | IDs used in code |
|---|---|---|
| **Goalvance Plus**: 300 AI messages/month, Streak Shields, insights, accent colors (goals are free for everyone) | Auto-renewing subscription, monthly + yearly | Entitlement **`plus`** |
| **AI credit packs**: 50 / 150 / 500 messages that never expire | Consumable in-app purchase | `goalvance_credits_50`, `goalvance_credits_150`, `goalvance_credits_500` |

**How it flows:** the app buys through RevenueCat, which talks to the App Store and Google Play. RevenueCat then notifies our server through a webhook. The server re-reads the customer from RevenueCat and stores their Plus status. The app also calls `sync-subscription` right after a purchase, so Plus unlocks instantly.

**Plan:** about 2–3 hours of setup. Store review of the products themselves happens together with your first app review.

---

## 1. App Store Connect (iOS)

1. **Agreements, Tax and Banking.** Accept the **Paid Apps** agreement and add bank and tax info. Products can't go live without this.
2. **Small Business Program.** Enroll at developer.apple.com/app-store/small-business-program. This lowers Apple's commission to 15%.
3. Create the app record with bundle id `com.goalvance.app`. That's the production bundle id from `app.config.ts`.
4. **Monetization → Subscriptions → create a subscription group** called `Goalvance Plus`. Add two subscriptions to it:

   | Reference name | Product ID | Duration | Suggested price |
   |---|---|---|---|
   | Plus Monthly | `goalvance_plus_monthly` | 1 month | $4.99 |
   | Plus Yearly | `goalvance_plus_annual` | 1 year | $29.99 |

   For each subscription:
   - Add a display name and description (English at minimum).
   - Upload a **review screenshot**: a screenshot of the paywall.
   - Under **Introductory Offers**, add **Free, 1 week**. The yearly plan alone is enough; adding it to monthly is optional.
5. **Monetization → In-App Purchases → create 3 Consumables:** `goalvance_credits_50` ($1.99), `goalvance_credits_150` ($4.99), `goalvance_credits_500` ($12.99). Each needs a display name, description and review screenshot.
6. **Users and Access → Integrations → In-App Purchase** key: generate a key and download the `.p8` file (needed by RevenueCat).
7. **Sandbox testers** (Users and Access → Sandbox): create a test Apple ID for buying without being charged.

> When you submit the app version, attach the subscriptions and in-app purchases to it, on the version page under "In-App Purchases and Subscriptions". Apple reviews them together with the app.

## 2. Google Play Console (Android)

1. **Set up a payments profile** (Settings → Payments profile). It's required to sell anything.
2. **Enroll in the 15% service-fee tier** (Settings → Associated developer accounts → enroll).
3. **Upload a build first.** Play only lets you create products after an app bundle containing the billing library has been uploaded to any track. Run `eas build --profile production --platform android` and upload the `.aab` to **Internal testing**. `eas submit` can do the upload.
4. **Monetize → Products → Subscriptions → Create subscription:**
   - Product ID: `goalvance_plus`
   - Base plan `monthly`: auto-renewing, 1 month, $4.99
   - Base plan `annual`: auto-renewing, 1 year, $29.99
   - On `annual`, add an offer: **Free trial, 7 days**, eligibility *New customer acquisition*. Activate both base plans and the offer.
5. **Monetize → Products → In-app products:** create `goalvance_credits_50`, `goalvance_credits_150` and `goalvance_credits_500`. Activate them.
6. **Service account for RevenueCat.** Follow RevenueCat's "Google Play service credentials" guide: create a Google Cloud service account, grant it access in Play Console (Users and permissions), and download its JSON key. New credentials can take up to 36 hours to start working, so do this early.
7. **License testing** (Settings → License testing): add your Gmail and your testers' so their purchases are free test purchases.

## 3. RevenueCat (connects both stores)

1. Create a free account and a project called **Goalvance**.
2. **Add apps:**
   - App Store app: bundle id plus the In-App Purchase key (`.p8`, key id, issuer id).
   - Play Store app: package `com.goalvance.app` plus the service-account JSON.
3. **Products:** import or add all of the above.
   - Play subscriptions appear as `goalvance_plus:monthly` and `goalvance_plus:annual`. That's expected.
4. **Entitlements → New → identifier `plus`** (must match exactly). Attach all four Plus products: 2 App Store plus 2 Play.
5. **Offerings:**
   - `default`: mark it **Current**. Add packages **`$rc_annual`** (App Store `goalvance_plus_annual` and Play `goalvance_plus:annual`) and **`$rc_monthly`** (the monthly products). The paywall reads these two.
   - `credits`: add three custom packages (`credits_50`, `credits_150`, `credits_500`), each linked to the matching iOS and Android product. The AI credits screen lists this offering.
6. **API keys** (Project settings → API keys):
   - Put the public **Apple** key (`appl_…`) and **Google** key (`goog_…`) in `.env` as `EXPO_PUBLIC_REVENUECAT_IOS_KEY` and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`.
   - Create a **Secret API key (v1)** (`sk_…`) and store it on the server:
     ```bash
     supabase secrets set REVENUECAT_SECRET_KEY=sk_... REVENUECAT_WEBHOOK_SECRET=$(openssl rand -hex 24)
     ```
7. **Integrations → Webhooks:**
   - URL: `https://<your-project>.supabase.co/functions/v1/revenuecat-webhook`
   - Authorization header: `Bearer <the REVENUECAT_WEBHOOK_SECRET value>`
   - Send events for both production and sandbox. Then press **Send test event**; it should return 200.

## 4. Test before launch

| Test | Expected |
|---|---|
| Free account: use all 10 AI messages | "Out of AI messages" prompt offers Plus, ads or credit packs |
| Buy yearly with a sandbox / license tester | Paywall closes with a toast. Profile shows **PLUS**. AI credits jump to 300. |
| Kill and reopen the app | Still Plus (status is stored on the server) |
| Profile → Subscription → Manage subscription | The store's subscription page opens |
| Cancel in the store sandbox | Status card shows "Ends …". Plus stays active until then. |
| Delete and reinstall, sign in, tap **Restore** | Plus returns |
| Buy a 50-credit pack | Balance +50 within a few seconds |

Sandbox subscriptions renew on an accelerated clock (minutes instead of months), which makes it easy to test expiry.

## Pricing guidance

- Show **yearly** as the default with the free trial; most subscription revenue in this category comes from yearly plans. The paywall already preselects it and shows the percentage saved.
- Goals and tracking are free and unlimited; only AI is metered (Free: 10 messages a month). That makes the free app genuinely useful, which drives reviews and shares, while AI cost stays capped. Every limit lives in the `app_config` table, so you can change it without an app update:
  ```sql
  update app_config set value = '20'  where key = 'free_monthly_credits';
  update app_config set value = '300' where key = 'ai_monthly_budget_usd';   -- global safety cap
  ```
- Revisit prices after about a month of data. RevenueCat Experiments can A/B test paywall prices.
