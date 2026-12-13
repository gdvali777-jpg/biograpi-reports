import { FormEvent, useState } from "react";
import { supabase } from "../lib/supabase";
import { passwordError, passwordUpdateMessage } from "../lib/domain";
import { Alert, Modal } from "./ui";

export function ChangePasswordButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn sm" type="button" onClick={() => setOpen(true)} title="პაროლის შეცვლა" aria-label="პაროლის შეცვლა">
        <span className="logout-ico" aria-hidden>∗</span><span className="label">პაროლის შეცვლა</span>
      </button>
      {open && <ChangePasswordModal onClose={() => setOpen(false)} />}
    </>
  );
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const problem = passwordError(pw, pw2);
    if (problem) { setErr(problem); setOk(null); return; }
    if (!supabase) { setErr("სადემონსტრაციო რეჟიმში პაროლის შეცვლა არ ინახება"); setOk(null); return; }
    setBusy(true); setErr(null); setOk(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { setErr(passwordUpdateMessage(error.message)); return; }
    setOk("პაროლი შეიცვალა");
    setPw(""); setPw2("");
  }

  return (
    <Modal title="პაროლის შეცვლა" onClose={onClose} actions={<>
      <button className="btn" type="button" onClick={onClose}>{ok ? "დახურვა" : "გაუქმება"}</button>
      {!ok && <button className="btn primary" type="button" disabled={busy} onClick={() => submit()}>{busy ? "…" : "შენახვა"}</button>}
    </>}>
      <form className="stack" onSubmit={submit}>
        <button type="submit" hidden disabled={busy || !!ok} />
        <p className="muted" style={{ margin: 0 }}>ახალი პაროლი მაშინვე ამოქმედდება ამ ანგარიშზე.</p>
        {err && <Alert kind="err">{err}</Alert>}
        {ok && <Alert kind="ok">{ok}</Alert>}
        {!ok && <>
          <label className="field">ახალი პაროლი <span className="hint">მინიმუმ 8 სიმბოლო</span>
            <input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="field">გაიმეორე პაროლი
            <input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
        </>}
      </form>
    </Modal>
  );
}
