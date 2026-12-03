import { env } from "@/lib/env";
// Settings: appearance (theme + Plus accent), notifications, haptics, coach, about.
import { Alert, Linking, Switch, View } from "react-native";
import { router, Stack } from "expo-router";
import Constants from "expo-constants";
import * as Application from "expo-application";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { ACCENTS, darkColors, lightColors } from "@/theme/tokens";
import { usePrefs, type ThemeMode } from "@/stores/prefs";
import { useDailyBriefing } from "@/api/briefing";
import { localDateString } from "@/domain/dates";
import { useIsPlus } from "@/api/plan";
import { useClearChat } from "@/api/coach";
import { ensureNotificationPermission } from "@/lib/notifications";
import { toast } from "@/stores/toast";
import { Group, Row } from "@/components/List";
import { ReminderPicker } from "@/components/ReminderPicker";
import { PressableScale, Screen, Text } from "@/components/ui";

export default function Settings() {
  const t = useTheme();
  const prefs = usePrefs();
  const isPlus = useIsPlus();
  const clear = useClearChat();
  const daily = useDailyBriefing(localDateString());

  const toggleReminders = async (v: boolean) => {
    if (v && !(await ensureNotificationPermission())) {
      Alert.alert("Notifications are off", "Turn on notifications for Goalvance in your device settings to get reminders.", [
        { text: "Not now", style: "cancel" }, { text: "Open Settings", onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    prefs.setRemindersEnabled(v);
  };

  const setFrequency = async (f: typeof prefs.checkInFrequency) => {
    if (f !== "off" && !(await ensureNotificationPermission())) {
      Alert.alert("Notifications are off", "Turn on notifications for Goalvance in your device settings to get your daily check-in.", [
        { text: "Not now", style: "cancel" }, { text: "Open Settings", onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    prefs.setCheckInFrequency(f);
  };

  return (
    <>
      <Stack.Screen options={{ title: "Settings" }} />
      <Screen edges={[]} contentStyle={{ paddingTop: 8 }}>
        <Group title="Appearance">
          <View style={{ flexDirection: "row", gap: 10, padding: 14 }}>
            {(["system", "light", "dark"] as ThemeMode[]).map((m) => (
              <ThemeTile key={m} mode={m} selected={prefs.themeMode === m} onPress={() => prefs.setThemeMode(m)} />
            ))}
          </View>
        </Group>

        {(env.enablePurchases || isPlus) && <Group title="Accent color">
          <View style={{ padding: 14, gap: 12 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {ACCENTS.map((a, i) => {
                const selected = (prefs.accent ?? ACCENTS[0]!.color) === a.color;
                const locked = !isPlus && i > 0;
                return (
                  <PressableScale key={a.color} accessibilityLabel={`${a.name}${locked ? ", requires Plus" : ""}`}
                    onPress={() => locked ? router.push({ pathname: "/subscription", params: { reason: "accent" } }) : prefs.setAccent(i === 0 ? null : a.color)}
                    style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: a.color, alignItems: "center", justifyContent: "center",
                      borderWidth: selected ? 3 : 0, borderColor: t.colors.text, opacity: locked ? 0.45 : 1 }}>
                    {selected && <Ionicons name="checkmark" size={18} color="#FFF" />}
                    {locked && <Ionicons name="lock-closed" size={14} color="#FFF" />}
                  </PressableScale>
                );
              })}
            </View>
            {!isPlus && <Text variant="caption" color="muted">Custom accents are included with Goalvance Plus.</Text>}
          </View>
        </Group>}

        <Group title="Notifications">
          <View style={{ padding: 14, gap: 10 }}>
            <Text variant="bodyStrong">Check-in reminders</Text>
            <Text variant="caption" color="muted">How often should Goalvance nudge you to log progress? It skips days you've already checked in.</Text>
            <ReminderPicker frequency={prefs.checkInFrequency} days={prefs.checkInDays} time={prefs.dailyCheckInTime}
              onFrequency={setFrequency} onDays={prefs.setCheckInDays} onTime={prefs.setDailyCheckInTime} />
          </View>
          <Row icon="notifications-outline" label="Goal reminders"
            right={<Switch value={prefs.remindersEnabled} onValueChange={toggleReminders} trackColor={{ true: t.colors.primary }} />} />
          <Row icon="trophy-outline" label="Goal and milestone achievements"
            right={<Switch value={prefs.achievementNotifications} onValueChange={async (v) => {
              if (v && !(await ensureNotificationPermission())) {
                Alert.alert("Notifications are off", "Enable notifications in device Settings to receive achievement alerts.");
                return;
              }
              prefs.setAchievementNotifications(v);
            }} trackColor={{ true: t.colors.primary }} />} />
          <Row icon="options-outline" label="System notification settings" onPress={() => Linking.openSettings()} last />
        </Group>
        <Text variant="caption" color="subtle" style={{ marginTop: -8, marginHorizontal: 4 }}>
          Goal reminders are set per goal, with their own days (Edit goal → When → Reminder).
        </Text>

        <Group title="Feel">
          <Row icon="pulse-outline" label="Haptic feedback"
            right={<Switch value={prefs.haptics} onValueChange={prefs.setHaptics} trackColor={{ true: t.colors.primary }} />} last />
        </Group>

        <Group title="AI coach">
          {env.enablePurchases && <Row icon="sparkles-outline" label="Automatic AI briefings" right={<Switch disabled={!daily.data || daily.toggle.isPending} value={daily.data?.enabled ?? false} onValueChange={(v) => {
            const update = () => daily.toggle.mutate(v, { onError: () => Alert.alert("Could not update", "Please try again.") });
            if (v) Alert.alert("Automatic AI briefings", "Active goal titles, saved actions and recent progress are sent to our AI provider once daily to prepare your note. No message credits are used.", [{ text: "Cancel", style: "cancel" }, { text: "Enable", onPress: update }]); else update();
          }} trackColor={{ true: t.colors.primary }} />} />}
          <Row icon="chatbubbles-outline" label="Clear chat history" destructive last
            onPress={() => Alert.alert("Clear chat history?", "Your goals and progress stay.", [
              { text: "Cancel", style: "cancel" },
              { text: "Clear", style: "destructive", onPress: () => clear.mutate(undefined, { onSuccess: () => toast({ message: "Chat cleared", icon: "checkmark-circle" }) }) },
            ])} />
        </Group>

        <Group title="About">
          <Row icon="information-circle-outline" label="Version"
            value={`${Constants.expoConfig?.version ?? Application.nativeApplicationVersion} (${Application.nativeBuildVersion ?? "dev"})`} last />
        </Group>
      </Screen>
    </>
  );
}

/** Mini phone preview for each theme mode. */
function ThemeTile({ mode, selected, onPress }: { mode: ThemeMode; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  const label = { system: "System", light: "Light", dark: "Dark" }[mode];
  const half = (c: typeof lightColors) => (
    <View style={{ flex: 1, backgroundColor: c.background, padding: 6, gap: 4 }}>
      <View style={{ height: 14, borderRadius: 5, backgroundColor: t.colors.primary }} />
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surface }} />
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surface }} />
    </View>
  );
  return (
    <PressableScale onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${label} theme`}
      style={{ flex: 1, alignItems: "center", gap: 8 }}>
      <View style={{ width: "100%", height: 84, borderRadius: 14, overflow: "hidden", flexDirection: "row",
        borderWidth: 2, borderColor: selected ? t.colors.primary : t.colors.border }}>
        {mode === "dark" ? half(darkColors) : mode === "light" ? half(lightColors) : <>{half(lightColors)}{half(darkColors)}</>}
      </View>
      <Text variant="caption" color={selected ? "primary" : "muted"}>{label}</Text>
    </PressableScale>
  );
}
