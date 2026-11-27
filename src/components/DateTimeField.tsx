// Native date / time pickers styled as form rows.
// iOS: native compact picker shown inline once a value exists ("Add" seeds a sensible default).
// Android: tapping the row opens the system dialog.
import type { ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { addDays, localDateString, parseISODate, toISODate } from "@/domain/dates";
import { fmtDate, fmtTime } from "@/domain/whatwhen";
import { Text, type IconName } from "./ui";

type Base = { label: string; icon: IconName; placeholder: string; onClear?: () => void };

export function DateField({ value, onChange, minimumDate, defaultDays = 90, ...rest }:
  Base & { value: string | null; onChange: (iso: string) => void; minimumDate?: Date; defaultDays?: number }) {
  const iso = value ?? addDays(localDateString(), defaultDays);
  const date = new Date(parseISODate(iso).getTime() + 12 * 3600_000); // noon UTC avoids TZ day shifts
  const set = (_: DateTimePickerEvent, d?: Date) => {
    if (d) onChange(toISODate(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))));
  };
  return (
    <FieldRow {...rest}
      display={value ? fmtDate(value) : null}
      onPressAndroid={() => DateTimePickerAndroid.open({ value: date, mode: "date", minimumDate, onChange: set })}
      onSeedIos={() => onChange(iso)}
      iosPicker={<DateTimePicker value={date} mode="date" display="compact" minimumDate={minimumDate} onChange={set} />}
    />
  );
}

export function TimeField({ value, onChange, ...rest }: Base & { value: string | null; onChange: (hhmm: string) => void }) {
  const hhmm = value?.slice(0, 5) ?? "08:00";
  const [h, m] = hhmm.split(":").map(Number);
  const date = new Date(); date.setHours(h!, m!, 0, 0);
  const set = (_: DateTimePickerEvent, d?: Date) => {
    if (d) onChange(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
  };
  return (
    <FieldRow {...rest}
      display={value ? fmtTime(hhmm) : null}
      onPressAndroid={() => DateTimePickerAndroid.open({ value: date, mode: "time", onChange: set })}
      onSeedIos={() => onChange(hhmm)}
      iosPicker={<DateTimePicker value={date} mode="time" display="compact" minuteInterval={5} onChange={set} />}
    />
  );
}

function FieldRow({ label, icon, placeholder, display, onPressAndroid, onSeedIos, iosPicker, onClear }:
  Base & { display: string | null; onPressAndroid: () => void; onSeedIos: () => void; iosPicker: ReactNode }) {
  const t = useTheme();
  const ios = Platform.OS === "ios";
  const hasValue = display !== null;
  return (
    <Pressable
      onPress={() => (ios ? !hasValue && onSeedIos() : onPressAndroid())}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${display ?? placeholder}`}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 14, borderRadius: 16, backgroundColor: t.colors.surfaceAlt }}
    >
      <Ionicons name={icon} size={19} color={t.colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="muted">{label}</Text>
        {!(ios && hasValue) && <Text variant="bodyStrong" color={display ? "text" : "subtle"}>{display ?? placeholder}</Text>}
      </View>
      {ios && hasValue && iosPicker}
      {ios && !hasValue && <Text color="primary">Add</Text>}
      {hasValue && onClear && (
        <Pressable onPress={onClear} hitSlop={10} accessibilityLabel={`Clear ${label}`}>
          <Ionicons name="close-circle" size={20} color={t.colors.textSubtle} />
        </Pressable>
      )}
    </Pressable>
  );
}
