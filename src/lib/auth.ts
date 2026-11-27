import { Platform } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { makeRedirectUri } from "expo-auth-session";
import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import { supabase } from "./supabase";
import { env } from "./env";

WebBrowser.maybeCompleteAuthSession();

export class AuthCancelled extends Error {}

let googleConfigured = false;
function configureGoogle() {
  if (googleConfigured) return;
  GoogleSignin.configure({
    webClientId: env.googleWebClientId,   // audience of the ID token Supabase verifies
    iosClientId: env.googleIosClientId,
    scopes: ["profile", "email"],
  });
  googleConfigured = true;
}

/** Native Google sign-in -> Supabase ID-token exchange. */
export async function signInWithGoogle() {
  configureGoogle();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type === "cancelled") throw new AuthCancelled();
    const idToken = res.data.idToken;
    if (!idToken) throw new Error("Google did not return an ID token");
    const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken });
    if (error) throw error;
  } catch (e) {
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) {
      throw new AuthCancelled();
    }
    throw e;
  }
}

/** Native Sign in with Apple on iOS (required by App Store if other social logins exist); OAuth elsewhere. */
export async function signInWithApple() {
  if (Platform.OS !== "ios") return signInWithOAuth("apple");
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) throw new Error("Apple did not return an identity token");
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "apple", token: credential.identityToken, nonce: rawNonce,
    });
    if (error) throw error;
    // Apple only shares the name on the very first authorization.
    const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ");
    if (name && data.user) {
      await supabase.from("profiles").update({ display_name: name }).eq("id", data.user.id);
    }
  } catch (e: any) {
    if (e?.code === "ERR_REQUEST_CANCELED") throw new AuthCancelled();
    throw e;
  }
}

export const signInWithFacebook = () => signInWithOAuth("facebook");

/** Browser-based OAuth (PKCE) with deep-link return: goalvance://auth/callback */
async function signInWithOAuth(provider: "facebook" | "apple") {
  const redirectTo = makeRedirectUri({ scheme: "goalvance", path: "auth/callback" });
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true, scopes: provider === "facebook" ? "public_profile email" : undefined },
  });
  if (error) throw error;
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success") throw new AuthCancelled();
  const code = new URL(result.url).searchParams.get("code");
  if (!code) throw new Error("Sign-in did not complete");
  const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
  if (exErr) throw exErr;
}

export async function signOut() {
  try { configureGoogle(); await GoogleSignin.signOut(); } catch { /* not signed in with Google */ }
  await supabase.auth.signOut();
}
