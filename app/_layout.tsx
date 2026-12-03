import { env } from "@/lib/env";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import {
  useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold,
} from "@expo-google-fonts/inter";
import { queryClient } from "@/lib/queryClient";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { CelebrationHost } from "@/components/CelebrationHost";
import { ToastHost } from "@/components/ToastHost";
import { useGoals, useRecentCheckIns } from "@/api/goals";
import { localDateString } from "@/domain/dates";
import { useProfile } from "@/api/account";
import { usePlan, useSyncPlan } from "@/api/plan";
import { syncDailyCheckIn, syncReminders } from "@/lib/notifications";
import { configurePurchases, onCustomerInfoChange } from "@/lib/purchases";
import { usePrefs } from "@/stores/prefs";

SplashScreen.preventAutoHideAsync();
configurePurchases();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <ThemeProvider>
              {fontsLoaded && <RootNavigator />}
            </ThemeProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const t = useTheme();
  const { session, loading } = useAuth();
  const signedIn = !!session;
  const profile = useProfile(signedIn);
  // Profile is only fetched with a session; on error we don't block the app behind onboarding.
  const profileReady = !signedIn || profile.isSuccess || profile.isError;
  const onboarded = profile.data?.onboarded ?? true;

  useEffect(() => { if (!loading && profileReady) SplashScreen.hideAsync(); }, [loading, profileReady]);
  useNotificationDeepLinks();

  const waiting = loading || !profileReady;
  // Keep the navigator mounted while the session/profile resolves.
  const phase = waiting ? "sign-in" : !signedIn ? "sign-in" : onboarded ? "app" : "onboarding";

  const header = {
    headerShown: true,
    headerTitleStyle: { fontFamily: "Inter_600SemiBold" },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal" as const,
  };

  return (
    <>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <Stack key={phase} screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: t.colors.background },
        headerTintColor: t.colors.text,
        headerStyle: { backgroundColor: t.colors.background },
      }}>
        <Stack.Protected guard={phase === "app"}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="coach" options={{ presentation: Platform.OS === "ios" ? "modal" : "fullScreenModal", animation: "slide_from_bottom" }} />
          <Stack.Screen name="goal/[id]" options={{ ...header, title: "" }} />
          <Stack.Screen name="goal/new" options={{ ...header, presentation: "modal", title: "New goal" }} />
          <Stack.Screen name="log/[id]" options={{
            presentation: "formSheet", sheetAllowedDetents: [0.6, 0.92], sheetGrabberVisible: true, sheetCornerRadius: 28,
          }} />
          <Stack.Screen name="badge/[code]" options={{ presentation: "modal" }} />
          <Stack.Screen name="store" options={{ ...header, presentation: "modal", title: "AI credits" }} />
          <Stack.Protected guard={env.enablePurchases}>
            <Stack.Screen name="subscription" options={{ presentation: Platform.OS === "ios" ? "modal" : "fullScreenModal" }} />
          </Stack.Protected>
          <Stack.Screen name="settings" options={{ ...header, title: "Settings" }} />
          <Stack.Screen name="profile/edit" options={{ ...header, title: "Personal info" }} />
          <Stack.Screen name="share" options={{ presentation: "fullScreenModal", animation: "fade_from_bottom" }} />
        </Stack.Protected>
        <Stack.Protected guard={phase === "onboarding"}>
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={phase === "sign-in"}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Screen name="auth/callback" />
      </Stack>
      {!waiting && signedIn && <SignedInHosts />}
      {waiting && (
        <View accessibilityLabel="Loading Goalvance" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: t.colors.background, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={t.colors.primary} />
        </View>
      )}
      <ToastHost />
    </>
  );
}

/** Session-only background work: reminders, subscription sync, accent gating, celebrations. */
function SignedInHosts() {
  const { data: goals } = useGoals();
  const { data: recent } = useRecentCheckIns();
  const { data: plan } = usePlan();
  const checkInFrequency = usePrefs((s) => s.checkInFrequency);
  const checkInDays = usePrefs((s) => s.checkInDays);
  const dailyCheckInTime = usePrefs((s) => s.dailyCheckInTime);
  const sync = useSyncPlan();
  const remindersEnabled = usePrefs((s) => s.remindersEnabled);
  const accent = usePrefs((s) => s.accent);
  const setAccent = usePrefs((s) => s.setAccent);
  const lastPlus = useRef<boolean | null>(null);

  const key = goals?.map((g) => `${g.id}:${g.reminder_time}:${g.reminder_days?.join("")}:${g.status}:${g.current_streak}`).join("|");
  useEffect(() => {
    if (goals) syncReminders(goals, remindersEnabled).catch((e) => console.warn("reminders", e));
  }, [key, remindersEnabled]);

  // Daily check-in: skip today's nudge once every daily habit is done (or, with no daily
  // habits, once anything was logged today).
  const today = localDateString();
  const checkedInToday = (() => {
    if (!goals || !recent) return false;
    const todays = recent.filter((c) => c.local_date === today);
    const daily = goals.filter((g) => g.status === "active" && g.kind === "habit" && g.period === "daily");
    if (!daily.length) return todays.length > 0;
    return daily.every((g) => todays.filter((c) => c.goal_id === g.id).reduce((s, c) => s + Number(c.amount), 0) >= Number(g.period_target));
  })();
  useEffect(() => {
    syncDailyCheckIn({ frequency: checkInFrequency, customDays: checkInDays, time: dailyCheckInTime, checkedInToday })
      .catch((e) => console.warn("check-in", e));
  }, [checkInFrequency, checkInDays.join(), dailyCheckInTime, checkedInToday, today]);

  // RevenueCat tells us about renewals/expirations/purchases on another device: mirror to our DB.
  useEffect(() => onCustomerInfoChange((info) => {
    const active = !!info.entitlements.active.plus;
    if (lastPlus.current !== null && lastPlus.current !== active) sync.mutate();
    lastPlus.current = active;
  }), []);

  // Custom accents are a Plus perk.
  useEffect(() => { if (plan && !plan.is_plus && accent) setAccent(null); }, [plan?.is_plus]);

  return <CelebrationHost />;
}

function useNotificationDeepLinks() {
  useEffect(() => {
    const open = (n: Notifications.Notification | undefined) => {
      const url = n?.request.content.data?.url;
      if (typeof url === "string") router.push(url as any);
    };
    Notifications.getLastNotificationResponseAsync().then((r) => open(r?.notification));
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, []);
}
