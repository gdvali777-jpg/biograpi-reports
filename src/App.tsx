import { ReactNode } from "react";
import { AuthProvider, canSee, useAuth } from "./auth";
import { go, useRoute } from "./router";
import { isDemo, configured } from "./lib/supabase";
import { MODULES } from "./lib/types";
import { Loading, Tabs } from "./components/ui";
import { LoginPage, NoAccessPage, SetPasswordPage } from "./pages/AuthPages";
import { SalesPage } from "./pages/sales/SalesPage";
import { UsersAdmin } from "./pages/admin/Users";
import { BitrixAdmin, FieldsAdmin, MappingAdmin, ScheduleAdmin, StagesAdmin } from "./pages/admin/Bitrix";

export default function App() {
  return <AuthProvider><Gate /></AuthProvider>;
}

function Gate() {
  const { loading, session, profile, needsPassword } = useAuth();
  if (loading) return <Loading />;
  if (!isDemo) {
    if (needsPassword) return <SetPasswordPage />;
    if (!session) return <LoginPage />;
    if (!profile || !profile.active) return <NoAccessPage />;
  }
  return <Shell />;
}

const ICON: Record<string, string> = { home: "◐", sales: "▲", marketing: "◆", finance: "●", admin: "✦" };

function Shell() {
  const { profile, signOut } = useAuth();
  const [path] = useRoute();
  const seg = path.split("/").filter(Boolean);
  const top = seg[0] ?? "home";
  const isAdmin = profile?.role === "admin";

  let page: ReactNode;
  if (top === "sales" && canSee(profile, "sales")) page = <SalesPage tab={seg[1] ?? "overview"} />;
  else if ((top === "marketing" || top === "finance") && canSee(profile, top)) page = <Soon module={top} />;
  else if (top === "admin" && isAdmin) page = <AdminPage tab={seg[1] ?? "users"} />;
  else page = <Home />;

  const Nav = ({ to, k, label, disabled, tag }: { to: string; k: string; label: string; disabled?: boolean; tag?: string }) => (
    <button className={`nav-item ${top === k ? "active" : ""} ${disabled ? "disabled" : ""}`} onClick={() => !disabled && go(to)} disabled={disabled}>
      <span aria-hidden style={{ width: 16, textAlign: "center" }}>{ICON[k]}</span>{label}{tag && <span className="tag">{tag}</span>}
    </button>
  );

  return (
    <>
      {isDemo && <div className="demo-banner">სადემონსტრაციო რეჟიმი — გამოგონილი მონაცემები. {configured ? <a href={location.pathname}>რეალურ რეჟიმზე გადასვლა</a> : "Supabase ჯერ არ არის დაკავშირებული (config.js)."}</div>}
      <div className="shell">
        <aside className="sidebar">
          <a href="#/" aria-label="მთავარი"><img className="logo" src="./brand/logo-light.png" alt="Biograpi Living" /></a>
          <Nav to="/" k="home" label="მთავარი" />
          <div className="section caps">მიმართულებები</div>
          {MODULES.map((m) => canSee(profile, m.key) && <Nav key={m.key} to={`/${m.key}`} k={m.key} label={m.name} tag={m.enabled ? undefined : "მალე"} />)}
          {isAdmin && <><div className="section caps">მართვა</div><Nav to="/admin" k="admin" label="ადმინისტრირება" /></>}
          <div className="me">
            <b>{profile?.full_name || profile?.email}</b>
            <span style={{ opacity: .65, fontSize: 12 }}>{isAdmin ? "ადმინისტრატორი" : "მომხმარებელი"}</span>
            <div style={{ marginTop: 10 }}><button className="btn sm" style={{ borderColor: "rgba(240,235,212,.4)", color: "var(--bl-warm)" }} onClick={signOut}>გასვლა</button></div>
          </div>
        </aside>
        <main className="main">{page}</main>
      </div>
    </>
  );
}

function Home() {
  const { profile } = useAuth();
  const mods = MODULES.filter((m) => canSee(profile, m.key));
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="page-head"><div><h1>გამარჯობა{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}</h1><p className="muted">აირჩიე მიმართულება</p></div></div>
      <div className="grid g3">
        {mods.map((m, i) => (
          <button key={m.key} className="card" onClick={() => go(`/${m.key}`)} style={{ textAlign: "left", border: 0, cursor: "pointer", font: "inherit", minHeight: 170, display: "flex", flexDirection: "column", justifyContent: "space-between", background: i === 0 ? "var(--bl-red)" : i === 1 ? "var(--bl-black)" : "var(--surface)", color: i < 2 ? "var(--bl-warm)" : "var(--text)" }}>
            <div style={{ width: 64, height: 30, borderRadius: 999, background: i < 2 ? "var(--bl-warm)" : "var(--bl-black)" }} aria-hidden />
            <div><h2>{m.name}</h2><span style={{ opacity: .75 }}>{m.enabled ? "ანგარიშები და დაშბორდი" : "მოდული მზადდება"}</span></div>
          </button>
        ))}
        {!mods.length && <div className="empty">ჯერ არცერთი მიმართულება არ გაქვს მინიჭებული.</div>}
      </div>
    </div>
  );
}

function Soon({ module }: { module: string }) {
  const m = MODULES.find((x) => x.key === module)!;
  return (
    <div className="soon">
      <div><div className="lz" /><h1>{m.name}</h1><p className="muted">მოდული მზადდება — მონაცემთა წყაროებს და მეტრიკებს შემდეგ ეტაპზე დავამატებთ.</p></div>
    </div>
  );
}

type AdminTab = "users" | "bitrix" | "stages" | "fields" | "mapping" | "schedule";
function AdminPage({ tab }: { tab: string }) {
  const t = (["users", "bitrix", "stages", "fields", "mapping", "schedule"].includes(tab) ? tab : "users") as AdminTab;
  return (
    <>
      <div className="page-head"><div><h1>ადმინისტრირება</h1><p className="muted">მომხმარებლები, წვდომები და Bitrix24-ის ინტეგრაცია</p></div></div>
      <Tabs<AdminTab> value={t} onChange={(v) => go(`/admin/${v}`)} items={[["users", "მომხმარებლები"], ["bitrix", "Bitrix24 სინქრონიზაცია"], ["stages", "ეტაპები"], ["fields", "ველები"], ["mapping", "წყაროები / პროექტები"], ["schedule", "სამუშაო დრო"]]} />
      {t === "users" && <UsersAdmin />}
      {t === "bitrix" && <BitrixAdmin />}
      {t === "stages" && <StagesAdmin />}
      {t === "fields" && <FieldsAdmin />}
      {t === "mapping" && <MappingAdmin />}
      {t === "schedule" && <ScheduleAdmin />}
    </>
  );
}
