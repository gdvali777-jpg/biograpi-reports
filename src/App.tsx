import { ReactNode, Suspense, lazy, useEffect, useRef, useState } from "react";
import { AuthProvider, canSee, setDemoUser, useAuth } from "./auth";
import { go, useRoute } from "./router";
import { isAuthConfirmPath } from "./lib/authFlow";
import { isDemo, configured } from "./lib/supabase";
import { IdleLogout } from "./components/IdleLogout";
import { MfaGate } from "./pages/MfaGate";
import { demoUsers } from "./lib/demo";
import { ROLE_LABEL, canManageUsers, canSeeModule } from "./lib/domain";
import { MODULES } from "./lib/types";
import { NotificationBell } from "./components/NotificationBell";
import { SoonModule } from "./components/SoonModule";
import { ChangePasswordButton } from "./components/ChangePassword";
import { Loading, Tabs } from "./components/ui";
import { MOBILE_NAV_QUERY, legacySalesDigitalRedirect, moduleSoonTag, nextNavOpen, shellClassName } from "./lib/shellNav";
import { LoginPage, NoAccessPage, ProfileErrorPage, SetPasswordPage } from "./pages/AuthPages";
import { AuthConfirmPage } from "./pages/AuthConfirm";
import { api } from "./lib/api";
import { usagePath } from "./lib/reportUsage";
// მოდულები ცალკე chunk-ებად: მთავარი გვერდი და შესვლა recharts-ს და სხვა მოდულების კოდს აღარ ტვირთავს.
const MarketingPage = lazy(() => import("./pages/marketing/MarketingPage").then((m) => ({ default: m.MarketingPage })));
const FinancePage = lazy(() => import("./pages/finance/FinancePage").then((m) => ({ default: m.FinancePage })));
const ItCrmPage = lazy(() => import("./pages/itcrm/ItCrmPage").then((m) => ({ default: m.ItCrmPage })));
const SalesPage = lazy(() => import("./pages/sales/SalesPage").then((m) => ({ default: m.SalesPage })));
const UsersAdmin = lazy(() => import("./pages/admin/Users").then((m) => ({ default: m.UsersAdmin })));
const BitrixAdmin = lazy(() => import("./pages/admin/Bitrix").then((m) => ({ default: m.BitrixAdmin })));
const StagesAdmin = lazy(() => import("./pages/admin/Bitrix").then((m) => ({ default: m.StagesAdmin })));
const FieldsAdmin = lazy(() => import("./pages/admin/Bitrix").then((m) => ({ default: m.FieldsAdmin })));
const MappingAdmin = lazy(() => import("./pages/admin/Bitrix").then((m) => ({ default: m.MappingAdmin })));
const AuditAdmin = lazy(() => import("./pages/admin/Audit").then((m) => ({ default: m.AuditAdmin })));
const UsageAdmin = lazy(() => import("./pages/admin/Usage").then((m) => ({ default: m.UsageAdmin })));
const ScheduleAdmin = lazy(() => import("./pages/admin/Bitrix").then((m) => ({ default: m.ScheduleAdmin })));

export default function App() {
  return <AuthProvider><Gate /><IdleLogout /></AuthProvider>;
}

function Gate() {
  const { loading, session, profile, needsPassword, profileLoading, profileError } = useAuth();
  const [path] = useRoute();
  if (isAuthConfirmPath(path)) {
    if (loading) return <Loading />;
    return <AuthConfirmPage />;
  }
  if (loading) return <Loading />;
  if (!isDemo) {
    if (needsPassword) return <SetPasswordPage />;
    if (!session) return <LoginPage />;
    // აქტიური პროფილი რჩება ეკრანზე, სანამ განახლება მიდის. NoAccess კი მხოლოდ დასრულებული პასუხის შემდეგ.
    if (profileLoading && (!profile || !profile.active)) return <Loading />;
    if (profileError && !profile) return <ProfileErrorPage />;
    if (!profile || !profile.active) return <NoAccessPage />;
  }
  if (!isDemo) return <MfaGate><Shell /></MfaGate>;
  return <Shell />;
}

const ICON: Record<string, string> = { home: "◐", sales: "▲", marketing: "◆", finance: "●", operations: "▣", itcrm: "⌘", admin: "✦" };

function useNarrow() {
  const [narrow, setNarrow] = useState(() => {
    try { return window.matchMedia(MOBILE_NAV_QUERY).matches; } catch { return false; }
  });
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_NAV_QUERY);
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return narrow;
}

function MenuGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function Shell() {
  const { profile, signOut } = useAuth();
  const [path] = useRoute();
  const seg = path.split("/").filter(Boolean);
  const top = seg[0] ?? "home";
  const isAdmin = canManageUsers(profile) || canSeeModule(profile, "admin");
  const managesUsers = canManageUsers(profile);
  const narrow = useNarrow();
  const [navOpen, setNavOpen] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("sidebar-collapsed") === "1"; } catch { return false; }
  });
  const toggle = () => {
    const v = !collapsed;
    setCollapsed(v);
    try { localStorage.setItem("sidebar-collapsed", v ? "1" : "0"); } catch { /* */ }
  };
  const closeNav = () => setNavOpen((open) => nextNavOpen(open, "close"));
  useEffect(() => { setNavOpen((open) => nextNavOpen(open, "navigate")); }, [path]);
  useEffect(() => { if (!narrow) setNavOpen(false); }, [narrow]);
  useEffect(() => {
    if (!narrow || !navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeNav(); };
    document.addEventListener("keydown", onKey);
    closeBtn.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [narrow, navOpen]);
  const who = profile?.full_name || profile?.email || "";
  const initials = (profile?.full_name || profile?.email || "?").split(/[\s.@]+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  const viewPath = usagePath(path);
  useEffect(() => { if (viewPath) void api.logView?.(viewPath); }, [viewPath]);
  const legacyDigital = legacySalesDigitalRedirect(`/${seg.join("/")}`);
  useEffect(() => { if (legacyDigital) go(legacyDigital); }, [legacyDigital]);

  let page: ReactNode;
  if (legacyDigital) page = canSee(profile, "marketing") ? <MarketingPage tab="digital" /> : <Home />;
  else if (top === "sales" && canSee(profile, "sales")) page = <SalesPage tab={seg[1] ?? "overview"} />;
  else if (top === "marketing" && canSee(profile, "marketing")) page = <MarketingPage tab={seg[1] ?? ""} />;
  else if (top === "finance" && canSee(profile, "finance")) page = <FinancePage tab={seg[1] ?? "payments"} />;
  else if (top === "operations" && canSee(profile, "operations")) page = <SoonModule moduleKey={top} />;
  else if (top === "itcrm" && canSee(profile, "itcrm")) page = <ItCrmPage tab={seg[1] ?? "d1"} />;
  else if (top === "admin" && isAdmin) page = <AdminPage tab={seg[1] ?? "users"} manageUsers={managesUsers} />;
  else page = <Home />;

  const desktopCollapsed = !narrow && collapsed;
  const Nav = ({ to, k, label, disabled, tag }: { to: string; k: string; label: string; disabled?: boolean; tag?: string }) => (
    <button className={`nav-item ${top === k ? "active" : ""} ${disabled ? "disabled" : ""}`} onClick={() => { if (disabled) return; go(to); setNavOpen((open) => nextNavOpen(open, "navigate")); }} disabled={disabled}
      title={desktopCollapsed ? (tag ? `${label} (${tag})` : label) : undefined} aria-label={label}>
      <span className="ico" aria-hidden>{ICON[k]}</span><span className="label">{label}</span>{tag && <span className="tag">{tag}</span>}
    </button>
  );

  return (
    <>
      {isDemo && <div className="demo-banner">სადემონსტრაციო რეჟიმი — გამოგონილი მონაცემები. {configured ? <a href={location.pathname}>რეალურ რეჟიმზე გადასვლა</a> : "Supabase ჯერ არ არის დაკავშირებული (config.js)."}
        <label> როლის გადახედვა
          <select aria-label="სადემონსტრაციო როლი" value={profile?.id ?? "u0"} onChange={(e) => setDemoUser(e.target.value)}>
            {demoUsers.map((user) => <option key={user.id} value={user.id}>{user.full_name} · {ROLE_LABEL[user.role] ?? user.role}</option>)}
          </select>
        </label>
      </div>}
      <div className={shellClassName({ collapsed, narrow, navOpen })}>
        <div className="nav-scrim">
        {narrow && navOpen && <button type="button" className="nav-backdrop" aria-label="მენიუს დახურვა" onClick={closeNav} />}
        <aside className="sidebar" id="app-sidebar" aria-label="მთავარი მენიუ" aria-hidden={narrow && !navOpen ? true : undefined}>
          <div className="side-head">
            <a href="#/" aria-label="მთავარი" className="logo-link" onClick={closeNav}>
              <img className="logo" src="./brand/logo-light.png" alt="Biograpi Living" />
              <span className="logo-mini" aria-hidden>B</span>
            </a>
            <button className="collapse-btn" onClick={toggle} aria-label={collapsed ? "მენიუს გაშლა" : "მენიუს შეკეცვა"} title={collapsed ? "მენიუს გაშლა" : "მენიუს შეკეცვა"} aria-expanded={!collapsed}>
              {collapsed ? "»" : "«"}
            </button>
            <button ref={closeBtn} type="button" className="drawer-close" onClick={closeNav} aria-label="მენიუს დახურვა">
              <CloseGlyph />
            </button>
          </div>
          <Nav to="/" k="home" label="მთავარი" />
          <div className="section caps">მიმართულებები</div>
          {MODULES.map((m) => canSee(profile, m.key) && <Nav key={m.key} to={`/${m.key}`} k={m.key} label={m.name} tag={moduleSoonTag(m.enabled)} />)}
          {isAdmin && <><div className="section caps">მართვა</div><Nav to="/admin" k="admin" label="ადმინისტრირება" /></>}
          <div className="me">
            <span className="avatar" title={`${who} · ${ROLE_LABEL[profile?.role ?? ""] ?? "მომხმარებელი"}`} aria-hidden>{initials}</span>
            <div className="me-text">
              <b>{who}</b>
              <span style={{ opacity: .65, fontSize: 12 }}>{ROLE_LABEL[profile?.role ?? ""] ?? "მომხმარებელი"}</span>
            </div>
            <div className="account-actions">
              <ChangePasswordButton />
              <button className="btn sm logout" onClick={signOut} title="გასვლა" aria-label="გასვლა">
                <span className="logout-ico" aria-hidden>⎋</span><span className="label">გასვლა</span>
              </button>
            </div>
          </div>
        </aside>
        </div>
        <main className="main">
          <header className="topbar">
            <button type="button" className="menu-btn" aria-label={navOpen ? "მენიუს დახურვა" : "მენიუს გახსნა"} aria-expanded={navOpen} aria-controls="app-sidebar" onClick={() => setNavOpen((open) => nextNavOpen(open, "toggle"))}>
              <MenuGlyph />
            </button>
            <a href="#/" className="mobile-logo" onClick={closeNav}>
              <img src="./brand/logo-hero.png" alt="Biograpi Living" />
            </a>
            <span className="topbar-title">ანგარიშები</span>
            <NotificationBell />
          </header>
          <Suspense fallback={<Loading />}>{page}</Suspense>
        </main>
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

type AdminTab = "users" | "usage" | "audit" | "bitrix" | "stages" | "fields" | "mapping" | "schedule";
function AdminPage({ tab, manageUsers }: { tab: string; manageUsers: boolean }) {
  const t = (["users", "usage", "audit", "bitrix", "stages", "fields", "mapping", "schedule"].includes(tab) ? tab : "users") as AdminTab;
  return (
    <>
      <div className="page-head"><div><h1>ადმინისტრირება</h1><p className="muted">მომხმარებლები, წვდომები და Bitrix24-ის ინტეგრაცია</p></div></div>
      {!manageUsers ? <p className="empty">ადმინისტრირების მოდული ჩართულია, მაგრამ მომხმარებლების მართვა, ექსპორტის პოლიტიკა და Bitrix24-ის სინქრონიზაცია მხოლოდ სუპერ ადმინისტრატორს შეუძლია.</p> : <>
      <div className="admin-tabs"><Tabs<AdminTab> value={t} onChange={(v) => go(`/admin/${v}`)} items={[["users", "მომხმარებლები"], ["usage", "გამოყენება"], ["audit", "ჟურნალი"], ["bitrix", "Bitrix24 სინქრონიზაცია"], ["stages", "ეტაპები"], ["fields", "ველები"], ["mapping", "წყაროები / პროექტები"], ["schedule", "სამუშაო დრო"]]} /></div>
      {t === "users" && <UsersAdmin />}
      {t === "usage" && <UsageAdmin />}
      {t === "audit" && <AuditAdmin />}
      {t === "bitrix" && <BitrixAdmin />}
      {t === "stages" && <StagesAdmin />}
      {t === "fields" && <FieldsAdmin />}
      {t === "mapping" && <MappingAdmin />}
      {t === "schedule" && <ScheduleAdmin />}
      </>}
    </>
  );
}
