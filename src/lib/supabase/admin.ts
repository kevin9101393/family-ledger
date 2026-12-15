import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./config";

export function getServiceRoleKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ""
  ).trim();
}

export function isSupabaseAdminConfigured(): boolean {
  const { url } = getSupabaseEnv();
  const key = getServiceRoleKey();
  return Boolean(url && key && key.length > 20 && !key.includes("your-"));
}

export function createAdminSupabaseClient() {
  if (!isSupabaseAdminConfigured()) return null;
  const { url } = getSupabaseEnv();
  return createClient(url, getServiceRoleKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
