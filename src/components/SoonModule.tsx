import { MODULES } from "../lib/types";
import { SOON_BADGE, soonModule } from "../lib/soonModules";

const MARK: Record<string, string> = { marketing: "◆", finance: "●", operations: "▣" };

export function SoonModule({ moduleKey }: { moduleKey: string }) {
  const mod = MODULES.find((item) => item.key === moduleKey);
  const copy = soonModule(moduleKey);
  const title = copy?.title ?? mod?.name ?? "მოდული";
  const description = copy?.description ?? "მოდული მზადდება — მონაცემთა წყაროებს და მეტრიკებს შემდეგ ეტაპზე დავამატებთ.";
  return (
    <div className="soon">
      <article className="card soon-card" aria-labelledby={`soon-${moduleKey}`}>
        <div className="soon-mark" aria-hidden="true"><span>{MARK[moduleKey] ?? "✦"}</span></div>
        <p className="pill soon-badge">{copy?.badge ?? SOON_BADGE}</p>
        <h1 id={`soon-${moduleKey}`}>{title}</h1>
        <p className="muted">{description}</p>
      </article>
    </div>
  );
}
