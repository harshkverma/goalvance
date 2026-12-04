import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TabBar } from "@/components/TabBar";
import AdBanner from "@/components/AdBanner";
import { usePlan } from "@/api/plan";
import { useAuth } from "@/providers/AuthProvider";

export default function TabsLayout() {
  const { session, loading } = useAuth();
  const plan = usePlan();
  const insets = useSafeAreaInsets();
  // Don't hide on background refetches: that unmounted the banner (and reloaded the ad) on every refresh.
  const showBanner = Platform.OS === "ios" && !loading && !!session && plan.data?.is_plus === false;

  return (
    <Tabs
      tabBar={(props) => (
        <View>
          {showBanner && <AdBanner />}
          {/* The existing TabBar is absolutely positioned within this slot. */}
          <View style={{ height: 58 + Math.max(insets.bottom, 10) }}>
            <TabBar {...props} />
          </View>
        </View>
      )}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" options={{ title: "Goals" }} />
      <Tabs.Screen name="badges" options={{ title: "Badges" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}
