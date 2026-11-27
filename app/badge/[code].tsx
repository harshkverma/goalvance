import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useBadgeDefinitions, useMyBadges } from "@/api/account";
import { BadgeMedal } from "@/components/BadgeMedal";
import { Button, Card, IconButton, Screen, Text } from "@/components/ui";

export default function BadgeDetail() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { data: defs = [] } = useBadgeDefinitions();
  const { data: mine = [] } = useMyBadges();

  const def = defs.find((d) => d.code === code);
  const earned = mine.filter((b) => b.badge_code === code);
  if (!def) return null;

  const latest = earned[0];
  return (
    <Screen edges={["top", "bottom"]} contentStyle={{ alignItems: "stretch" }}>
      <View style={{ alignItems: "flex-end" }}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
      </View>

      <View style={{ alignItems: "center", gap: 12, paddingVertical: 12 }}>
        <BadgeMedal tier={def.tier} icon={def.icon} size={150} locked={!latest} />
        <Text variant="micro" color="primary" style={{ letterSpacing: 1.5, marginTop: 8 }}>{def.tier.toUpperCase()}</Text>
        <Text variant="title" align="center">{def.name}</Text>
        <Text color="muted" align="center">{def.description}</Text>
      </View>

      {latest ? (
        <>
          <Card style={{ gap: 10 }}>
            <Text variant="headline">Earned {earned.length > 1 ? `${earned.length} times` : ""}</Text>
            {earned.map((b) => (
              <View key={b.id} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text color="muted" numberOfLines={1} style={{ flex: 1 }}>{b.goal_title ?? "Account"}</Text>
                <Text variant="caption" color="muted">{new Date(b.earned_at).toLocaleDateString()}</Text>
              </View>
            ))}
          </Card>
          <Button title="Share badge" icon="share-social" size="lg"
            onPress={() => router.push({ pathname: "/share", params: { type: "badge", code: def.code, goalId: latest.goal_id ?? "" } })} />
        </>
      ) : (
        <Card><Text color="muted" align="center">
          {def.threshold && def.period
            ? `Keep a goal going for ${def.threshold} ${def.period === "daily" ? "days" : def.period === "weekly" ? "weeks" : "months"} in a row to unlock.`
            : "Keep going to unlock this one."}
        </Text></Card>
      )}

    </Screen>
  );
}
