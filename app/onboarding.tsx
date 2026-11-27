// First-run onboarding (after sign-in): name → interests → reminders → first plan.
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInRight, FadeOutLeft } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { useProfile, useUpdateProfile } from "@/api/account";
import { ensureNotificationPermission } from "@/lib/notifications";
import { usePrefs } from "@/stores/prefs";
import { INTERESTS } from "@/domain/interests";
import { Button, Chip, Text, TextField } from "@/components/ui";
import { ReminderPicker } from "@/components/ReminderPicker";
import { ScrollView } from "react-native";

const STARTERS: Record<string, string> = {
  fitness: "Help me build a gym habit, 3 times a week",
  mindfulness: "I want to start meditating daily",
  health: "Help me sleep 8 hours and walk 8,000 steps a day",
  learning: "I want to learn a new language with 15 minutes a day",
  career: "Help me make steady progress on my career goals",
  coding: "I want to code on my side project every day",
  money: "I want to save for a down payment on a home",
  creative: "Help me make time for a creative hobby each week",
  relationships: "Help me stay in touch with friends and family",
};

export default function Onboarding() {
  const t = useTheme();
  const { data: profile } = useProfile();
  const update = useUpdateProfile();
  const setReminders = usePrefs((s) => s.setRemindersEnabled);
  const prefs = usePrefs();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile?.display_name ?? "");
  const [interests, setInterests] = useState<string[]>([]);

  const finish = async (then: "coach" | "template" | "home") => {
    await update.mutateAsync({ display_name: name.trim() || profile?.display_name || null, interests, onboarded: true });
    router.replace("/");
    if (then === "coach") router.push({ pathname: "/coach", params: { prompt: STARTERS[interests[0] ?? ""] ?? "" } });
    if (then === "template") router.push("/goal/new");
  };

  const steps = [
    <Step key="name" icon="hand-left" title="Welcome to Goalvance" body="Let's set things up in under a minute. What should we call you?">
      <TextField value={name} onChangeText={setName} placeholder="Your name" autoFocus maxLength={60} autoCapitalize="words" />
      <Button title="Continue" size="lg" onPress={() => setStep(1)} disabled={!name.trim()} />
    </Step>,
    <Step key="interests" icon="compass" title="What do you want to improve?" body="Pick a few. Your coach uses this to tailor plans.">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {INTERESTS.map((i) => {
          const on = interests.includes(i.key);
          return <Chip key={i.key} label={i.label} icon={i.emoji} selected={on}
            onPress={() => setInterests((c) => on ? c.filter((x) => x !== i.key) : [...c, i.key])} />;
        })}
      </View>
      <Button title="Continue" size="lg" onPress={() => setStep(2)} disabled={!interests.length} />
    </Step>,
    <Step key="reminders" icon="notifications" title="How often should we check in?"
      body="Some people love a daily nudge, others don't. Pick what works for you. You can change it anytime in Settings.">
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
        <ReminderPicker frequency={prefs.checkInFrequency} days={prefs.checkInDays} time={prefs.dailyCheckInTime}
          onFrequency={prefs.setCheckInFrequency} onDays={prefs.setCheckInDays} onTime={prefs.setDailyCheckInTime} />
      </ScrollView>
      <Button title="Continue" size="lg" onPress={async () => {
        const ok = prefs.checkInFrequency === "off" ? false : await ensureNotificationPermission();
        if (!ok && prefs.checkInFrequency !== "off") prefs.setCheckInFrequency("off");
        setReminders(ok);
        setStep(3);
      }} />
    </Step>,
    <Step key="plan" icon="sparkles" title="Create your first plan" body="Tell your AI coach a goal in your own words. It builds the plan, you track the progress.">
      <Button title="Plan with my AI coach" size="lg" icon="sparkles" loading={update.isPending} onPress={() => finish("coach")} />
      <Button title="Pick a template instead" variant="secondary" onPress={() => finish("template")} />
      <Button title="Explore first" variant="ghost" onPress={() => finish("home")} />
    </Step>,
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background, padding: 24 }}>
      <View style={{ flexDirection: "row", gap: 6, marginBottom: 24 }}>
        {steps.map((_, i) => (
          <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? t.colors.primary : t.colors.track }} />
        ))}
      </View>
      <Animated.View key={step} entering={FadeInRight.duration(280)} exiting={FadeOutLeft.duration(180)} style={{ flex: 1 }}>
        {steps[step]}
      </Animated.View>
    </SafeAreaView>
  );
}

function Step({ icon, title, body, children }: { icon: any; title: string; body: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 18 }}>
      <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: t.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={30} color={t.colors.primary} />
      </View>
      <Text variant="display" style={{ fontSize: 30, lineHeight: 36 }}>{title}</Text>
      <Text color="muted">{body}</Text>
      <View style={{ gap: 12, marginTop: 8 }}>{children}</View>
    </View>
  );
}
