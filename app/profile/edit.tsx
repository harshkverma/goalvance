// Edit profile: photo (upload/remove), display name, interests, read-only account details.
import { useEffect, useState } from "react";
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, View } from "react-native";
import { router, Stack } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { useProfile, useUpdateProfile } from "@/api/account";
import { useAuth } from "@/providers/AuthProvider";
import { pickAndUploadAvatar, removeAvatar } from "@/lib/avatar";
import { toast } from "@/stores/toast";
import { INTERESTS } from "@/domain/interests";
import { Group, Row } from "@/components/List";
import { Button, Chip, PressableScale, Screen, Text, TextField } from "@/components/ui";

export default function EditProfile() {
  const t = useTheme();
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const update = useUpdateProfile();
  const [name, setName] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (profile) { setName(profile.display_name ?? ""); setInterests(profile.interests ?? []); }
  }, [profile?.id]);

  const user = session?.user;
  const provider = String(user?.app_metadata?.provider ?? "email");
  const providerLabel = { google: "Google", apple: "Apple", facebook: "Facebook" }[provider] ?? provider;
  const dirty = !!profile && (name.trim() !== (profile.display_name ?? "") || interests.join() !== (profile.interests ?? []).join());

  const changePhoto = () => {
    const pick = async () => {
      setUploading(true);
      try {
        const url = await pickAndUploadAvatar(user!.id);
        if (url) { await update.mutateAsync({ avatar_url: url }); toast({ message: "Photo updated", icon: "checkmark-circle" }); }
      } catch (e) {
        Alert.alert("Couldn't update photo", (e as Error).message);
      } finally { setUploading(false); }
    };
    const remove = async () => {
      setUploading(true);
      try { await removeAvatar(user!.id); await update.mutateAsync({ avatar_url: null }); }
      finally { setUploading(false); }
    };
    if (!profile?.avatar_url) return pick();
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ["Choose new photo", "Remove photo", "Cancel"], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
        (i) => { if (i === 0) pick(); if (i === 1) remove(); });
    } else {
      Alert.alert("Profile photo", undefined, [
        { text: "Choose new photo", onPress: pick }, { text: "Remove photo", style: "destructive", onPress: remove }, { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  const save = () =>
    update.mutate({ display_name: name.trim() || null, interests }, {
      onSuccess: () => { toast({ message: "Profile saved", icon: "checkmark-circle", tone: "success" }); router.back(); },
      onError: (e) => Alert.alert("Couldn't save", (e as Error).message),
    });

  return (
    <>
      <Stack.Screen options={{ title: "Personal info" }} />
      <Screen edges={[]} contentStyle={{ paddingTop: 8 }}>
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 8 }}>
          <PressableScale onPress={changePhoto} accessibilityLabel="Change profile photo" disabled={uploading}>
            {profile?.avatar_url
              ? <Image source={{ uri: profile.avatar_url }} style={{ width: 108, height: 108, borderRadius: 54 }} contentFit="cover" transition={200} />
              : <View style={{ width: 108, height: 108, borderRadius: 54, backgroundColor: t.colors.primary, alignItems: "center", justifyContent: "center" }}>
                  <Text variant="display" color="white">{(name || "?").slice(0, 1).toUpperCase()}</Text>
                </View>}
            <View style={{ position: "absolute", right: 0, bottom: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: t.colors.text,
              alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: t.colors.background }}>
              {uploading ? <ActivityIndicator size="small" color={t.colors.background} /> : <Ionicons name="camera" size={16} color={t.colors.background} />}
            </View>
          </PressableScale>
          <Text variant="caption" color="primary" onPress={changePhoto}>{profile?.avatar_url ? "Change photo" : "Add photo"}</Text>
        </View>

        <TextField label="Display name" value={name} onChangeText={setName} placeholder="Your name" maxLength={60}
          autoCapitalize="words" returnKeyType="done" />

        <View style={{ gap: 8 }}>
          <Text variant="caption" color="muted">Interests (helps your coach personalize plans)</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {INTERESTS.map((i) => {
              const on = interests.includes(i.key);
              return <Chip key={i.key} label={i.label} icon={i.emoji} selected={on}
                onPress={() => setInterests((cur) => on ? cur.filter((x) => x !== i.key) : [...cur, i.key])} />;
            })}
          </View>
        </View>

        <Group title="Account">
          <Row icon="mail-outline" label="Email" value={user?.email ?? "Hidden"} />
          <Row icon="key-outline" label="Signed in with" value={providerLabel} />
          <Row icon="globe-outline" label="Time zone" value={profile?.timezone} last />
        </Group>
        <Text variant="caption" color="subtle" style={{ marginTop: -8, marginHorizontal: 4 }}>
          Your time zone updates automatically and decides when your day (and streak) rolls over.
        </Text>

        <Button title="Save changes" size="lg" onPress={save} loading={update.isPending} disabled={!dirty} />
      </Screen>
    </>
  );
}
