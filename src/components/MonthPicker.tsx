import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { georgianMonthLabel, type MonthGroup } from "../lib/monthPicker";

export type MonthExtra = { value: string; label: string };

function panelBox(rect: DOMRect): { top: number; left: number; width: number } {
  const margin = 8;
  const width = Math.min(320, Math.max(rect.width, 240), window.innerWidth - margin * 2);
  let left = rect.left;
  if (left + width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - margin - width);
  return { top: rect.bottom + 4, left, width };
}

export function MonthPicker({
  groups,
  value,
  onChange,
  ariaLabel = "თვე",
  className = "",
  extra = [],
}: {
  groups: readonly MonthGroup[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  extra?: readonly MonthExtra[];
}) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0, width: 240 });
  const selected = groups.flatMap((group) => group.months).find((month) => month.value === value)
    ?? extra.find((item) => item.value === value);
  const label = selected?.label ?? (value ? georgianMonthLabel(value) : "");

  const place = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setBox(panelBox(rect));
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  const panel = (
    <div
      ref={panelRef}
      id={panelId}
      className="month-picker-panel"
      role="listbox"
      aria-label={ariaLabel}
      style={{ top: box.top, left: box.left, width: box.width }}
    >
      {groups.map((group) => (
        <div key={group.year} role="group" aria-label={group.year}>
          <div className="month-picker-year">{group.year}</div>
          {group.months.map((month) => (
            <button
              key={month.value}
              type="button"
              role="option"
              className={month.value === value ? "month-picker-option on" : "month-picker-option"}
              aria-selected={month.value === value}
              aria-current={month.current ? "date" : undefined}
              data-month={month.value}
              onClick={() => choose(month.value)}
            >
              {month.label}
            </button>
          ))}
        </div>
      ))}
      {extra.length > 0 && (
        <div className="month-picker-extra" role="group" aria-label="სხვა პერიოდი">
          {extra.map((item) => (
            <button
              key={item.value}
              type="button"
              role="option"
              className={item.value === value ? "month-picker-option on" : "month-picker-option"}
              aria-selected={item.value === value}
              data-month={item.value}
              onClick={() => choose(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className={`month-picker${className ? ` ${className}` : ""}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="input month-picker-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (!open) place();
          setOpen((current) => !current);
        }}
      >
        <span className="month-picker-value">{label}</span>
        <span className="month-picker-caret" aria-hidden="true">⌄</span>
      </button>
      {open && createPortal(panel, document.body)}
    </div>
  );
}
