import { useEffect, useMemo } from "react";
import { useAuth } from "../../auth";
import { Tabs } from "../../components/ui";
import { canSeeReport, type ReportKey } from "../../lib/domain";
import { go } from "../../router";
import { DigitalSalesReport } from "../sales/DigitalSales";

type Tab = "digital";

/** შემდეგი ტაბები (Overview, Channels) აქვე დაჯდება, გაყიდვების ტაბების მსგავსად. */
const TABS: [Tab, string, ReportKey][] = [
  ["digital", "დიჯიტალ გაყიდვები", "digital_sales"],
];

export function MarketingPage({ tab }: { tab: string }) {
  const { profile } = useAuth();
  const visibleTabs = TABS.filter(([, , report]) => canSeeReport(profile, report));
  const allowed = useMemo(() => new Set(visibleTabs.map(([key]) => key)), [profile]);
  useEffect(() => {
    if (visibleTabs.length && !allowed.has(tab as Tab)) go(`/marketing/${visibleTabs[0][0]}`);
  }, [tab, profile]);

  const t = (allowed.has(tab as Tab) ? tab : visibleTabs[0]?.[0] ?? "digital") as Tab;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>მარკეტინგი</h1>
          <p className="muted">დიჯიტალ გაყიდვები · კოჰორტა და თვის აქტივობა</p>
        </div>
      </div>
      {visibleTabs.length > 0 && <Tabs<Tab> value={t} onChange={(value) => go(`/marketing/${value}`)} items={visibleTabs.map(([key, label]) => [key, label])} />}
      {!visibleTabs.length && <div className="empty">ამ ანგარიშებზე წვდომა არ გაქვთ. სუპერ ადმინს შეუძლია რეპორტის ჩართვა.</div>}
      {t === "digital" && allowed.has("digital") && <DigitalSalesReport />}
    </>
  );
}
