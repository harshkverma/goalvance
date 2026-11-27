// Bottom sheet: log a custom amount with an optional note, for today or the past two days.
import { useState } from "react";
import { Alert, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useTheme } from "@/theme/ThemeProvider";
import { useGoal, useLogCheckIn } from "@/api/goals";
import { addDays, localDateString } from "@/domain/dates";
import { quickAmountsFor } from "@/domain/templates";
import { formatAmount } from "@/domain/progress";
import { Button, Chip, Segmented, Text, TextField } from "@/components/ui";

export default function LogSheet() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: goal } = useGoal(id);
  const log = useLogCheckIn();
  const today = localDateString();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [when, setWhen] = useState<"0" | "1" | "2">("0");
  const [withdraw, setWithdraw] = useState(false);

  if (!goal) return null;

  const submit = () => {
    const n = Number(amount.replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) return Alert.alert("Enter an amount", `How many ${goal.unit}?`);
    log.mutate(
      { goal, amount: withdraw ? -n : n, date: addDays(today, -Number(when)), note: note.trim() || undefined },
      { onSuccess: () => router.back(), onError: (e) => Alert.alert("Couldn't log that", (e as Error).message) },
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background, padding: 20, gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 }}>
        <Text style={{ fontSize: 28 }}>{goal.emoji ?? "🎯"}</Text>
        <Text variant="title" numberOfLines={1} style={{ flex: 1 }}>{goal.title}</Text>
      </View>

      <TextField value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" autoFocus
        suffix={goal.unit} style={{ fontSize: 28, fontFamily: "Inter_700Bold" }} />

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {quickAmountsFor(goal).map((a) => (
          <Chip key={a} label={formatAmount(a, goal.unit)} selected={Number(amount) === a} onPress={() => setAmount(String(a))} />
        ))}
        {goal.kind === "target" && (
          <Chip label="Withdrawal" icon="remove-circle-outline" selected={withdraw} tint={t.colors.danger} onPress={() => setWithdraw((w) => !w)} />
        )}
      </View>

      <Segmented<"0" | "1" | "2"> value={when} onChange={setWhen} options={[
        { value: "0", label: "Today" }, { value: "1", label: "Yesterday" }, { value: "2", label: "2 days ago" },
      ]} />

      <TextField value={note} onChangeText={setNote} placeholder="Add a note (optional)" maxLength={280} />

      <Button title={withdraw ? "Log withdrawal" : "Log progress"} size="lg" onPress={submit} loading={log.isPending}
        variant={withdraw ? "danger" : "primary"} />
    </View>
  );
}
