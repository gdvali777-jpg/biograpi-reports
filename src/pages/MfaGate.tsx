import { FormEvent, ReactNode, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { isProtectedSuperAdmin } from "../lib/domain";
import { useAuth } from "../auth";
import { Alert, Loading } from "../components/ui";
import { AuthShell } from "./AuthPages";

/** ადმინის როლი: ბაზაში და admin-users ფუნქციაში aal2 მოწმდება. ორსაფეხურიანი შესვლა ყველას სჭირდება. */
export function needsMfa(profile: { role?: string | null; email?: string | null } | null): boolean {
  if (!profile) return false;
  return profile.role === "super_admin" || profile.role === "admin" || isProtectedSuperAdmin(profile.email);
}

type Step =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "enroll"; factorId: string; qr: string; secret: string }
  | { kind: "verify"; factorId: string }
  | { kind: "error"; message: string };

export function MfaGate({ children }: { children: ReactNode }) {
  const { signOut } = useAuth();
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const mfa = supabase!.auth.mfa;
    const aal = await mfa.getAuthenticatorAssuranceLevel();
    if (aal.error) return setStep({ kind: "error", message: aal.error.message });
    if (aal.data.currentLevel === "aal2") return setStep({ kind: "ok" });
    const list = await mfa.listFactors();
    if (list.error) return setStep({ kind: "error", message: list.error.message });
    const verified = list.data.totp.find((f) => f.status === "verified");
    if (verified) return setStep({ kind: "verify", factorId: verified.id });
    // დაუსრულებელი ძველი ჩაწერა იშლება, რომ ახალი QR გამოჩნდეს.
    for (const f of list.data.all.filter((f) => f.factor_type === "totp" && f.status === "unverified")) {
      await mfa.unenroll({ factorId: f.id });
    }
    const en = await mfa.enroll({ factorType: "totp", friendlyName: `reports-${Date.now()}` });
    if (en.error) return setStep({ kind: "error", message: en.error.message });
    setStep({ kind: "enroll", factorId: en.data.id, qr: en.data.totp.qr_code, secret: en.data.totp.secret });
  }

  useEffect(() => { load().catch((e: unknown) => setStep({ kind: "error", message: e instanceof Error ? e.message : String(e) })); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (step.kind !== "enroll" && step.kind !== "verify") return;
    setErr(null); setBusy(true);
    const { error } = await supabase!.auth.mfa.challengeAndVerify({ factorId: step.factorId, code: code.trim() });
    setBusy(false);
    if (error) { setErr("კოდი არასწორია ან ვადა გაუვიდა. სცადეთ ახალი კოდით."); setCode(""); return; }
    setStep({ kind: "ok" });
  }

  if (step.kind === "ok") return <>{children}</>;
  if (step.kind === "loading") return <Loading />;

  return (
    <AuthShell>
      <form onSubmit={submit}>
        <h2>ორსაფეხურიანი შესვლა</h2>
        {step.kind === "error" && <Alert kind="err">{step.message}</Alert>}
        {err && <Alert kind="err">{err}</Alert>}
        {step.kind === "enroll" && (
          <>
            <p>ანგარიშს სჭირდება მეორე დაცვა. დაასკანერეთ QR კოდი Google ან Microsoft Authenticator-ში და შეიყვანეთ აპლიკაციაში გამოჩენილი 6-ნიშნა კოდი.</p>
            <img src={step.qr} alt="QR კოდი ავთენტიკატორისთვის" width={200} height={200} style={{ background: "#fff", padding: 8, borderRadius: 8 }} />
            <p className="muted small">თუ სკანირება ვერ ხერხდება, ხელით შეიყვანეთ კოდი: <code>{step.secret}</code></p>
          </>
        )}
        {step.kind === "verify" && <p>შეიყვანეთ 6-ნიშნა კოდი ავთენტიკატორის აპლიკაციიდან.</p>}
        {step.kind !== "error" && (
          <>
            <label className="field">კოდი
              <input className="input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
            <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? "…" : "დადასტურება"}</button>
          </>
        )}
        <button type="button" className="btn ghost sm" onClick={() => void signOut()}>გასვლა</button>
        <p className="muted small">ტელეფონი დაიკარგა? მიმართეთ ადმინისტრატორს, ის ძველ კოდს წაშლის და ხელახლა დააყენებთ.</p>
      </form>
    </AuthShell>
  );
}
