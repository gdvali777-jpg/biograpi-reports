import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth";
import { isDemo } from "../lib/supabase";
import { idleState, readLastActivity, writeLastActivity, type IdleState } from "../lib/idle";

const EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"] as const;

/** 20 წუთი უმოქმედობის შემდეგ მომხმარებელი ავტომატურად გადის; ბოლო წუთზე ჩანს გაფრთხილება. */
export function IdleLogout() {
  const { session, signOut } = useAuth();
  if (isDemo || !session) return null;
  return <IdleTimer onExpire={signOut} />;
}

export function IdleTimer({ onExpire }: { onExpire: () => void | Promise<void> }) {
  const [state, setState] = useState<IdleState>({ kind: "active" });
  const lastWrite = useRef(0);
  const done = useRef(false);
  const expire = useRef(onExpire);
  expire.current = onExpire;

  useEffect(() => {
    const mark = () => {
      const now = Date.now();
      if (now - lastWrite.current < 2000) return;
      lastWrite.current = now;
      writeLastActivity(now);
    };
    lastWrite.current = 0;
    mark();
    const tick = () => {
      const s = idleState(Date.now(), readLastActivity(Date.now()));
      setState((prev) => (prev.kind === s.kind && (s.kind !== "warn" || (prev.kind === "warn" && prev.secondsLeft === s.secondsLeft)) ? prev : s));
      if (s.kind === "expired" && !done.current) {
        done.current = true;
        void expire.current();
      }
    };
    EVENTS.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    document.addEventListener("visibilitychange", tick);
    const id = window.setInterval(tick, 1000);
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, mark));
      document.removeEventListener("visibilitychange", tick);
      window.clearInterval(id);
    };
  }, []);

  if (state.kind !== "warn") return null;
  const stay = () => { lastWrite.current = Date.now(); writeLastActivity(lastWrite.current); setState({ kind: "active" }); };
  return (
    <div className="overlay center" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
      <div className="modal">
        <h2 id="idle-title">სესია მალე დასრულდება</h2>
        <p>უმოქმედობის გამო სისტემიდან ავტომატურად გახვალთ {state.secondsLeft} წამში.</p>
        <div className="actions">
          <button className="btn" onClick={() => void onExpire()}>გასვლა</button>
          <button className="btn primary" autoFocus onClick={stay}>დარჩენა</button>
        </div>
      </div>
    </div>
  );
}
