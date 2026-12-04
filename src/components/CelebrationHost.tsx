// Global celebration modal: milestones (with their reward and what's next) and badges.
import { useEffect, useMemo, useState } from "react";
import { Modal, View, useWindowDimensions } from "react-native";
import { router, usePathname } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, ZoomIn,
} from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { tierColors } from "@/theme/tokens";
import { useCelebrations, type Celebration } from "@/stores/celebrations";
import { useMyBadges } from "@/api/account";
import { maybeAskForReview } from "@/lib/review";
import { haptics } from "@/lib/haptics";
import { fmtDate } from "@/domain/whatwhen";
import { BadgeMedal } from "./BadgeMedal";
import { GoalIcon } from "./GoalIcon";
import { Button, Text } from "./ui";

export function CelebrationHost() {
  const t = useTheme();
  const item = useCelebrations((s) => s.queue[0]);
  const shift = useCelebrations((s) => s.shift);
  const { data: myBadges = [] } = useMyBadges();

  // iOS can't present this Modal over a sheet that is being dismissed: the modal is lost and an
  // invisible window keeps swallowing touches (the "app freezes after logging" bug). So never show it
  // on screens that close themselves after saving, and wait for any screen transition to finish.
  const pathname = usePathname();
  const blocked = /^\/(log\/|goal\/new)/.test(pathname);
  const [settled, setSettled] = useState(true);
  useEffect(() => {
    setSettled(false);
    const id = setTimeout(() => setSettled(true), 650);
    return () => clearTimeout(id);
  }, [pathname]);

  const key = item ? (item.kind === "badge" ? `b:${item.code}:${item.goal_id}` : `m:${item.milestone.id}`) : null;
  const showing = !!item && !blocked && settled;
  useEffect(() => { if (showing) haptics.success(); }, [key, showing]);
  if (!item || !showing) return null;

  const done = () => {
    const wasLast = useCelebrations.getState().queue.length <= 1;
    shift();
    if (wasLast) setTimeout(() => maybeAskForReview(myBadges.length).catch(() => {}), 700);
  };
  const share = () => {
    const it = item;
    done();
    // Let this Modal finish closing before presenting the share screen (iOS can't present two at once).
    setTimeout(() => {
      if (it.kind === "badge") router.push({ pathname: "/share", params: { type: "badge", code: it.code, goalId: it.goal_id ?? "" } });
      else router.push({ pathname: "/share", params: { type: "milestone", goalId: it.goal.id, milestoneId: it.milestone.id } });
    }, 400);
  };

  const confetti = item.kind === "badge" ? [...tierColors[item.tier], t.colors.primary, t.colors.flame] : ["#FFD66B", "#FF7A45", t.colors.primary, "#22C55E"];

  return (
    <Modal transparent animationType="fade" visible onRequestClose={done} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: t.colors.overlay, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Confetti colors={confetti} />
        <Animated.View key={key} entering={ZoomIn.springify().damping(14)}
          style={{ width: "100%", backgroundColor: t.colors.elevated, borderRadius: 32, padding: 24, alignItems: "center", gap: 12 }}>
          {item.kind === "milestone" ? <MilestoneBody item={item} /> : <BadgeBody item={item} />}
          <View style={{ width: "100%", gap: 10, marginTop: 10 }}>
            <Button title="Share" icon="share-social" size="lg" onPress={share} />
            <Button title={item.kind === "milestone" && item.next ? "On to the next one" : "Keep going"} variant="ghost" onPress={done} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function MilestoneBody({ item }: { item: Extract<Celebration, { kind: "milestone" }> }) {
  const t = useTheme();
  const m = item.milestone;
  const finished = item.goal.status === "completed";
  return (
    <>
      <Pulse>
        <View>
          <LinearGradient colors={["#FFC56B", "#FF7A45"]} style={{ width: 112, height: 112, borderRadius: 56, alignItems: "center", justifyContent: "center",
            borderWidth: 5, borderColor: "rgba(255,255,255,0.6)" }}>
            <Ionicons name={finished ? "trophy" : "flag"} size={50} color="#FFFFFF" />
          </LinearGradient>
          <View style={{ position: "absolute", right: -6, bottom: -6 }}><GoalIcon goal={item.goal} size={42} radius={21} /></View>
        </View>
      </Pulse>
      <Text variant="micro" color="flame" style={{ marginTop: 8, letterSpacing: 1.5 }}>
        {finished ? "GOAL COMPLETE" : `MILESTONE ${m.index} OF ${m.total}`}
      </Text>
      <Text variant="title" align="center">{m.title}</Text>
      <Text color="muted" align="center" numberOfLines={2}>{item.goal.title}</Text>

      {/* progress dots */}
      <View style={{ flexDirection: "row", gap: 6, marginTop: 2 }}>
        {Array.from({ length: m.total }, (_, i) => (
          <View key={i} style={{ width: i < m.index ? 22 : 8, height: 8, borderRadius: 4,
            backgroundColor: i < m.index ? t.colors.flame : t.colors.track }} />
        ))}
      </View>

      {(m.reward || m.credits_awarded > 0) && (
        <Animated.View entering={FadeInDown.delay(250)} style={{ alignSelf: "stretch", padding: 14, borderRadius: 18, backgroundColor: t.colors.flameSoft, gap: 6 }}>
          <Text variant="micro" color="flame">YOUR REWARD</Text>
          {m.reward && <Text variant="headline">🎁 {m.reward}</Text>}
          {m.reward && <Text variant="caption" color="muted">You earned it. Go enjoy it!</Text>}
          {m.credits_awarded > 0 && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="sparkles" size={15} color={t.colors.primary} />
              <Text variant="caption" color="primary">+{m.credits_awarded} bonus AI credit{m.credits_awarded === 1 ? "" : "s"}</Text>
            </View>
          )}
        </Animated.View>
      )}

      {item.next && !finished && (
        <Animated.View entering={FadeInDown.delay(400)} style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10,
          padding: 12, borderRadius: 16, backgroundColor: t.colors.surfaceAlt }}>
          <Ionicons name="arrow-forward-circle" size={22} color={t.colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="muted">Next milestone{item.next.due_date ? ` · by ${fmtDate(item.next.due_date, false)}` : ""}</Text>
            <Text variant="bodyStrong" numberOfLines={1}>{item.next.title}</Text>
          </View>
          {item.next.reward && <Text variant="caption" color="flame" numberOfLines={1} style={{ maxWidth: 110 }}>🎁 {item.next.reward}</Text>}
        </Animated.View>
      )}
    </>
  );
}

function BadgeBody({ item }: { item: Extract<Celebration, { kind: "badge" }> }) {
  return (
    <>
      <Pulse><BadgeMedal tier={item.tier} icon={item.icon} size={120} /></Pulse>
      <Text variant="micro" color="primary" style={{ marginTop: 8, letterSpacing: 1.5 }}>NEW BADGE</Text>
      <Text variant="title" align="center">{item.name}</Text>
      <Text color="muted" align="center">{item.description}{item.goal_title ? ` · ${item.goal_title}` : ""}</Text>
    </>
  );
}

function Pulse({ children }: { children: React.ReactNode }) {
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = withRepeat(withSequence(withTiming(1.06, { duration: 900 }), withTiming(1, { duration: 900 })), -1);
  }, []);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={a}>{children}</Animated.View>;
}

function Confetti({ colors }: { colors: string[] }) {
  const { width, height } = useWindowDimensions();
  const pieces = useMemo(() => Array.from({ length: 40 }, (_, i) => ({
    x: Math.random() * width, delay: Math.random() * 400, size: 6 + Math.random() * 6,
    color: colors[i % colors.length]!, drift: (Math.random() - 0.5) * 120, spin: Math.random() * 720,
  })), [width]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
      {pieces.map((p, i) => <Piece key={i} {...p} fall={height + 40} />)}
    </View>
  );
}

function Piece({ x, delay, size, color, drift, spin, fall }:
  { x: number; delay: number; size: number; color: string; drift: number; spin: number; fall: number }) {
  const y = useSharedValue(-40);
  useEffect(() => {
    y.value = withDelay(delay, withTiming(fall, { duration: 2200 + Math.random() * 800, easing: Easing.in(Easing.quad) }));
  }, []);
  const a = useAnimatedStyle(() => {
    const p = (y.value + 40) / (fall + 40);
    return { transform: [{ translateY: y.value }, { translateX: drift * p }, { rotate: `${spin * p}deg` }] };
  });
  return <Animated.View entering={FadeIn}
    style={[{ position: "absolute", left: x, top: 0, width: size, height: size * 1.6, borderRadius: 2, backgroundColor: color }, a]} />;
}

