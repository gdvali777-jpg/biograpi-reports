import { createContext, useContext } from "react";
import { Calendar } from "../../lib/worktime";
import { EnrichedDeal } from "../../lib/metrics";
import { SalesData } from "../../lib/types";

export type SalesCtx = {
  data: SalesData; cal: Calendar; all: EnrichedDeal[]; base: EnrichedDeal[];
  deals: EnrichedDeal[]; sales: EnrichedDeal[]; booked: EnrichedDeal[]; /** ჯავშნის თარიღით პერიოდში, მაგრამ ახლა Trash-შია — დაჯავშნილში არ ითვლება. */ bookedTrash?: number; cancels: EnrichedDeal[]; changes: EnrichedDeal[];
  from: string; to: string; openDeal: (id: number) => void;
};
export const SalesContext = createContext<SalesCtx>(null as any);
export const useSales = () => useContext(SalesContext);

export const FUNNEL_RAMP = ["#d98a80", "#c9594d", "#b63a32", "#7d241f"];
export const SERIES = { primary: "#1a1120", accent: "#b63a32" };

export function ChartTip({ active, payload, label, fmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <b>{label}</b>
      {payload.map((p: any) => (
        <div key={p.dataKey}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: p.color ?? p.payload?.fill, marginRight: 6 }} />{p.name}: {fmt ? fmt(p.value, p) : p.value}</div>
      ))}
    </div>
  );
}

export const axisProps = { tick: { fill: "#625a68", fontSize: 11 }, axisLine: { stroke: "#ddd4b2" }, tickLine: false } as const;
