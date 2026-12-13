import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MOBILE_NAV_QUERY } from "../lib/shellNav";
import {
  UNSPECIFIED_SOURCE,
  commitSourceSelection,
  sourceApplyLabel,
  sourceTriggerLabel,
  type SourceOption,
} from "../lib/sourceFilter";

function useNarrow() {
  const [narrow, setNarrow] = useState(() => {
    try { return window.matchMedia(MOBILE_NAV_QUERY).matches; } catch { return false; }
  });
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_NAV_QUERY);
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);
  return narrow;
}

export function SourceMultiSelect({ options, value, onChange }: {
  options: readonly SourceOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const narrow = useNarrow();
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const optionKeys = options.map((option) => option.key);
  const valueKey = JSON.stringify(value);

  const close = () => setOpen(false);
  const openPanel = () => {
    setDraft([...value]);
    setQuery("");
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    setDraft([...value]);
    // გარე გასუფთავება (გლობალური ✕) ღია დრაფტსაც აბრუნებს ცარიელ არჩევანზე.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, valueKey]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !narrow) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open, narrow]);

  useLayoutEffect(() => {
    if (!open || narrow) return;
    const place = () => {
      const anchor = rootRef.current;
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const rect = anchor.getBoundingClientRect();
      const width = 300;
      const margin = 8;
      let left = rect.left;
      if (left + width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - margin - width);
      panel.style.top = `${Math.round(rect.bottom + 6)}px`;
      panel.style.left = `${Math.round(left)}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, narrow]);

  const needle = query.trim().toLocaleLowerCase("ka");
  const visible = needle ? options.filter((option) => option.key.toLocaleLowerCase("ka").includes(needle)) : options;
  const named = visible.filter((option) => option.key !== UNSPECIFIED_SOURCE);
  const unspecified = visible.find((option) => option.key === UNSPECIFIED_SOURCE);
  const picked = new Set(draft);

  const toggle = (key: string) => {
    setDraft((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
  };
  const apply = () => {
    const next = commitSourceSelection(draft, optionKeys);
    if (next.length !== value.length || next.some((key, index) => key !== value[index])) onChange(next);
    setOpen(false);
  };

  const panel = (
    <div
      ref={panelRef}
      className={narrow ? "source-sheet" : "source-popover"}
      role="dialog"
      aria-modal="true"
      aria-labelledby={narrow ? titleId : undefined}
      aria-label={narrow ? undefined : "წყაროს არჩევა"}
    >
      <div className="source-head">
        {narrow && (
          <div className="source-title-row">
            <h2 id={titleId}>წყაროს არჩევა</h2>
            <button type="button" className="source-close" aria-label="დახურვა" onClick={close}>×</button>
          </div>
        )}
        <input
          ref={searchRef}
          className="input source-search"
          placeholder="ძებნა..."
          aria-label="ძებნა"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="source-actions">
          <button type="button" className="source-action" onClick={() => setDraft(optionKeys)}>ყველა</button>
          <button type="button" className="source-action" onClick={() => setDraft([])}>გასუფთავება ×</button>
        </div>
      </div>
      <div className="source-list" role="group" aria-label="წყაროები">
        {named.map((option) => (
          <SourceRow key={option.key} option={option} checked={picked.has(option.key)} onToggle={toggle} />
        ))}
        {unspecified && named.length > 0 && <div className="source-divider" />}
        {unspecified && <SourceRow option={unspecified} checked={picked.has(unspecified.key)} onToggle={toggle} />}
        {visible.length === 0 && <div className="source-empty">არაფერი მოიძებნა</div>}
      </div>
      <div className="source-foot">
        <button type="button" className="btn primary source-apply" onClick={apply}>{sourceApplyLabel(draft, optionKeys)}</button>
        <button type="button" className="btn source-cancel" onClick={close}>გაუქმება</button>
      </div>
    </div>
  );

  return (
    <div className="source-filter" ref={rootRef}>
      <button
        type="button"
        className={`source-trigger${value.length ? " has-clear" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={value.length >= 2 ? `წყარო, ${value.length} არჩეული` : sourceTriggerLabel(value)}
        onClick={() => (open ? close() : openPanel())}
      >
        <span className="source-trigger-text">{sourceTriggerLabel(value)}</span>
        {value.length >= 2 && <span className="source-badge">{value.length}</span>}
        {value.length === 0 && <span className="source-caret" aria-hidden="true">⌄</span>}
      </button>
      {value.length > 0 && (
        <button type="button" className="source-clear" aria-label="წყაროს გასუფთავება" onClick={() => { onChange([]); setOpen(false); }}>×</button>
      )}
      {open && createPortal(
        narrow
          ? <>
              <div className="source-backdrop" onMouseDown={close} />
              {panel}
            </>
          : panel,
        document.body,
      )}
    </div>
  );
}

function SourceRow({ option, checked, onToggle }: { option: SourceOption; checked: boolean; onToggle: (key: string) => void }) {
  return (
    <label className="source-option">
      <input type="checkbox" checked={checked} onChange={() => onToggle(option.key)} />
      <span className="source-option-label">{option.key}</span>
      <span className="source-count">{option.count}</span>
    </label>
  );
}
