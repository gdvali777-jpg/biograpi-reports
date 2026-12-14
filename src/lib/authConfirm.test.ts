import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { authLinkFromGenerateData, resolveAuthLinkSite, scannerSafeAuthLink } from "./domain";
import {
  authConfirmErrorText,
  isLegacyImplicitFragment,
  isOtpCode,
  legacyImplicitTokens,
  legacyNeedsPassword,
  normalizeOtpCode,
  OTP_INPUT_ERROR,
  OTP_MAX_LENGTH,
  OTP_MIN_LENGTH,
  parseAuthConfirm,
  readLegacyAuthLink,
  supabaseAuthOptions,
} from "./authFlow";
import { readRoute } from "../router";

function oldParser(hash: string, search: string) {
  const hashParams = new URLSearchParams(hash.replace(/^#\/?/, "").split("?").pop() ?? "");
  return {
    type: hashParams.get("type") ?? new URLSearchParams(search).get("type") ?? null,
    error: hashParams.get("error_description"),
  };
}

describe("სკანერ-უსაფრთხო დადასტურება", () => {
  it("ბმული იგება hashed_token-ით და ელ-ფოსტა დაშიფრულია", () => {
    const email = "user+tag@biograpi.ge";
    const hashed = "abc/def+ghi=";
    const issued = authLinkFromGenerateData({
      properties: {
        action_link: "https://proj.supabase.co/auth/v1/verify?token=consumed&type=invite",
        hashed_token: hashed,
        email_otp: "482913",
      },
    }, { type: "invite", email, site: "https://reports.biograpi.ge/" });
    const expected = `https://reports.biograpi.ge/#/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=invite&email=${encodeURIComponent(email)}`;
    expect(issued.invite_link).toBe(expected);
    expect(issued.code).toBe("482913");
    expect(issued.invite_link).not.toContain("/auth/v1/verify");
    expect(issued.invite_link).not.toContain("consumed");
    expect(issued.invite_link).not.toContain("supabase.co");
    expect(parseAuthConfirm(issued.invite_link.split("?")[1])).toEqual({
      tokenHash: hashed,
      type: "invite",
      email,
    });
    expect(scannerSafeAuthLink("https://gdvali777-jpg.github.io/biograpi-reports", {
      hashedToken: "abc",
      type: "recovery",
      email: "a b@biograpi.ge",
    })).toBe(`https://gdvali777-jpg.github.io/biograpi-reports/#/auth/confirm?token_hash=abc&type=recovery&email=${encodeURIComponent("a b@biograpi.ge")}`);
  });

  it("action_link-ის გარეშე hashed_token თუ არ არის, ბმული არ იქმნება", () => {
    expect(() => authLinkFromGenerateData({
      properties: { action_link: "https://proj.supabase.co/auth/v1/verify?token=x", email_otp: "111111" },
    }, { type: "recovery", email: "a@b.ge", site: "https://reports.biograpi.ge" })).toThrow("ბმული ვერ შეიქმნა");
    expect(() => scannerSafeAuthLink("  ", { hashedToken: "abc", type: "invite", email: "a@b.ge" })).toThrow("SITE_URL");
  });

  it("დადასტურების მისამართი იშლება token_hash, type და email ველებად", () => {
    expect(parseAuthConfirm("token_hash=abc%2B%2F%3D&type=recovery&email=user%2Btag%40biograpi.ge")).toEqual({
      tokenHash: "abc+/=",
      type: "recovery",
      email: "user+tag@biograpi.ge",
    });
    expect(parseAuthConfirm("?type=signup&token_hash=x").type).toBeNull();
    expect(parseAuthConfirm("type=invite").tokenHash).toBe("");
  });

  it("ძველი ფრაგმენტი უცვლელად იკითხება და confirm მარშრუტს არ ერევა", () => {
    const samples = [
      ["#access_token=aaa&refresh_token=bbb&token_type=bearer&type=invite", ""],
      ["#error=access_denied&error_code=otp_expired&error_description=One-time%20token%20not%20found", ""],
      ["#/auth/confirm?token_hash=abc&type=invite&email=a%40b.ge", ""],
      ["#/", "?type=recovery"],
      ["#error_description=expired&type=recovery", "?type=invite"],
    ] as const;
    for (const [hash, search] of samples) {
      expect(readLegacyAuthLink(hash, search)).toEqual(oldParser(hash, search));
    }
    expect(readLegacyAuthLink("#error=access_denied&error_description=One-time%20token%20not%20found", "").error).toBe("One-time token not found");
    expect(legacyImplicitTokens("#access_token=aaa&refresh_token=bbb&type=recovery")).toEqual({
      access_token: "aaa",
      refresh_token: "bbb",
    });
    expect(legacyImplicitTokens("#/auth/confirm?token_hash=abc&type=invite")).toBeNull();
    expect(isLegacyImplicitFragment("#error=access_denied&error_description=x")).toBe(true);
    expect(isLegacyImplicitFragment("#/auth/confirm?token_hash=abc&type=invite")).toBe(false);
    expect(legacyNeedsPassword("#access_token=aaa&refresh_token=bbb&type=invite", "")).toBe(true);
    expect(legacyNeedsPassword("#error=access_denied&error_description=x&type=recovery", "")).toBe(true);
    expect(legacyNeedsPassword("#/", "?type=recovery")).toBe(true);
    expect(legacyNeedsPassword("#/auth/confirm?token_hash=abc&type=invite&email=a%40b.ge", "")).toBe(false);
    expect(readRoute("#access_token=aaa&type=invite")[0]).toBe("/");
    expect(readRoute("#error=access_denied&error_description=One-time%20token%20not%20found")[0]).toBe("/");
    const [path, query] = readRoute("#/auth/confirm?token_hash=abc&type=recovery&email=a%40b.ge");
    expect(path).toBe("/auth/confirm");
    expect(query.get("token_hash")).toBe("abc");
    expect(query.get("type")).toBe("recovery");
    expect(query.get("email")).toBe("a@b.ge");
  });

  it("გვერდის ჩატვირთვა URL-იდან სესიას აღარ იღებს", () => {
    expect(supabaseAuthOptions.detectSessionInUrl).toBe(false);
    expect(supabaseAuthOptions.flowType).toBe("implicit");
    const src = readFileSync(new URL("./supabase.ts", import.meta.url), "utf8");
    expect(src).toContain("auth: supabaseAuthOptions");
    expect(src).not.toContain("detectSessionInUrl: true");
  });

  it("კოდი 6-დან 10 ციფრამდე მიიღება, 5 და 11 უარყოფილია, ჩასმა ნორმალიზდება", () => {
    expect(OTP_MIN_LENGTH).toBe(6);
    expect(OTP_MAX_LENGTH).toBe(10);
    expect(isOtpCode("123456")).toBe(true);
    expect(isOtpCode("60678689")).toBe(true);
    expect(isOtpCode("1234567890")).toBe(true);
    expect(isOtpCode("12345")).toBe(false);
    expect(isOtpCode("12345678901")).toBe(false);
    expect(isOtpCode("")).toBe(false);
    expect(normalizeOtpCode("6067 8689")).toBe("60678689");
    expect(isOtpCode(normalizeOtpCode("6067 8689"))).toBe(true);
    expect(normalizeOtpCode("6067-8689")).toBe("60678689");
    expect(normalizeOtpCode("60 67-86 89")).toBe("60678689");
    expect(normalizeOtpCode("12345678901")).toBe("12345678901");
    expect(isOtpCode(normalizeOtpCode("12345678901"))).toBe(false);
    expect(OTP_INPUT_ERROR).toBe("შეიყვანე კოდი (მხოლოდ ციფრები).");
  });

  it("კოდის ტექსტი სიგრძეს აღარ ამაგრებს", () => {
    const files = [
      new URL("../pages/AuthConfirm.tsx", import.meta.url),
      new URL("../pages/admin/Users.tsx", import.meta.url),
      new URL("../../supabase/email-templates/invite.html", import.meta.url),
      new URL("../../supabase/email-templates/recovery.html", import.meta.url),
      new URL("../../README.md", import.meta.url),
    ];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, String(file)).not.toContain("6-ნიშნა");
      expect(src, String(file)).not.toContain("6 ციფრი");
    }
  });

  it("ვადაგასული და არასწორი ტოკენი ქართულად იკითხება", () => {
    expect(authConfirmErrorText({ code: "otp_expired", message: "Email link is invalid or has expired" })).toContain("ვადაგასულია");
    expect(authConfirmErrorText({ message: "One-time token not found" })).toContain("ვადაგასულია");
    expect(authConfirmErrorText({ code: "otp_disabled", message: "Signups not allowed for otp" })).toContain("არასწორია");
    expect(authConfirmErrorText({ message: "Token is invalid" })).toContain("არასწორია");
  });

  it("ბმულის ჰოსტი SITE_URL-ით იწყება და უცხო redirect_to იგნორირდება", () => {
    const env = "https://reports.biograpi.ge";
    expect(resolveAuthLinkSite(undefined, env)).toBe(env);
    expect(resolveAuthLinkSite("https://evil.example/phish", env)).toBe(env);
    expect(resolveAuthLinkSite("https://reports.biograpi.ge.evil.com/steal", env)).toBe(env);
    expect(resolveAuthLinkSite("javascript:alert(1)", env)).toBe(env);
    expect(resolveAuthLinkSite("http://reports.biograpi.ge/", env)).toBe(env);
    expect(resolveAuthLinkSite("https://reports.biograpi.ge/app", env)).toBe("https://reports.biograpi.ge/app");
    expect(resolveAuthLinkSite("https://staging.example/reports/", "https://staging.example")).toBe("https://staging.example/reports/");
    expect(resolveAuthLinkSite("https://reports.biograpi.ge/x", "")).toBe("https://reports.biograpi.ge/x");
    expect(resolveAuthLinkSite("https://evil.example", "")).toBe("");
    expect(resolveAuthLinkSite("https://evil.example", "https://staging.example/")).toBe("https://staging.example/");
  });

  it("admin-users აბრუნებს კოდს და verify ბმულს კლიენტს აღარ აძლევს", () => {
    const fn = readFileSync(new URL("../../supabase/functions/admin-users/handler.ts", import.meta.url), "utf8");
    const index = readFileSync(new URL("../../supabase/functions/admin-users/index.ts", import.meta.url), "utf8");
    expect(fn).toContain("authLinkFromGenerateData");
    expect(fn).toContain("resolveAuthLinkSite(body.redirect_to, deps.siteUrlEnv)");
    expect(index).toContain('Deno.env.get("SITE_URL")');
    expect(fn).not.toContain("(body.redirect_to as string) || Deno.env.get(\"SITE_URL\")");
    expect(index).not.toContain("(body.redirect_to as string) || Deno.env.get(\"SITE_URL\")");
    expect(fn.match(/code: issued\.code/g)).toHaveLength(5);
    expect(fn).not.toContain("actionLinkOf");
    expect(fn).not.toContain("action_link");
    const users = readFileSync(new URL("../pages/admin/Users.tsx", import.meta.url), "utf8");
    expect(users).toContain("შეზღუდული დროით");
    expect(users).toContain("WhatsApp");
    expect(users).toContain("კოდის კოპირება");
    const invite = readFileSync(new URL("../../supabase/email-templates/invite.html", import.meta.url), "utf8");
    const recovery = readFileSync(new URL("../../supabase/email-templates/recovery.html", import.meta.url), "utf8");
    expect(invite).toContain("{{ .SiteURL }}/#/auth/confirm?token_hash={{ .TokenHash }}&type=invite&email={{ .Email }}");
    expect(invite).toContain("{{ .Token }}");
    expect(invite).not.toContain("ConfirmationURL");
    expect(recovery).toContain("{{ .SiteURL }}/#/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}");
    expect(recovery).toContain("{{ .Token }}");
    expect(recovery).not.toContain("ConfirmationURL");
  });
});
