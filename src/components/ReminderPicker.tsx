// "How often should we remind you?" — used in onboarding and Settings.
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { FREQUENCY_OPTIONS, WEEKDAY_SHORT, type CheckInFrequency } from "@/domain/reminders";
import { PressableScale, Text } from "./ui";
import { TimeField } from "./DateTimeField";

type Props = {
  frequency: CheckInFrequency; days: number[]; time: string;
  onFrequency: (f: CheckInFrequency) => void; onDays: (d: number[]) => void; onTime: (t: string) => void;
};

export function ReminderPicker({ frequency, days, time, onFrequency, onDays, onTime }: Props) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {FREQUENCY_OPTIONS.map((o) => {
        const sel = o.value === frequency;
        return (
          <PressableScale key={o.value} onPress={() => onFrequency(o.value)} accessibilityRole="radio" accessibilityState={{ checked: sel }}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 56, borderRadius: 16,
              backgroundColor: sel ? t.colors.primarySoft : t.colors.surfaceAlt, borderWidth: 2, borderColor: sel ? t.colors.primary : "transparent" }}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{o.label}</Text>
              <Text variant="caption" color="muted">{o.hint}</Text>
            </View>
            {sel && <Ionicons name="checkmark-circle" size={22} color={t.colors.primary} />}
          </PressableScale>
        );
      })}
      {frequency === "custom" && (
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 4 }}>
          {WEEKDAY_SHORT.map((d, i) => {
            const on = days.includes(i);
            return (
              <PressableScale key={i} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                onPress={() => onDays(on ? days.filter((x) => x !== i) : [...days, i].sort())}
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
                  backgroundColor: on ? t.colors.primary : t.colors.surfaceAlt }}>
                <Text variant="bodyStrong" color={on ? "white" : "muted"}>{d}</Text>
              </PressableScale>
            );
          })}
        </View>
      )}
      {frequency !== "off" && (
        <TimeField label="Reminder time" icon="time-outline" placeholder="8:00 PM" value={time} onChange={onTime} />
      )}
    </View>
  );
}
