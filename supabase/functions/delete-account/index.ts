// POST /functions/v1/delete-account — permanently deletes the caller's account.
// Required by App Store guideline 5.1.1(v) and Google Play's account deletion policy.
// All rows cascade from auth.users. Storage objects must be removed first.
// Note: store subscriptions are billed by Apple/Google; the app tells users to cancel first.
import { handler, HttpError, json } from "../_shared/http.ts";
import { adminClient, requireUser, userClient } from "../_shared/supabase.ts";

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "method_not_allowed");
  const user = await requireUser(userClient(req));
  const admin = adminClient();

  const { data: files } = await admin.storage.from("avatars").list(user.id, { limit: 100 });
  if (files?.length) {
    await admin.storage.from("avatars").remove(files.map((f: { name: string }) => `${user.id}/${f.name}`));
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw new HttpError(500, "delete_failed", error.message);
  return json({ ok: true });
}));
