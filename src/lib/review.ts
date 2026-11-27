import * as StoreReview from "expo-store-review";
import { usePrefs } from "@/stores/prefs";

const NINETY_DAYS = 90 * 24 * 3600_000;

/**
 * Asks for an App Store / Play rating at a happy moment (after a badge celebration), at most
 * once every 90 days and only after the user has earned a couple of badges. The OS further
 * rate-limits the prompt, so this never spams.
 */
export async function maybeAskForReview(badgesEarned: number) {
  const { lastReviewAsk, setLastReviewAsk } = usePrefs.getState();
  if (badgesEarned < 3) return;
  if (lastReviewAsk && Date.now() - lastReviewAsk < NINETY_DAYS) return;
  if (!(await StoreReview.hasAction())) return;
  setLastReviewAsk(Date.now());
  await StoreReview.requestReview();
}
