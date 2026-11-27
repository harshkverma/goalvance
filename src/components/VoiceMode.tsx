// Hands-free voice conversation with the coach.
// Speech-to-text and text-to-speech both run on-device (expo-speech-recognition + expo-speech),
// so voice adds no cost: each turn uses the same 1 credit as a typed message.
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Speech from "expo-speech";
import { getLocales } from "expo-localization";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { haptics } from "@/lib/haptics";
import { shade } from "./progress";
import { IconButton, Text } from "./ui";
import { forSpeech } from "./voiceText";

type Phase = "idle" | "listening" | "thinking" | "speaking" | "error";
type Props = {
  visible: boolean;
  onClose: () => void;
  /** Sends a message to the coach and resolves with its reply text (throws on failure). */
  onSend: (text: string) => Promise<string>;
};

const HINTS = ["“I want to save $5,000 for a trip to Japan”", "“I ran 5 km today”", "“How close am I to my next milestone?”", "“Help me read more books”"];

export function VoiceMode({ visible, onClose, onSend }: Props) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [speakReplies, setSpeakReplies] = useState(true);
  const finalRef = useRef("");
  const openRef = useRef(visible);
  const phaseRef = useRef<Phase>("idle");
  const transcriptRef = useRef("");
  transcriptRef.current = transcript;
  const level = useSharedValue(0);
  const lang = getLocales()[0]?.languageTag ?? "en-US";
  openRef.current = visible;
  const go = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  const listen = useCallback(async () => {
    Speech.stop();
    setError(null);
    setTranscript("");
    finalRef.current = "";
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      go("error");
      setError("Allow microphone and speech recognition access to talk to your coach.");
      return;
    }
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      go("error");
      setError("Speech recognition isn't available on this device.");
      return;
    }
    haptics.light();
    go("listening");
    ExpoSpeechRecognitionModule.start({
      lang, interimResults: true, continuous: false, addsPunctuation: true,
      requiresOnDeviceRecognition: false,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
    });
  }, [lang]);

  // Start listening as soon as voice mode opens; stop everything when it closes.
  useEffect(() => {
    if (visible) listen();
    else { ExpoSpeechRecognitionModule.abort(); Speech.stop(); go("idle"); setReply(""); setTranscript(""); }
  }, [visible]);

  useSpeechRecognitionEvent("result", (e) => {
    const text = e.results[0]?.transcript ?? "";
    setTranscript(text);
    if (e.isFinal) finalRef.current = text;
  });
  useSpeechRecognitionEvent("volumechange", (e) => { level.value = withSpring(Math.max(0, Math.min(1, e.value / 10)), { damping: 15 }); });
  useSpeechRecognitionEvent("error", (e) => {
    if (e.error === "aborted") return;
    if (e.error === "no-speech") { go("idle"); return; }
    go("error");
    setError(e.error === "not-allowed" ? "Microphone access is off." : "Didn't catch that. Tap to try again.");
  });
  useSpeechRecognitionEvent("end", () => {
    level.value = withTiming(0);
    const text = (finalRef.current || transcriptRef.current).trim();
    if (phaseRef.current !== "listening" || !openRef.current) return;
    if (!text) { go("idle"); return; }
    send(text);
  });
  const send = async (text: string) => {
    go("thinking");
    try {
      const r = await onSend(text);
      if (!openRef.current) return;
      setReply(r);
      if (speakReplies) {
        go("speaking");
        Speech.speak(forSpeech(r), {
          language: lang, rate: Platform.OS === "ios" ? 0.52 : 1.0,
          onDone: () => { if (openRef.current && phaseRef.current === "speaking") listen(); },
          onStopped: () => { if (phaseRef.current === "speaking") go("idle"); },
        });
      } else {
        listen();
      }
    } catch (e) {
      go("error");
      setError((e as Error).message || "Your coach is unavailable right now.");
    }
  };

  const tapOrb = () => {
    if (phase === "listening") ExpoSpeechRecognitionModule.stop();          // finish now -> send
    else if (phase === "speaking") { Speech.stop(); listen(); }              // interrupt and talk
    else if (phase === "idle" || phase === "error") listen();
  };

  const status = { idle: "Tap to talk", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking… tap to interrupt", error: error ?? "Something went wrong" }[phase];

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <LinearGradient colors={["#08081A", shade(t.colors.primary, 0.6), "#08081A"]} locations={[0, 0.5, 1]}
        style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12 }}>
          <IconButton icon="close" label="End voice mode" onPress={onClose} bg="rgba(255,255,255,0.12)" tint="#FFF" size={40} />
          <Text variant="headline" color="white" style={{ flex: 1 }} align="center">Voice coach</Text>
          <IconButton icon={speakReplies ? "volume-high" : "volume-mute"} label={speakReplies ? "Mute spoken replies" : "Speak replies"}
            onPress={() => { if (speakReplies) Speech.stop(); setSpeakReplies((v) => !v); }} bg="rgba(255,255,255,0.12)" tint="#FFF" size={40} />
        </View>

        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 28 }}>
          <Orb phase={phase} level={level} color={t.colors.primary} onPress={tapOrb} />
          <Text variant="bodyStrong" color="rgba(255,255,255,0.85)" align="center">{status}</Text>
          <View style={{ minHeight: 120, alignSelf: "stretch", gap: 10 }}>
            {!!transcript && (phase === "listening" || phase === "thinking") && (
              <Text variant="title" color="white" align="center" style={{ fontSize: 22, lineHeight: 30 }}>{transcript}</Text>
            )}
            {!!reply && (phase === "speaking" || phase === "idle") && (
              <Text color="rgba(255,255,255,0.8)" align="center" numberOfLines={8}>{reply}</Text>
            )}
            {!transcript && !reply && phase !== "error" && (
              <Text color="rgba(255,255,255,0.55)" align="center">Try saying {HINTS[Math.floor(Date.now() / 60000) % HINTS.length]}</Text>
            )}
            {phase === "error" && error?.includes("access") && (
              <Text variant="bodyStrong" color="#A5A5FF" align="center" onPress={() => Linking.openSettings()}>Open Settings</Text>
            )}
          </View>
        </View>
        <Text variant="caption" color="rgba(255,255,255,0.5)" align="center">Each message uses 1 AI credit, same as typing.</Text>
      </LinearGradient>
    </Modal>
  );
}

function Orb({ phase, level, color, onPress }: { phase: Phase; level: { value: number }; color: string; onPress: () => void }) {
  const breathe = useSharedValue(1);
  useEffect(() => {
    breathe.value = phase === "thinking" || phase === "speaking"
      ? withRepeat(withSequence(withTiming(1.08, { duration: 600 }), withTiming(0.96, { duration: 600 })), -1)
      : withTiming(1);
  }, [phase]);
  const outer = useAnimatedStyle(() => ({ transform: [{ scale: breathe.value * (1 + level.value * 0.35) }], opacity: 0.35 + level.value * 0.4 }));
  const inner = useAnimatedStyle(() => ({ transform: [{ scale: breathe.value * (1 + level.value * 0.12) }] }));
  const icon = phase === "listening" ? "mic" : phase === "thinking" ? "ellipsis-horizontal" : phase === "speaking" ? "volume-high" : "mic-outline";
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={phase === "listening" ? "Stop and send" : "Talk"}>
      <View style={{ width: 240, height: 240, alignItems: "center", justifyContent: "center" }}>
        <Animated.View style={[{ position: "absolute", width: 240, height: 240, borderRadius: 120, backgroundColor: color }, outer]} />
        <Animated.View style={[{ width: 160, height: 160, borderRadius: 80, overflow: "hidden" }, inner]}>
          <LinearGradient colors={["#FFFFFF", color, shade(color, 0.4)]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }}
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={icon as any} size={56} color="#FFFFFF" />
          </LinearGradient>
        </Animated.View>
      </View>
    </Pressable>
  );
}
