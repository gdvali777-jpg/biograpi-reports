import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { readLegacyAuthLink, supabaseAuthOptions } from "./authFlow";

declare global {
  interface Window { APP_CONFIG?: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SITE_URL?: string } }
}

const cfg = window.APP_CONFIG ?? {};
export const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
export const isDemo = !configured || new URLSearchParams(location.search).has("demo");

/** მოწვევის/აღდგენის ბმულიდან დაბრუნებისას: რა ტიპის ბმულია (invite / recovery). */
const legacyLink = readLegacyAuthLink(location.hash, location.search);
export const authLinkType: string | null = legacyLink.type;
export const authLinkError: string | null = legacyLink.error;

export { supabaseAuthOptions };
export const supabase: SupabaseClient | null = configured && !isDemo
  ? createClient(cfg.SUPABASE_URL!, cfg.SUPABASE_ANON_KEY!, { auth: supabaseAuthOptions })
  : null;

/** სად დაბრუნდეს მომხმარებელი მეილის ბმულიდან. */
export const siteUrl = () => cfg.SITE_URL || `${location.origin}${location.pathname}`;
