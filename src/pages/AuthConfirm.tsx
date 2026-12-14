import { FormEvent, useState } from "react";
import { useAuth } from "../auth";
import { Alert } from "../components/ui";
import {
  authConfirmErrorText,
  isOtpCode,
  normalizeOtpCode,
  OTP_INPUT_ERROR,
  OTP_MAX_LENGTH,
  parseAuthConfirm,
  type AuthConfirmType,
} from "../lib/authFlow";
import { supabase } from "../lib/supabase";
import { go, useRoute } from "../router";
import { AuthShell } from "./AuthPages";

function titleFor(type: AuthConfirmType | null): string {
  if (type === "recovery") return "პაროლის აღდგენა";
  if (type === "invite") return "მოწვევის დადასტურება";
  return "დადასტურება";
}

function leadFor(type: AuthConfirmType | null, hasLink: boolean): string {
  if (!type) return "ბმულის ტიპი არასწორია. მიმართე ადმინისტრატორს.";
  const shared = "შემოწმება მხოლოდ ღილაკზე ან კოდის შეყვანისას ხდება — მესენჯერის გადახედვა ერთჯერად ტოკენს არ ხარჯავს. დადასტურების შემდეგ დააყენებ პაროლს.";
  if (type === "recovery") {
    return hasLink
      ? `პაროლის აღსადგენად დაადასტურე ბმული. ${shared}`
      : `შეიყვანე ელ-ფოსტა და კოდი, რომელიც ადმინისტრატორმა გამოგიგზავნა. ${shared}`;
  }
  return hasLink
    ? `მოგიწვიეს ანგარიშგების პორტალზე. ${shared}`
    : `შეიყვანე ელ-ფოსტა და კოდი, რომელიც ადმინისტრატორმა გამოგიგზავნა. ${shared}`;
}

export function AuthConfirmPage() {
  const { session, acceptAuthLink } = useAuth();
  const [, query] = useRoute();
  const parsed = parseAuthConfirm(query);
  const [email, setEmail] = useState(parsed.email);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(parsed.type ? null : "ბმულის ტიპი არასწორია. მიმართე ადმინისტრატორს.");
  const [busy, setBusy] = useState(false);
  const hasLink = parsed.tokenHash.length > 0 && parsed.type !== null;

  async function verify(body: { token_hash: string; type: AuthConfirmType } | { email: string; token: string; type: AuthConfirmType }) {
    if (!parsed.type) {
      setErr("ბმულის ტიპი არასწორია. მიმართე ადმინისტრატორს.");
      return;
    }
    if (!supabase) {
      setErr("დადასტურება მხოლოდ დაკავშირებულ პორტალზე მუშაობს.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const result = await supabase.auth.verifyOtp(body);
      if (result.error || !result.data?.session) {
        setErr(authConfirmErrorText(result.error));
        return;
      }
      await acceptAuthLink();
      go("/");
    } catch (e: any) {
      setErr(authConfirmErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmLink() {
    if (!parsed.type || !parsed.tokenHash) return;
    await verify({ token_hash: parsed.tokenHash, type: parsed.type });
  }

  async function confirmCode(event: FormEvent) {
    event.preventDefault();
    if (!parsed.type) return;
    if (!isOtpCode(code)) {
      setErr(OTP_INPUT_ERROR);
      return;
    }
    const address = email.trim();
    if (!address) {
      setErr("შეიყვანე ელ-ფოსტა.");
      return;
    }
    await verify({ email: address, token: code, type: parsed.type });
  }

  const signedInEmail = session?.user?.email;
  return (
    <AuthShell>
      <form onSubmit={(event) => confirmCode(event)}>
        <h2>{titleFor(parsed.type)}</h2>
        <p className="muted" style={{ margin: 0 }}>{leadFor(parsed.type, hasLink)}</p>
        {session && (
          <Alert>
            {signedInEmail
              ? `ამ ბრაუზერში უკვე შესული ხარ ანგარიშით ${signedInEmail}. დადასტურება ამ სესიას ჩაანაცვლებს და ლოკალურ ქეშს წაშლის.`
              : "ამ ბრაუზერში უკვე სხვა ანგარიშია შესული. დადასტურება ამ სესიას ჩაანაცვლებს და ლოკალურ ქეშს წაშლის."}
          </Alert>
        )}
        {err && <Alert kind="err">{err}</Alert>}
        {hasLink && (
          <button type="button" className="btn primary" disabled={busy} onClick={() => confirmLink()}>
            {busy ? "…" : "დადასტურება"}
          </button>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          {hasLink ? "თუ ბმული არ იმუშავა, შეიყვანე ელ-ფოსტა და კოდი." : "კოდი ადმინისტრატორისგან მოდის და შეზღუდული დროით მოქმედებს."}
        </p>
        <label className="field">ელ-ფოსტა
          <input className="input" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">კოდი
          <input
            className="input otp-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="კოდი"
            maxLength={OTP_MAX_LENGTH}
            value={code}
            onChange={(e) => setCode(normalizeOtpCode(e.target.value))}
            onPaste={(e) => {
              const text = e.clipboardData?.getData("text/plain") || e.clipboardData?.getData("text") || "";
              if (!text) return;
              e.preventDefault();
              setCode(normalizeOtpCode(text));
            }}
          />
        </label>
        <button className="btn" type="submit" disabled={busy || !parsed.type}>{busy ? "…" : "კოდით დადასტურება"}</button>
        <a className="btn ghost sm" href="#/">შესვლაზე დაბრუნება</a>
      </form>
    </AuthShell>
  );
}
