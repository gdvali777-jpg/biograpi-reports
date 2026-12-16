import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import { tokenAal } from "./jwt.ts";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-sync-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

/** service-role გასაღები: ძველი (SUPABASE_SERVICE_ROLE_KEY) ან ახალი secret key (SUPABASE_SECRET_KEYS). */
function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return keys.default ?? (Object.values(keys)[0] as string) ?? "";
  } catch {
    return "";
  }
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** აბრუნებს გამომძახებლის პროფილს (ან null), JWT-ის მიხედვით. */
export async function callerProfile(req: Request, admin: SupabaseClient) {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await admin.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  if (!profile || !profile.active) return null;
  // ადმინს ორსაფეხურიანი შესვლა (aal2) სჭირდება.
  const adminLike = profile.role === "super_admin" || profile.role === "admin" || String(profile.email ?? "").toLowerCase() === "g.dvali@biograpi.ge";
  if (adminLike && tokenAal(token) !== "aal2") return null;
  // auth_email არის Auth-ის მომხმარებლის ელ-ფოსტა. profiles.email შეიძლება განსხვავდებოდეს.
  return { ...profile, auth_email: data.user.email ?? null } as {
    id: string;
    email: string;
    role: string;
    modules: string[];
    active: boolean;
    auth_email: string | null;
  };
}

