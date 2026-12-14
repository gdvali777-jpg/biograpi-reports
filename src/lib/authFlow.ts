import { readRoute } from "../router";

/** გვერდის ჩატვირთვა URL-იდან სესიას აღარ იღებს — ტოკენი მხოლოდ ღილაკზე იხარჯება. */
export const supabaseAuthOptions = {
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: false,
  flowType: "implicit" as const,
};

/**
 * ძველი იმპლიციტური ფრაგმენტის პარსერი.
 * იგივე წესია, რაც ადრე supabase.ts-ში იყო: hash-ის query (ან თავად ფრაგმენტი) და ?type.
 */
export function readLegacyAuthLink(hash: string, search = ""): { type: string | null; error: string | null } {
  const hashParams = new URLSearchParams(hash.replace(/^#\/?/, "").split("?").pop() ?? "");
  const searchParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return {
    type: hashParams.get("type") ?? searchParams.get("type") ?? null,
    error: hashParams.get("error_description"),
  };
}

export function isLegacyImplicitFragment(hash: string): boolean {
  const h = hash.replace(/^#/, "");
  return h.includes("access_token=") || h.includes("error=");
}

/** ძველი ბმულის #access_token + #refresh_token. ახალი token_hash აქ არ შედის. */
export function legacyImplicitTokens(hash: string): { access_token: string; refresh_token: string } | null {
  if (!hash.includes("access_token=")) return null;
  const params = new URLSearchParams(hash.replace(/^#\/?/, "").split("?").pop() ?? "");
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (!access_token || !refresh_token) return null;
  return { access_token, refresh_token };
}

export function isAuthConfirmPath(path: string): boolean {
  return path === "/auth/confirm";
}

/** needsPassword მხოლოდ ძველი ბმულიდან. #/auth/confirm ჩატვირთვაზე პაროლის გვერდს არ ხსნის. */
export function legacyNeedsPassword(hash: string, search = ""): boolean {
  if (isAuthConfirmPath(readRoute(hash)[0])) return false;
  const type = readLegacyAuthLink(hash, search).type;
  return type === "invite" || type === "recovery";
}

export type AuthConfirmType = "invite" | "recovery";

export function parseAuthConfirm(query: string | URLSearchParams): {
  tokenHash: string;
  type: AuthConfirmType | null;
  email: string;
} {
  const params = typeof query === "string"
    ? new URLSearchParams(query.startsWith("?") ? query.slice(1) : query)
    : query;
  const typeRaw = params.get("type");
  return {
    tokenHash: (params.get("token_hash") ?? "").trim(),
    type: typeRaw === "invite" || typeRaw === "recovery" ? typeRaw : null,
    email: (params.get("email") ?? "").trim(),
  };
}

const EXPIRED = "ბმული ან კოდი ვადაგასულია. სთხოვე ადმინისტრატორს ახალი მოწვევა ან აღდგენის კოდი.";
const INVALID = "ბმული ან კოდი არასწორია. გადაამოწმე და სცადე თავიდან, ან მიმართე ადმინისტრატორს.";
const GENERIC = "დადასტურება ვერ მოხერხდა. სცადე თავიდან ან მიმართე ადმინისტრატორს.";

/** Supabase OTP სიგრძე 6–10 ციფრია. ამ პროექტის email_otp 8 ციფრია. */
export const OTP_MIN_LENGTH = 6;
export const OTP_MAX_LENGTH = 10;
export const OTP_INPUT_ERROR = "შეიყვანე კოდი (მხოლოდ ციფრები).";

/**
 * ჩასმული კოდიდან იშლება ჰარი და ტირე, დანარჩენი არაციფრი იგდებს.
 * სიგრძეს აქ არ ჭრის: 11 ციფრი ვალიდაციამ უნდა უარყოს, არა 10-მდე შეამოკლოს.
 */
export function normalizeOtpCode(raw: string): string {
  const withoutSeparators = raw.replace(/[\s\u2010-\u2015\u2212-]/g, "");
  return withoutSeparators.replace(/\D/g, "");
}

export function isOtpCode(code: string): boolean {
  return code.length >= OTP_MIN_LENGTH && code.length <= OTP_MAX_LENGTH && /^\d+$/.test(code);
}

export function authConfirmErrorText(error: { message?: string; code?: string | null } | null | undefined): string {
  const code = (error?.code ?? "").toLowerCase();
  const message = (error?.message ?? "").toLowerCase();
  if (
    code === "otp_expired"
    || message.includes("expired")
    || message.includes("not found")
    || message.includes("one-time token")
    || message.includes("otp_expired")
  ) return EXPIRED;
  if (code === "otp_disabled" || message.includes("invalid") || message.includes("otp")) return INVALID;
  return GENERIC;
}
