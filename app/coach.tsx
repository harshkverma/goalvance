import { env } from "@/lib/env";
import type { ComponentRef } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, FadeInUp, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { useChatHistory, useClearChat, useSendMessage } from "@/api/coach";
import { useCredits } from "@/api/account";
import { useGoals } from "@/api/goals";
import { useIsPlus } from "@/api/plan";
import { ApiError } from "@/lib/supabase";
import { CreditPill } from "@/components/CreditPill";
import { GoalIcon } from "@/components/GoalIcon";
import { VoiceMode } from "@/components/VoiceMode";
import { Chip, IconButton, PressableScale, Text } from "@/components/ui";
import type { ChatMessage, Goal } from "@/types/models";

/** Rotating input placeholders that show what a good prompt looks like. */
export const EXAMPLE_PROMPTS = [
  "I want to buy a car by next summer",
  "Help me save $5,000 for a trip to Japan",
  "I want to run a 10k in 3 months",
  "I meditated 15 minutes today",
  "Help me read 20 books this year",
  "How close am I to my next milestone?",
  "I want to code on my side project every day",
];

const SUGGESTIONS = [
  { icon: "🚗", text: "I want to buy a car" },
  { icon: "🏡", text: "I want to save for a down payment on a home" },
  { icon: "🏋️", text: "Help me go to the gym 3 times a week" },
  { icon: "🧘", text: "I'd like to start meditating daily" },
  { icon: "💻", text: "I want to code on my side project every day" },
  { icon: "🏃", text: "Train me to run a 10k" },

];

export default function Coach() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const isPlus = useIsPlus();
  const history = useChatHistory();
  const send = useSendMessage();
  const clear = useClearChat();
  const { data: credits } = useCredits();
  const dailyMode = !env.enablePurchases || credits?.allowance_period === "daily";
  const exhaustedMessage = dailyMode
    ? "You have used all of today's AI credits. They renew automatically each day."
    : "You are out of AI messages this month.";
  const { data: goals } = useGoals();
  const [text, setText] = useState(prompt ?? "");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [exampleIx, setExampleIx] = useState(0);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (text || focused) return;
    const id = setInterval(() => setExampleIx((i) => (i + 1) % EXAMPLE_PROMPTS.length), 3500);
    return () => clearInterval(id);
  }, [text, focused]);

  const sendVoice = async (msg: string) => {
    // The server checks the current UTC day; never block a fresh day with stale cached credits.
    try {
      return (await send.mutateAsync(msg)).reply;
    } catch (e) {
      if (e instanceof ApiError && e.code === "insufficient_credits") throw new Error(exhaustedMessage);
      if (e instanceof ApiError && e.code === "ai_paused") throw new Error("Your coach is taking a short break. Please try again later.");
      throw new Error("Couldn't reach your coach. Tap to try again.");
    }
  };
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const messages = useMemo(() => history.data?.pages.flat() ?? [], [history.data]);
  const goalsById = useMemo(() => new Map((goals ?? []).map((g) => [g.id, g])), [goals]);

  const submit = (value = text) => {
    const msg = value.trim();
    if (!msg || send.isPending) return;
    // Let the server enforce the current allowance, including when midnight has passed.
    setText("");
    send.mutate(msg, {
      onError: (e) => {
        setText(msg);
        if (__DEV__) console.warn("Coach request failed:", e instanceof ApiError ? `${e.status} ${e.code}` : (e as Error).message);
        if (e instanceof ApiError && e.code === "insufficient_credits") outOfCredits();
        else if (e instanceof ApiError && e.code === "rate_limited") Alert.alert("Slow down a little", "Give it a few seconds and try again.");
        else if (e instanceof ApiError && e.code === "ai_paused") Alert.alert("Your coach is taking a short break", "AI is temporarily paused. Your goals and tracking work as normal. Please try again later.");
        else Alert.alert("Coach is unavailable", "Please try again in a moment. Check your credit balance before retrying.");
      },
    });
  };

  const outOfCredits = () => {
    if (dailyMode) {
      const adsLeft = credits?.ads_left_today ?? 0;
      Alert.alert("Daily AI limit reached", exhaustedMessage + " You can still create and track goals manually.",
        adsLeft > 0
          ? [{ text: "Not now", style: "cancel" }, { text: `Watch an ad (+${credits?.ad_reward ?? 3})`, onPress: () => router.push("/store") }]
          : [{ text: "OK" }]);
      return;
    }
    Alert.alert("You're out of AI messages",
      !env.enablePurchases
        ? exhaustedMessage
        : isPlus
        ? "You've used this month's Plus allowance. Grab a credit pack to keep chatting — your allowance refills on the 1st."
        : `Free includes ${credits?.free_monthly ?? 10} messages a month. Goalvance Plus gives you 300, or watch a short ad for more.`,
      [
        { text: "Not now", style: "cancel" },
        { text: env.enablePurchases && isPlus ? "Get credits" : "Get more free", onPress: () => router.push("/store") },
        ...(!env.enablePurchases || isPlus ? [] : [{ text: "Try Plus", onPress: () => router.push({ pathname: "/subscription", params: { reason: "credits" } }) }]),
      ]);
  };

  const confirmClear = () =>
    Alert.alert("Clear conversation?", "Your goals and progress stay. Only the chat history is removed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: () => clear.mutate() },
    ]);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, gap: 12 }}>
        <IconButton icon="chevron-down" label="Close coach" onPress={() => router.back()} size={36} />
        <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.colors.primary, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="sparkles" size={20} color="#FFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="headline">Goalvance Coach</Text>
          <Text variant="caption" color="muted">{send.isPending ? "Thinking…" : "Plans, tracking & motivation"}</Text>
        </View>
        <CreditPill />
        {messages.length > 0 && <IconButton icon="ellipsis-horizontal" label="Conversation options" onPress={confirmClear} size={36} />}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
        {history.isLoading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={t.colors.primary} /></View>
        ) : messages.length === 0 ? (
          <Welcome onPick={(s) => submit(s)} onVoice={() => setVoiceOpen(true)} />
        ) : (
          <FlatList
            inverted
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            onEndReached={() => history.hasNextPage && history.fetchNextPage()}
            ListHeaderComponent={send.isPending ? <TypingBubble /> : undefined}
            renderItem={({ item }) => <Bubble message={item} goalsById={goalsById} />}
            keyboardDismissMode="interactive"
          />
        )}

        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: t.colors.background }}>
          <View style={{
            flexDirection: "row", alignItems: "flex-end", gap: 8, backgroundColor: t.colors.surface, borderRadius: 26,
            paddingLeft: 18, paddingRight: 6, paddingVertical: 6, borderWidth: 1, borderColor: t.colors.border,
          }}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              placeholder={`Try: “${EXAMPLE_PROMPTS[exampleIx]}”`}
              onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
              placeholderTextColor={t.colors.textSubtle}
              multiline
              maxLength={2000}
              style={[t.typography.body, { flex: 1, color: t.colors.text, maxHeight: 120, paddingVertical: 10 }]}
              accessibilityLabel="Message your coach"
            />
            {text.trim() ? (
              <PressableScale onPress={() => submit()} disabled={send.isPending} accessibilityRole="button" accessibilityLabel="Send"
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.primary }}>
                <Ionicons name="arrow-up" size={20} color="#FFF" />
              </PressableScale>
            ) : (
              <PressableScale onPress={() => setVoiceOpen(true)} accessibilityRole="button" accessibilityLabel="Talk to your coach by voice"
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.primarySoft }}>
                <Ionicons name="mic" size={20} color={t.colors.primary} />
              </PressableScale>
            )}
          </View>
          <Text variant="micro" color="subtle" align="center" style={{ marginTop: 6 }}>
            {dailyMode ? `${credits?.total ?? "–"} / ${credits?.free_daily ?? 10} credits left today` : `${credits?.total ?? "–"} messages left · ${isPlus ? "Goalvance Plus" : "Free plan"}`}
          </Text>
        </View>
      </KeyboardAvoidingView>
      <VoiceMode visible={voiceOpen} onClose={() => setVoiceOpen(false)} onSend={sendVoice} />
    </SafeAreaView>
  );
}

function Welcome({ onPick, onVoice }: { onPick: (s: string) => void; onVoice: () => void }) {
  return (
    <Animated.ScrollView entering={FadeIn} contentContainerStyle={{ padding: 20, gap: 18, flexGrow: 1, justifyContent: "flex-end" }}>
      <View style={{ gap: 8 }}>
        <Text variant="title">Hi! What would you like to work on?</Text>
        <Text color="muted">
          Tell me what you want in your own words, even something short like “I want to buy a car”. I'll ask a couple of
          quick questions (what exactly, and by when), then build your goal and plan. Later, just tell me “I meditated 15 minutes”
          to log progress.
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {SUGGESTIONS.map((s) => <Chip key={s.text} icon={s.icon} label={s.text} onPress={() => onPick(s.text)} />)}
      </View>
      <Chip icon="mic" label="Prefer talking? Use voice mode" onPress={onVoice} />
    </Animated.ScrollView>
  );
}

function Bubble({ message, goalsById }: { message: ChatMessage; goalsById: Map<string, Goal> }) {
  const t = useTheme();
  const mine = message.role === "user";
  const actions = message.meta?.actions ?? [];
  return (
    <Animated.View entering={FadeInUp.duration(250)} style={{ alignItems: mine ? "flex-end" : "flex-start", gap: 6 }}>
      <View style={{
        maxWidth: "85%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20,
        borderBottomRightRadius: mine ? 6 : 20, borderBottomLeftRadius: mine ? 20 : 6,
        backgroundColor: mine ? t.colors.bubbleUser : t.colors.bubbleAssistant,
        opacity: message.pending ? 0.7 : 1,
        ...(mine ? {} : t.shadow),
      }}>
        <Text color={mine ? t.colors.bubbleUserText : "text"} selectable>{message.content}</Text>
      </View>
      {actions.map((a, i) => {
        const goal = a.goal_id ? goalsById.get(a.goal_id) : undefined;
        if (!goal) return null;
        const label = { goal_created: "Goal created", goal_updated: "Goal updated", progress_logged: "Progress logged" }[a.type] ?? "Updated";
        return (
          <PressableScale key={i} onPress={() => router.push(`/goal/${goal.id}`)}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, paddingRight: 14, borderRadius: 16,
              backgroundColor: t.colors.primarySoft, maxWidth: "85%" }}>
            <GoalIcon goal={goal} size={32} />
            <View style={{ flexShrink: 1 }}>
              <Text variant="micro" color="primary">{label.toUpperCase()}</Text>
              <Text variant="bodyStrong" numberOfLines={1}>{goal.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={t.colors.primary} />
          </PressableScale>
        );
      })}
    </Animated.View>
  );
}

function TypingBubble() {
  const t = useTheme();
  return (
    <View style={{ alignSelf: "flex-start", flexDirection: "row", gap: 5, padding: 14, borderRadius: 20,
      borderBottomLeftRadius: 6, backgroundColor: t.colors.bubbleAssistant, marginBottom: 10 }}>
      {[0, 1, 2].map((i) => <Dot key={i} delay={i * 160} />)}
    </View>
  );
}

function Dot({ delay }: { delay: number }) {
  const t = useTheme();
  const o = useSharedValue(0.3);
  useEffect(() => {
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 350 }), withTiming(0.3, { duration: 350 })), -1));
  }, []);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.colors.textMuted }, a]} />;
}
