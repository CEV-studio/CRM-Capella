import "server-only";

// Aucun repli sur la configuration publique du CRM pendant cet essai.
export function harveyPreview() {
  return process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "feat/copilote-commercial-v1";
}

export function previewCredentials() {
  const key = process.env.HARVEY_TEST_PUBLISHABLE_KEY;
  if (!harveyPreview() || !key?.startsWith("sb_publishable_") ||
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return { url: "https://habccsfgovndbyjefxps.supabase.co", key };
}
