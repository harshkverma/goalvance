import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";
import { HttpError, requireEnv } from "./http.ts";

const SUPABASE_URL = () => requireEnv("SUPABASE_URL");

/** Service-role client: bypasses RLS. Only for credit/ledger mutations and admin tasks. */
export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL(), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Client that acts as the calling user, so every query is subject to RLS. */
export function userClient(req: Request): SupabaseClient {
  const authorization = req.headers.get("Authorization");
  if (!authorization) throw new HttpError(401, "unauthorized");
  return createClient(SUPABASE_URL(), requireEnv("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(client: SupabaseClient): Promise<User> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "unauthorized");
  return data.user;
}
