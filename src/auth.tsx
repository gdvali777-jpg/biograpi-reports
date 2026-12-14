import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isLegacyImplicitFragment, legacyImplicitTokens, legacyNeedsPassword } from "./lib/authFlow";
import { isDemo, supabase } from "./lib/supabase";
import { demoUsers } from "./lib/demo";
import { setDemoActor } from "./lib/demoSession";
import { canSeeModule } from "./lib/domain";
import { idbClear } from "./lib/idbcache";
import { api } from "./lib/api";
import { Profile } from "./lib/types";

type AuthState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  needsPassword: boolean;            // მოწვევის/აღდგენის ბმულიდან შემოსვლა — პაროლი უნდა დააყენოს
  acceptAuthLink: () => Promise<void>;
  passwordDone: () => void;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const Ctx = createContext<AuthState>(null as any);
export const useAuth = () => useContext(Ctx);

const DEMO_KEY = "biograpi-demo-user";
function demoProfile(id?: string | null): Profile {
  return demoUsers.find((user) => user.id === (id || readDemoId())) ?? demoUsers[0];
}
function readDemoId() {
  try { return sessionStorage.getItem(DEMO_KEY) || "u0"; } catch { return "u0"; }
}
export function setDemoUser(id: string) {
  try { sessionStorage.setItem(DEMO_KEY, id); } catch { /* */ }
  window.dispatchEvent(new CustomEvent("demo-user", { detail: id }));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(!isDemo);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(isDemo ? demoProfile() : null);
  const [needsPassword, setNeedsPassword] = useState(() => legacyNeedsPassword(location.hash, location.search));
  const sessionRef = useRef<Session | null>(null);
  const profileGen = useRef(0);

  function rememberSession(next: Session | null) {
    sessionRef.current = next;
    setSession(next);
  }

  async function loadProfile(s: Session | null) {
    const gen = ++profileGen.current;
    if (!supabase || !s) {
      if (gen === profileGen.current) setProfile(null);
      return;
    }
    const { data } = await supabase.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    if (gen !== profileGen.current) return;
    setProfile((data as Profile) ?? null);
  }

  async function reloadProfile() {
    let next = sessionRef.current;
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session) next = data.session;
    }
    rememberSession(next);
    await loadProfile(next);
  }

  useEffect(() => {
    if (isDemo) setDemoActor(profile);
    api.noteAccess(profile);
  }, [profile]);

  useEffect(() => {
    if (!isDemo) return;
    const on = (event: Event) => setProfile(demoProfile((event as CustomEvent<string>).detail));
    window.addEventListener("demo-user", on);
    return () => window.removeEventListener("demo-user", on);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    const tokens = legacyImplicitTokens(location.hash);
    const legacy = isLegacyImplicitFragment(location.hash);
    const pending = tokens ? supabase.auth.setSession(tokens) : supabase.auth.getSession();
    pending.then(async (result) => {
      if (!alive) return;
      if (legacy) history.replaceState(null, "", `${location.pathname}${location.search}#/`);
      const next = result.data?.session ?? null;
      rememberSession(next);
      await loadProfile(next);
      if (alive) setLoading(false);
    }).catch(() => { if (alive) setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setNeedsPassword(true);
      if (event === "SIGNED_OUT" || ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && !s)) {
        void idbClear();
        api.invalidate();
      }
      sessionRef.current = s;
      setSession(s);
      setTimeout(() => { void loadProfile(s); }, 0);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  async function clearLocalAuthCache() {
    await idbClear();
    api.invalidate();
  }

  const value: AuthState = {
    loading, session, profile, needsPassword,
    acceptAuthLink: async () => {
      try {
        await idbClear();
      } catch {
        // სესია უკვე ჩანაცვლებულია. ქეშის შეცდომის ტანს არ ვლოგავთ — შეიძლება სესიის კვალი იყოს.
      }
      try {
        api.invalidate();
      } catch {
        // იგივე: დადასტურება გრძელდება.
      }
      setProfile(null);
      setNeedsPassword(true);
      await reloadProfile();
    },
    passwordDone: () => { setNeedsPassword(false); history.replaceState(null, "", location.pathname + "#/"); },
    signOut: async () => {
      await clearLocalAuthCache();
      if (supabase) await supabase.auth.signOut();
      setProfile(isDemo ? demoProfile() : null);
      location.hash = "#/";
    },
    reloadProfile,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const canSee = (p: Profile | null, module: string) => canSeeModule(p, module);
