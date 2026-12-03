import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getCalendars } from "expo-localization";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { identifyPurchases, resetPurchases } from "@/lib/purchases";

type AuthState = { session: Session | null; loading: boolean };
const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setState({ session: data.session, loading: false }));

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setState({ session, loading: false });
      if (event === "SIGNED_IN" && session) {
        setTimeout(() => {
          onSignedIn(session.user.id).catch((error) => {
            console.warn("Post-login setup failed:", error);
          });
        }, 0);
      }
      if (event === "SIGNED_OUT") {
        queryClient.clear();
        resetPurchases();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function useUserId(): string {
  const { session } = useAuth();
  if (!session) throw new Error("useUserId called while signed out");
  return session.user.id;
}

/** Post-login housekeeping: keep the server's timezone in sync (streaks use it), link purchases. */
async function onSignedIn(userId: string) {
  const tz = getCalendars()[0]?.timeZone;
  if (tz) {
    const { data } = await supabase.from("profiles").select("timezone").eq("id", userId).single();
    if (data && data.timezone !== tz) await supabase.from("profiles").update({ timezone: tz }).eq("id", userId);
  }
  identifyPurchases(userId).catch((e) => console.warn("RevenueCat login failed", e));
}
