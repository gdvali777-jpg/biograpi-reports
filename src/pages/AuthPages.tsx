import { FormEvent, ReactNode, useState } from "react";
import { authLinkError, siteUrl, supabase } from "../lib/supabase";
import { passwordError } from "../lib/domain";
import { useAuth } from "../auth";
import { Alert } from "../components/ui";

const logo = "./brand/logo-hero.png";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <div className="brandside">
        <img className="auth-brand-logo" src="./brand/logo-light.png" alt="Biograpi Living" />
        <div>
          <div className="caps" style={{ opacity: .8, marginBottom: 10 }}>Reports</div>
          <h1>ანგარიშგების პორტალი</h1>
          <p className="auth-lead" style={{ opacity: .9 }}>გაყიდვები, მარკეტინგი და ფინანსები — ერთ სივრცეში, Bitrix24-ის მონაცემებით.</p>
        </div>
        <div className="lozenges" aria-hidden><i /><i /><i /></div>
      </div>
      <div className="formside">{children}</div>
    </div>
  );
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(authLinkError);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(error.message === "Invalid login credentials" ? "ელ-ფოსტა ან პაროლი არასწორია" : error.message);
      } else {
        const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: siteUrl() });
        if (error) throw error;
        setSent(true);
      }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <AuthShell>
      <form onSubmit={submit}>
        <img className="auth-form-logo" src={logo} alt="" />
        <h2>{mode === "login" ? "შესვლა" : "პაროლის აღდგენა"}</h2>
        {err && <Alert kind="err">{err}</Alert>}
        {sent && <Alert kind="ok">თუ ეს ელ-ფოსტა რეგისტრირებულია, აღდგენის ბმული გამოგზავნილია.</Alert>}
        <label className="field">ელ-ფოსტა
          <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode === "login" && (
          <label className="field">პაროლი
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        <button className="btn primary" disabled={busy}>{busy ? "…" : mode === "login" ? "შესვლა" : "ბმულის გაგზავნა"}</button>
        <button type="button" className="btn ghost sm" onClick={() => { setMode(mode === "login" ? "forgot" : "login"); setErr(null); setSent(false); }}>
          {mode === "login" ? "დაგავიწყდა პაროლი?" : "← შესვლაზე დაბრუნება"}
        </button>
        {mode === "forgot" && (
          <>
            <p className="muted small">თუ წერილი არ მოვიდა, მიმართეთ ადმინისტრატორს.</p>
            <a className="btn ghost sm" href="#/auth/confirm?type=recovery">კოდის შეყვანა</a>
          </>
        )}
        <p className="muted small">წვდომა მხოლოდ მოწვევით. მოწვევა ადმინისტრატორი გიგზავნის, ან ადმინისტრატორისგან მიიღებ კოდს.</p>
      </form>
    </AuthShell>
  );
}

export function SetPasswordPage() {
  const { passwordDone, session, profile } = useAuth();
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [name, setName] = useState(profile?.full_name ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordError(pw, pw2);
    if (problem) return setErr(problem);
    setBusy(true); setErr(null);
    const { error } = await supabase!.auth.updateUser({ password: pw, data: name ? { full_name: name } : undefined });
    setBusy(false);
    if (error) return setErr(error.message);
    passwordDone();
  }

  if (!session) {
    return <AuthShell><div className="stack auth-panel"><h2>ბმული ვადაგასულია</h2><Alert kind="err">{authLinkError ?? "მოწვევის ან აღდგენის ბმული აღარ მოქმედებს."}</Alert><p className="muted">სთხოვე ადმინისტრატორს მოწვევის ხელახლა გამოგზავნა, ან გამოიყენე „დაგავიწყდა პაროლი?“.</p><a className="btn" href="#/" onClick={passwordDone}>შესვლის გვერდი</a></div></AuthShell>;
  }
  return (
    <AuthShell>
      <form onSubmit={submit}>
        <h2>კეთილი იყოს შენი მობრძანება</h2>
        <p className="muted" style={{ margin: 0 }}>{session.user.email} — დააყენე პაროლი, რომლითაც შემდეგ შეხვალ.</p>
        {err && <Alert kind="err">{err}</Alert>}
        <label className="field">სახელი და გვარი
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">ახალი პაროლი <span className="hint">მინიმუმ 8 სიმბოლო</span>
          <input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        <label className="field">გაიმეორე პაროლი
          <input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </label>
        <button className="btn primary" disabled={busy}>{busy ? "…" : "შენახვა და შესვლა"}</button>
      </form>
    </AuthShell>
  );
}

export function ProfileErrorPage() {
  const { reloadProfile } = useAuth();
  return (
    <AuthShell>
      <div className="stack auth-panel" role="alert">
        <h2>პროფილი ვერ ჩაიტვირთა</h2>
        <button className="btn" type="button" onClick={() => { void reloadProfile(); }}>სცადეთ თავიდან</button>
      </div>
    </AuthShell>
  );
}

export function NoAccessPage() {
  const { signOut, session } = useAuth();
  return (
    <AuthShell>
      <div className="stack auth-panel">
        <h2>წვდომა შეზღუდულია</h2>
        <p className="muted">{session?.user.email} — ანგარიში გათიშულია ან ჯერ არ გაქვს მინიჭებული მიმართულება. მიმართე ადმინისტრატორს.</p>
        <button className="btn" onClick={signOut}>გასვლა</button>
      </div>
    </AuthShell>
  );
}
