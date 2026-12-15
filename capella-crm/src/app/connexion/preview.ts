"use server";

import { createClient } from "@/lib/supabase/server";
import { previewCredentials } from "@/lib/harvey/preview";

export async function signInPreview(email: string, password: string) {
  if (!previewCredentials() || typeof email !== "string" || typeof password !== "string" ||
      email.length > 254 || password.length > 512) return false;
  const client = await createClient();
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  return !error;
}
