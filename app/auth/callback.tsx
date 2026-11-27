import { Redirect } from "expo-router";

// OAuth deep links land here (goalvance://auth/callback). The code exchange happens in
// lib/auth.ts via openAuthSessionAsync; this route just avoids a "not found" flash.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
