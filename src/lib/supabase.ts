import { createClient, SupabaseClient } from "@supabase/supabase-js";

declare global {
  interface Window { APP_CONFIG?: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SITE_URL?: string } }
}

const cfg = window.APP_CONFIG ?? {};
export const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
export const isDemo = !configured || new URLSearchParams(location.search).has("demo");

/** მოწვევის/აღდგენის ბმულიდან დაბრუნებისას: რა ტიპის ბმულია (invite / recovery). */
const hashParams = new URLSearchParams(location.hash.replace(/^#\/?/, "").split("?").pop() ?? "");
export const authLinkType: string | null =
  hashParams.get("type") ?? new URLSearchParams(location.search).get("type") ?? null;
export const authLinkError: string | null = hashParams.get("error_description");

export const supabase: SupabaseClient | null = configured && !isDemo
  ? createClient(cfg.SUPABASE_URL!, cfg.SUPABASE_ANON_KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
    })
  : null;

/** სად დაბრუნდეს მომხმარებელი მეილის ბმულიდან. */
export const siteUrl = () => cfg.SITE_URL || `${location.origin}${location.pathname}`;
