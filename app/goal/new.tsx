// Create or edit (?id=) a goal manually. Free and unlimited. Organized as WHAT + WHEN.
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { useCreateGoal, useGoal, useUpdateGoal } from "@/api/goals";
import { useGoalMilestones, useReplaceMilestones } from "@/api/milestones";
import { WEEKDAY_SHORT, describeDays } from "@/domain/reminders";
import type { MilestoneInput, MilestoneMetric } from "@/types/models";
import { useAuth } from "@/providers/AuthProvider";
import { GOAL_COLORS, GOAL_TEMPLATES, type GoalTemplate } from "@/domain/templates";
import { describeGoal } from "@/domain/whatwhen";
import { localDateString } from "@/domain/dates";
import { deleteGoalImage, pickGoalImage } from "@/lib/goalImage";
import { EmojiPicker } from "@/components/EmojiPicker";
import { GoalIcon } from "@/components/GoalIcon";
import { DateField, TimeField } from "@/components/DateTimeField";
import { Button, Chip, PressableScale, Segmented, Text, TextField } from "@/components/ui";
import type { Category, GoalInput, GoalKind, Period } from "@/types/models";

const CATEGORIES: { value: Category; label: string; icon: string }[] = [
  { value: "fitness", label: "Fitness", icon: "💪" }, { value: "mindfulness", label: "Mind", icon: "🧘" },
  { value: "health", label: "Health", icon: "🍎" }, { value: "learning", label: "Learning", icon: "📚" },
  { value: "work", label: "Work", icon: "💼" }, { value: "finance", label: "Money", icon: "💰" },
  { value: "creative", label: "Creative", icon: "🎨" }, { value: "social", label: "Social", icon: "🤝" },
  { value: "other", label: "Other", icon: "✨" },
];

type Form = {
  title: string; emoji: string; image_url: string | null; color: string; category: Category; kind: GoalKind; unit: string;
  period: Period | "none"; period_target: string; target_value: string; start_value: string;
  deadline: string | null; reminder_time: string | null; reminder_days: number[]; description: string;
};

type MilestoneDraft = { key: string; title: string; metric: MilestoneMetric; target: string; due: string | null; reward: string; reached?: boolean };
const newDraft = (): MilestoneDraft => ({ key: Math.random().toString(36).slice(2), title: "", metric: "total", target: "", due: null, reward: "" });

const empty: Form = {
  title: "", emoji: "🎯", image_url: null, color: GOAL_COLORS[0]!, category: "other", kind: "habit", unit: "times",
  period: "daily", period_target: "1", target_value: "", start_value: "0", deadline: null, reminder_time: null, reminder_days: [0, 1, 2, 3, 4, 5, 6], description: "",
};

export default function GoalForm() {
  const t = useTheme();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;
  const { data: existing } = useGoal(id ?? "");
  const create = useCreateGoal();
  const update = useUpdateGoal(id ?? "");
  const { data: existingMilestones } = useGoalMilestones(id ?? "");
  const replaceMilestones = useReplaceMilestones();
  const [form, setForm] = useState<Form>(empty);
  const [drafts, setDrafts] = useState<MilestoneDraft[]>([]);
  const [milestonesDirty, setMilestonesDirty] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [iconOpen, setIconOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!existing || !editing) return;
    setForm({
      title: existing.title, emoji: existing.emoji ?? "🎯", image_url: existing.image_url, color: existing.color ?? GOAL_COLORS[0]!,
      category: existing.category, kind: existing.kind, unit: existing.unit, period: existing.period ?? "none",
      period_target: existing.period_target?.toString() ?? "", target_value: existing.target_value?.toString() ?? "",
      start_value: existing.start_value.toString(), deadline: existing.deadline, reminder_time: existing.reminder_time?.slice(0, 5) ?? null,
      reminder_days: existing.reminder_days ?? [0, 1, 2, 3, 4, 5, 6], description: existing.description ?? "",
    });
  }, [existing?.id]);

  useEffect(() => {
    if (!editing || milestonesDirty) return;
    setDrafts([...existingMilestones].sort((a, b) => a.position - b.position).map((m) => ({
      key: m.id, title: m.title, metric: m.metric, target: String(Number(m.target_value)), due: m.due_date,
      reward: m.reward ?? "", reached: !!m.reached_at,
    })));
  }, [existingMilestones.map((m) => m.id + m.reached_at).join()]);

  const editDraft = (key: string, patch: Partial<MilestoneDraft>) => {
    setMilestonesDirty(true);
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  };

  const applyTemplate = (tpl: GoalTemplate) => {
    setPicked(tpl.key);
    setForm({
      ...empty, title: tpl.title, emoji: tpl.emoji ?? "🎯", color: tpl.color ?? GOAL_COLORS[0]!, category: tpl.category,
      kind: tpl.kind, unit: tpl.unit, period: tpl.period ?? "none", period_target: tpl.period_target?.toString() ?? "",
      target_value: tpl.target_value?.toString() ?? "",
    });
  };

  const choosePhoto = async () => {
    setUploading(true);
    try {
      const url = await pickGoalImage(session!.user.id);
      if (url) { if (form.image_url && form.image_url !== existing?.image_url) deleteGoalImage(form.image_url); set("image_url", url); }
    } catch (e) {
      Alert.alert("Couldn't use that photo", (e as Error).message);
    } finally { setUploading(false); }
  };

  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/,/g, "")));
  const hasCadence = form.period !== "none";
  const input: GoalInput = {
    title: form.title.trim(), emoji: form.emoji, image_url: form.image_url, color: form.color, category: form.category,
    kind: form.kind, unit: form.unit.trim() || "times", description: form.description.trim() || null,
    period: hasCadence ? (form.period as Period) : null,
    period_target: hasCadence ? num(form.period_target) : null,
    target_value: form.kind === "target" ? num(form.target_value) : null,
    start_value: form.kind === "target" ? num(form.start_value) ?? 0 : 0,
    deadline: form.deadline, reminder_time: form.reminder_time, reminder_days: form.reminder_days,
  };

  const upcoming: MilestoneInput[] = drafts.filter((d) => !d.reached && d.title.trim() && Number(d.target) > 0)
    .map((d) => ({ title: d.title.trim(), metric: d.metric, target_value: Number(d.target.replace(/,/g, "")), due_date: d.due, reward: d.reward.trim() || null }));
  const saveMilestones = async (goalId: string) => {
    if (!milestonesDirty) return;
    await replaceMilestones.mutateAsync({ goalId, items: upcoming }).catch((e) => Alert.alert("Milestones not saved", (e as Error).message));
  };

  const save = () => {
    const err =
      !input.title ? "Give your goal a name." :
      form.kind === "habit" && !hasCadence ? "How often? Pick daily, weekly or monthly." :
      hasCadence && !(Number(input.period_target) > 0) ? "Set how much counts each time period." :
      form.kind === "target" && !(Number(input.target_value) > 0) ? "Set the target amount." : null;
    if (err) return Alert.alert("Almost there", err);

    const onError = (e: Error) => Alert.alert("Couldn't save", e.message);
    if (editing) {
      if (existing?.image_url && existing.image_url !== input.image_url) deleteGoalImage(existing.image_url);
      update.mutate(input, { onSuccess: async () => { await saveMilestones(id!); router.back(); }, onError });
    } else {
      create.mutate(input, { onSuccess: async (g) => { await saveMilestones(g.id); router.replace(`/goal/${g.id}`); }, onError });
    }
  };

  // Live preview of the metrics this goal will show.
  const preview = input.title && (form.kind === "habit" ? Number(input.period_target) > 0 : Number(input.target_value) > 0)
    ? describeGoal({ ...input, progress_total: existing?.progress_total ?? 0, start_value: input.start_value ?? 0,
        current_streak: existing?.current_streak ?? 0, status: "active", completed_at: null,
        created_at: existing?.created_at ?? new Date().toISOString(), deadline: input.deadline ?? null,
        reminder_time: input.reminder_time ?? null, period: input.period ?? null, period_target: input.period_target ?? null,
        target_value: input.target_value ?? null }, [], localDateString())
    : null;

  const perLabel = form.period === "daily" ? "day" : form.period === "weekly" ? "week" : "month";

  return (
    <>
      <Stack.Screen options={{
        title: editing ? "Edit goal" : "New goal",
        headerLeft: Platform.OS === "ios" ? () => <Text color="primary" onPress={() => router.back()}>Cancel</Text> : undefined,
        headerRight: () => <Text variant="bodyStrong" color="primary" onPress={save}>{editing ? "Save" : "Create"}</Text>,
      }} />
      <ScrollView style={{ backgroundColor: t.colors.background }} contentContainerStyle={{ padding: 20, gap: 20, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {!editing && (
          <View style={{ gap: 10 }}>
            <Text variant="micro" color="muted">START FROM A TEMPLATE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }}
              contentContainerStyle={{ gap: 10, paddingHorizontal: 20, paddingVertical: 4 }}>
              {GOAL_TEMPLATES.map((tpl) => (
                <PressableScale key={tpl.key} onPress={() => applyTemplate(tpl)}
                  style={{ width: 128, padding: 14, gap: 6, borderRadius: 20, backgroundColor: t.colors.surface,
                    borderWidth: 2, borderColor: picked === tpl.key ? tpl.color! : "transparent", ...t.shadow }}>
                  <Text style={{ fontSize: 26 }}>{tpl.emoji}</Text>
                  <Text variant="bodyStrong" numberOfLines={1}>{tpl.title}</Text>
                  <Text variant="caption" color="muted" numberOfLines={1}>{tpl.subtitle}</Text>
                </PressableScale>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Identity */}
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <PressableScale onPress={() => setIconOpen(true)} accessibilityLabel="Change icon or photo" disabled={uploading}>
            <GoalIcon goal={form} size={72} />
            <View style={{ position: "absolute", right: -4, bottom: -4, width: 28, height: 28, borderRadius: 14, backgroundColor: t.colors.text,
              alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.colors.background }}>
              {uploading ? <ActivityIndicator size="small" color={t.colors.background} /> : <Ionicons name="pencil" size={13} color={t.colors.background} />}
            </View>
          </PressableScale>
          <View style={{ flex: 1 }}>
            <TextField label="Goal name" value={form.title} onChangeText={(v) => set("title", v)} placeholder="e.g. Buy a Tesla Model 3" maxLength={80} />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {GOAL_COLORS.map((c) => (
            <PressableScale key={c} onPress={() => set("color", c)} accessibilityLabel={`Color ${c}`}
              style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: form.color === c ? 3 : 0, borderColor: t.colors.text }} />
          ))}
        </View>

        {/* WHAT */}
        <Section title="What" subtitle={form.kind === "habit" ? "The action and how much counts" : "What you want to reach"}>
          <Segmented<GoalKind> value={form.kind} onChange={(k) => {
            set("kind", k);
            if (k === "habit" && form.period === "none") set("period", "daily");
          }} options={[
            { value: "habit", label: "Habit", icon: "repeat" },
            { value: "target", label: "Target", icon: "flag" },
          ]} />
          {form.kind === "target" ? (
            <>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1.2 }}><TextField label="Target amount" value={form.target_value} onChangeText={(v) => set("target_value", v)} keyboardType="decimal-pad" placeholder="45000" /></View>
                <View style={{ flex: 1 }}><TextField label="Unit" value={form.unit} onChangeText={(v) => set("unit", v)} placeholder="$, books, km" maxLength={24} /></View>
              </View>
              <TextField label="Already have" value={form.start_value} onChangeText={(v) => set("start_value", v)} keyboardType="decimal-pad"
                hint="What you've saved or done so far counts toward the goal." />
            </>
          ) : (
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}><TextField label="Amount" value={form.period_target} onChangeText={(v) => set("period_target", v)} keyboardType="decimal-pad" placeholder="10" /></View>
              <View style={{ flex: 1.2 }}><TextField label="Unit" value={form.unit} onChangeText={(v) => set("unit", v)} placeholder="minutes, km, pages" maxLength={24} /></View>
            </View>
          )}
          <TextField label="Notes (optional)" value={form.description} onChangeText={(v) => set("description", v)}
            placeholder="Why this matters to you" maxLength={500} multiline />
        </Section>

        {/* WHEN */}
        <Section title="When" subtitle={form.kind === "habit" ? "How often, and until when" : "Your target date"}>
          {form.kind === "target" && (
            <DateField label="Target date" icon="flag-outline" placeholder="No deadline" value={form.deadline}
              onChange={(d) => set("deadline", d)} onClear={() => set("deadline", null)} minimumDate={new Date()} defaultDays={180} />
          )}
          <View style={{ gap: 8 }}>
            <Text variant="caption" color="muted">{form.kind === "habit" ? "Frequency" : "Regular contribution (optional, earns streaks)"}</Text>
            <Segmented<Form["period"]> value={form.period} onChange={(p) => set("period", p)} options={[
              ...(form.kind === "target" ? [{ value: "none" as const, label: "None" }] : []),
              { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" },
            ]} />
            {form.kind === "target" && hasCadence && (
              <TextField value={form.period_target} onChangeText={(v) => set("period_target", v)} keyboardType="decimal-pad"
                suffix={`${form.unit || "units"} / ${perLabel}`} />
            )}
          </View>
          {form.kind === "habit" && (
            <DateField label="End date (optional)" icon="calendar-outline" placeholder="Ongoing" value={form.deadline}
              onChange={(d) => set("deadline", d)} onClear={() => set("deadline", null)} minimumDate={new Date()} defaultDays={30} />
          )}
          <TimeField label="Reminder" icon="alarm-outline" placeholder="No reminder" value={form.reminder_time}
            onChange={(v) => set("reminder_time", v)} onClear={() => set("reminder_time", null)} />
          {form.reminder_time && (
            <View style={{ gap: 8 }}>
              <Text variant="caption" color="muted">Remind me on · {describeDays(form.reminder_days)}</Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                {WEEKDAY_SHORT.map((d, i) => {
                  const on = form.reminder_days.includes(i);
                  return (
                    <PressableScale key={i} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                      onPress={() => set("reminder_days", on ? form.reminder_days.filter((x) => x !== i) : [...form.reminder_days, i].sort())}
                      style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
                        backgroundColor: on ? t.colors.primary : t.colors.surfaceAlt }}>
                      <Text variant="bodyStrong" color={on ? "white" : "muted"}>{d}</Text>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          )}
        </Section>

        {/* MILESTONES */}
        <Section title="Milestones" subtitle="Steps to your goal, each with a reward. The last one completes the goal.">
          {drafts.map((d, i) => (
            <View key={d.key} style={{ gap: 10, padding: 12, borderRadius: 18, backgroundColor: t.colors.surfaceAlt, opacity: d.reached ? 0.6 : 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center",
                  backgroundColor: d.reached ? t.colors.success : t.colors.flame }}>
                  {d.reached ? <Ionicons name="checkmark" size={14} color="#FFF" /> : <Text variant="micro" color="white">{i + 1}</Text>}
                </View>
                <Text variant="caption" color="muted" style={{ flex: 1 }}>{d.reached ? "Reached" : `Milestone ${i + 1}`}</Text>
                {!d.reached && (
                  <PressableScale onPress={() => { setMilestonesDirty(true); setDrafts((ds) => ds.filter((x) => x.key !== d.key)); }}
                    accessibilityLabel="Remove milestone" hitSlop={8}>
                    <Ionicons name="close-circle" size={20} color={t.colors.textSubtle} />
                  </PressableScale>
                )}
              </View>
              {d.reached ? <Text variant="bodyStrong">{d.title}</Text> : (
                <>
                  <TextField value={d.title} onChangeText={(v) => editDraft(d.key, { title: v })} placeholder="e.g. First $10,000 saved" maxLength={120} />
                  <Segmented<MilestoneMetric> value={d.metric} onChange={(m) => editDraft(d.key, { metric: m })} options={[
                    { value: "total", label: form.kind === "target" ? "Amount" : "Total" },
                    ...(hasCadence ? [{ value: "streak" as const, label: "Streak" }, { value: "periods" as const, label: "Times done" }] : []),
                  ]} />
                  <TextField value={d.target} onChangeText={(v) => editDraft(d.key, { target: v })} keyboardType="decimal-pad"
                    placeholder="Target" suffix={d.metric === "total" ? form.unit || "units" : d.metric === "streak" ? `${perLabel}s in a row` : `${perLabel}s`} />
                  <DateField label="Due" icon="calendar-outline" placeholder="No due date" value={d.due}
                    onChange={(v) => editDraft(d.key, { due: v })} onClear={() => editDraft(d.key, { due: null })} defaultDays={14 * (i + 1)} />
                  <TextField value={d.reward} onChangeText={(v) => editDraft(d.key, { reward: v })} placeholder="🎁 Reward, e.g. movie night" maxLength={120} />
                </>
              )}
            </View>
          ))}
          {drafts.length < 12 && (
            <Button title="Add milestone" icon="add" variant="secondary"
              onPress={() => { setMilestonesDirty(true); setDrafts((ds) => [...ds, newDraft()]); }} />
          )}
          {!drafts.length && (
            <Text variant="caption" color="muted">Tip: ask your coach (+) to plan milestones and rewards for you.</Text>
          )}
        </Section>

        {preview && (
          <View style={{ padding: 16, borderRadius: 20, backgroundColor: t.colors.primarySoft, gap: 6 }}>
            <Text variant="micro" color="primary">PREVIEW</Text>
            <Text variant="bodyStrong">{preview.what} · {preview.when}</Text>
            <Text variant="caption" color="muted">{preview.metrics.map((m) => `${m.label}: ${m.value}`).join("   ·   ")}</Text>
          </View>
        )}

        <View style={{ gap: 8 }}>
          <Text variant="caption" color="muted">Category</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CATEGORIES.map((c) => <Chip key={c.value} label={c.label} icon={c.icon} selected={form.category === c.value} onPress={() => set("category", c.value)} />)}
          </View>
        </View>

        <Button title={editing ? "Save changes" : "Create goal"} size="lg" onPress={save} loading={create.isPending || update.isPending || replaceMilestones.isPending} />
      </ScrollView>

      <EmojiPicker visible={iconOpen} current={form.emoji} hasPhoto={!!form.image_url}
        onPick={(e) => setForm((f) => ({ ...f, emoji: e, image_url: null }))}
        onPhoto={choosePhoto} onRemovePhoto={() => set("image_url", null)} onClose={() => setIconOpen(false)} />
    </>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12, padding: 16, borderRadius: 24, backgroundColor: t.colors.surface, ...t.shadow }}>
      <View>
        <Text variant="headline">{title}</Text>
        <Text variant="caption" color="muted">{subtitle}</Text>
      </View>
      {children}
    </View>
  );
}
