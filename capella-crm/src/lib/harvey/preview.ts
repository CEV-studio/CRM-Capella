import "server-only";

export function harveyProduction() {
  return process.env.VERCEL_ENV === "production" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") === "https://rmrkqtahaisuvpcevjhx.supabase.co" &&
    !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && !!process.env.HARVEY_NOTION_TOKEN &&
    !process.env.HARVEY_TEST_PUBLISHABLE_KEY;
}
