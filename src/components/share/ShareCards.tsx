import type { ComponentRef } from "react";
// Story-format (9:16) share cards. Rendered at 360x640 and captured at 1080x1920.
// Designed to stop the scroll: deep gradient, glow, glass panels, a huge number,
// and a QR footer so anyone who sees it can install Goalvance in one scan.
import { forwardRef, type ReactNode } from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import QRCode from "react-native-qrcode-svg";
import { Ionicons } from "@expo/vector-icons";
import { tierColors } from "@/theme/tokens";
import { env } from "@/lib/env";
import type { BadgeTier } from "@/types/models";
import { BadgeMedal } from "../BadgeMedal";
import { Text } from "../ui";

export const CARD_W = 360;
export const CARD_H = 640;

export type ShareTheme = { key: string; name: string; bg: [string, string, string]; glow: string; accent: string };
export const SHARE_THEMES: ShareTheme[] = [
  { key: "midnight", name: "Midnight", bg: ["#06061A", "#17124A", "#4338CA"], glow: "#7C6CFF", accent: "#B4A9FF" },
  { key: "sunset", name: "Sunset", bg: ["#1A0510", "#6D1838", "#F2643A"], glow: "#FF8A5B", accent: "#FFC9A8" },
  { key: "aurora", name: "Aurora", bg: ["#021216", "#0A3F42", "#11A386"], glow: "#34F5C5", accent: "#A8FFE9" },
  { key: "candy", name: "Candy", bg: ["#16061F", "#5B1A7A", "#E2459E"], glow: "#FF7AD9", accent: "#FFC2EE" },
  { key: "mono", name: "Mono", bg: ["#050505", "#161616", "#2E2E2E"], glow: "#FFFFFF", accent: "#E6E6E6" },
];

type GoalVisual = { emoji: string | null; image_url: string | null };

// ---------------------------------------------------------------------------
// Frame shared by all cards
// ---------------------------------------------------------------------------
function Frame({ theme, children, glowAt = 0.38, decor }: { theme: ShareTheme; children: ReactNode; glowAt?: number; decor?: ReactNode }) {
  return (
    <View style={{ width: CARD_W, height: CARD_H, borderRadius: 36, overflow: "hidden", backgroundColor: theme.bg[0] }}>
      <LinearGradient colors={theme.bg} locations={[0, 0.55, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }}
        style={{ position: "absolute", inset: 0 }} />
      {/* soft glows */}
      <View style={{ position: "absolute", width: 420, height: 420, borderRadius: 210, left: -30, top: CARD_H * glowAt - 210,
        backgroundColor: theme.glow, opacity: 0.22 }} />
      <View style={{ position: "absolute", width: 260, height: 260, borderRadius: 130, right: -110, top: -80,
        backgroundColor: theme.accent, opacity: 0.12 }} />
      <View style={{ position: "absolute", width: 220, height: 220, borderRadius: 110, left: -120, bottom: 40,
        backgroundColor: theme.glow, opacity: 0.1 }} />
      {/* dot grid texture */}
      <View style={{ position: "absolute", inset: 0, flexDirection: "row", flexWrap: "wrap", padding: 10, opacity: 0.08 }}>
        {Array.from({ length: 180 }, (_, i) => (
          <View key={i} style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: "#FFFFFF" }} />
          </View>
        ))}
      </View>
      {decor}
      <View style={{ flex: 1, paddingHorizontal: 26, paddingTop: 26, paddingBottom: 22 }}>
        <Brand />
        <View style={{ flex: 1, justifyContent: "center" }}>{children}</View>
        <Footer theme={theme} />
      </View>
    </View>
  );
}

function Brand() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2.5, height: 18 }}>
        <View style={{ width: 5, height: 8, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.55)" }} />
        <View style={{ width: 5, height: 13, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.8)" }} />
        <View style={{ width: 5, height: 18, borderRadius: 3, backgroundColor: "#FFFFFF" }} />
      </View>
      <Text variant="bodyStrong" color="white" style={{ letterSpacing: 2.5, fontSize: 14 }}>GOALVANCE</Text>
    </View>
  );
}

function Footer({ theme }: { theme: ShareTheme }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 22,
      backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" }}>
      <View style={{ padding: 5, borderRadius: 10, backgroundColor: "#FFFFFF" }}>
        <QRCode value={env.shareUrl} size={54} color="#0A0A14" backgroundColor="#FFFFFF" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" color="white" style={{ fontSize: 14 }}>Build habits with an AI coach</Text>
        <Text variant="caption" color={theme.accent} style={{ fontSize: 11.5 }}>Scan to get Goalvance · free on iOS & Android</Text>
      </View>
    </View>
  );
}

function Pill({ label, theme }: { label: string; theme: ShareTheme }) {
  return (
    <View style={{ alignSelf: "center", paddingHorizontal: 14, height: 28, borderRadius: 14, justifyContent: "center",
      backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" }}>
      <Text variant="micro" color={theme.accent} style={{ letterSpacing: 2.2 }}>{label}</Text>
    </View>
  );
}

function GoalBubble({ goal, size, theme }: { goal: GoalVisual; size: number; theme: ShareTheme }) {
  return (
    <View style={{ alignSelf: "center", width: size + 16, height: size + 16, borderRadius: (size + 16) / 2, padding: 8,
      backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)",
      shadowColor: theme.glow, shadowOpacity: 0.8, shadowRadius: 30, shadowOffset: { width: 0, height: 0 } }}>
      {goal.image_url
        ? <Image source={{ uri: goal.image_url }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />
        : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.66 }}>{goal.emoji ?? "🎯"}</Text>
          </View>}
    </View>
  );
}

function Stat({ value, label, theme }: { value: string; label: string; theme: ShareTheme }) {
  return (
    <View style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.07)",
      borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
      <Text variant="headline" color="white" numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text variant="micro" color={theme.accent} style={{ letterSpacing: 1 }}>{label.toUpperCase()}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
export type StreakCardProps = {
  theme: ShareTheme; goal: GoalVisual & { title: string }; streak: number; best: number;
  unit: "day" | "week" | "month"; grid: boolean[]; userName?: string | null;
};

export const StreakShareCard = forwardRef<ComponentRef<typeof View>, StreakCardProps>(function StreakShareCard(p, ref) {
  return (
    <View ref={ref} collapsable={false}>
      <Frame theme={p.theme} glowAt={0.42}>
        <View style={{ alignItems: "center", gap: 10 }}>
          <GoalBubble goal={p.goal} size={64} theme={p.theme} />
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
            <Text color="white" style={{ fontFamily: "Inter_800ExtraBold", fontSize: p.streak >= 1000 ? 104 : 136, lineHeight: 150, letterSpacing: -6,
              textShadowColor: p.theme.glow, textShadowRadius: 30 }}>{p.streak}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: -14 }}>
            <Ionicons name="flame" size={20} color="#FFB547" />
            <Text variant="headline" color="white" style={{ letterSpacing: 3 }}>{p.unit.toUpperCase()} STREAK</Text>
          </View>
          <Text variant="title" color="white" align="center" numberOfLines={2} style={{ marginTop: 6, fontSize: 22 }}>{p.goal.title}</Text>
          {/* last 28 periods */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", width: 7 * 22, gap: 4, marginTop: 10 }}>
            {p.grid.slice(-28).map((on, i) => (
              <View key={i} style={{ width: 18, height: 18, borderRadius: 6,
                backgroundColor: on ? p.theme.accent : "rgba(255,255,255,0.1)", opacity: on ? 0.95 : 1 }} />
            ))}
          </View>
          <Text variant="caption" color="rgba(255,255,255,0.7)" style={{ marginTop: 6 }}>
            {p.userName ? `${p.userName.split(" ")[0]} · ` : ""}Best {p.best} {p.unit}{p.best === 1 ? "" : "s"}
          </Text>
        </View>
      </Frame>
    </View>
  );
});

export type CompletedCardProps = {
  theme: ShareTheme; goal: GoalVisual & { title: string }; headline: string; duration: string | null;
  checkIns: number; bestStreak: number; userName?: string | null;
};

// Confetti lives in the background along the left/right edges so it never covers text.
const CONFETTI = Array.from({ length: 24 }, (_, i) => ({
  // Stays inside the 26px side margins, where no text or panel ever sits.
  x: i % 2 === 0 ? 3 + ((i * 37) % 13) : CARD_W - 20 + ((i * 29) % 12),
  y: 70 + ((i * 53) % 430), r: (i * 47) % 360, w: 5 + (i % 3) * 2, c: i % 4,
}));

export const CompletedShareCard = forwardRef<ComponentRef<typeof View>, CompletedCardProps>(function CompletedShareCard(p, ref) {
  const colors = [p.theme.accent, "#FFD66B", "#FFFFFF", p.theme.glow];
  return (
    <View ref={ref} collapsable={false}>
      <Frame theme={p.theme} glowAt={0.36} decor={CONFETTI.map((c, i) => (
        <View key={i} style={{ position: "absolute", left: c.x, top: c.y, width: c.w, height: c.w * 2.2, borderRadius: 2,
          backgroundColor: colors[c.c], opacity: 0.7, transform: [{ rotate: `${c.r}deg` }] }} />
      ))}>
        <View style={{ alignItems: "center", gap: 12 }}>
          <Pill label="GOAL ACHIEVED" theme={p.theme} />
          <View style={{ marginTop: 8 }}>
            <GoalBubble goal={p.goal} size={96} theme={p.theme} />
            <View style={{ position: "absolute", right: 0, bottom: 0, width: 38, height: 38, borderRadius: 19, backgroundColor: "#22C55E",
              alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: p.theme.bg[1] }}>
              <Ionicons name="checkmark" size={22} color="#FFFFFF" />
            </View>
          </View>
          <Text variant="display" color="white" align="center" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}
            style={{ fontSize: 32, lineHeight: 38, marginTop: 6, paddingHorizontal: 10 }}>
            {p.goal.title}
          </Text>
          <Text variant="headline" color={p.theme.accent} align="center">{p.headline}</Text>
          <View style={{ flexDirection: "row", gap: 8, alignSelf: "stretch", marginTop: 10 }}>
            {p.duration && <Stat value={p.duration} label="Time" theme={p.theme} />}
            <Stat value={String(p.checkIns)} label="Check-ins" theme={p.theme} />
            {p.bestStreak > 0 && <Stat value={String(p.bestStreak)} label="Best streak" theme={p.theme} />}
          </View>
          {p.userName && <Text variant="caption" color="rgba(255,255,255,0.7)">by {p.userName}</Text>}
        </View>
      </Frame>
    </View>
  );
});

export type BadgeCardProps = {
  theme: ShareTheme; name: string; description: string; tier: BadgeTier; icon: string; goalTitle?: string | null; userName?: string | null;
};

export const BadgeShareCard = forwardRef<ComponentRef<typeof View>, BadgeCardProps>(function BadgeShareCard(p, ref) {
  const [a] = tierColors[p.tier];
  return (
    <View ref={ref} collapsable={false}>
      <Frame theme={p.theme} glowAt={0.4}>
        <View style={{ alignItems: "center", gap: 14 }}>
          <Pill label={`${p.tier.toUpperCase()} BADGE UNLOCKED`} theme={p.theme} />
          <View style={{ marginVertical: 10, shadowColor: a, shadowOpacity: 0.9, shadowRadius: 50, shadowOffset: { width: 0, height: 0 } }}>
            <BadgeMedal tier={p.tier} icon={p.icon} size={176} />
          </View>
          <Text variant="display" color="white" align="center" style={{ fontSize: 36, lineHeight: 42 }}>{p.name}</Text>
          <Text variant="headline" color={p.theme.accent} align="center">{p.description}</Text>
          {p.goalTitle && <Text variant="body" color="rgba(255,255,255,0.75)" align="center" numberOfLines={2}>{p.goalTitle}</Text>}
          {p.userName && <Text variant="caption" color="rgba(255,255,255,0.6)">{p.userName.split(" ")[0]} earned this on Goalvance</Text>}
        </View>
      </Frame>
    </View>
  );
});

export type MilestoneCardProps = {
  theme: ShareTheme; goal: GoalVisual & { title: string }; title: string; index: number; total: number;
  reward: string | null; target: string; userName?: string | null;
};

export const MilestoneShareCard = forwardRef<ComponentRef<typeof View>, MilestoneCardProps>(function MilestoneShareCard(p, ref) {
  return (
    <View ref={ref} collapsable={false}>
      <Frame theme={p.theme} glowAt={0.4}>
        <View style={{ alignItems: "center", gap: 12 }}>
          <Pill label={`MILESTONE ${p.index} OF ${p.total}`} theme={p.theme} />
          <View style={{ marginTop: 8 }}>
            <View style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center",
              borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", shadowColor: p.theme.glow, shadowOpacity: 0.9, shadowRadius: 36, shadowOffset: { width: 0, height: 0 } }}>
              <Ionicons name={p.index === p.total ? "trophy" : "flag"} size={52} color="#FFD66B" />
            </View>
            <View style={{ position: "absolute", right: -6, bottom: -6 }}>
              <GoalBubble goal={p.goal} size={34} theme={p.theme} />
            </View>
          </View>
          <Text variant="display" color="white" align="center" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}
            style={{ fontSize: 32, lineHeight: 38, marginTop: 6, paddingHorizontal: 10 }}>{p.title}</Text>
          <Text variant="headline" color={p.theme.accent} align="center" numberOfLines={2}>{p.goal.title}</Text>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
            {Array.from({ length: p.total }, (_, i) => (
              <View key={i} style={{ width: i < p.index ? 26 : 10, height: 10, borderRadius: 5,
                backgroundColor: i < p.index ? "#FFD66B" : "rgba(255,255,255,0.18)" }} />
            ))}
          </View>
          {p.reward && (
            <View style={{ marginTop: 10, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)",
              borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" }}>
              <Text variant="bodyStrong" color="white" align="center">🎁 Reward unlocked: {p.reward}</Text>
            </View>
          )}
          {p.userName && <Text variant="caption" color="rgba(255,255,255,0.65)">{p.userName.split(" ")[0]} is crushing it on Goalvance</Text>}
        </View>
      </Frame>
    </View>
  );
});
