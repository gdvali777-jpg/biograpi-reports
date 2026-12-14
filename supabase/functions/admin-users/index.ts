// მომხმარებლების მართვა — მხოლოდ სუპერ ადმინისთვის.
// action: list | invite | invite_link | create_with_password | resend | update | set_password | delete
// invite / resend ელ-ფოსტას აგზავნის (SMTP). invite_link და create_with_password SMTP-ს არ ეხება.
// ვინ რისი უფლება აქვს — authorizeAdminUserAction. სამიზნის ელ-ფოსტა მხოლოდ Auth/profiles-იდან იკითხება.
import { adminClient, callerProfile, corsHeaders } from "../_shared/common.ts";
import { handleAdminUsers } from "./handler.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = adminClient();
  const caller = await callerProfile(req, admin);
  return handleAdminUsers(req, { admin, caller, siteUrlEnv: Deno.env.get("SITE_URL") });
});
