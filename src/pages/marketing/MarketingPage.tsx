import { useEffect, useMemo } from "react";
import { useAuth } from "../../auth";
import { Tabs } from "../../components/ui";
import { DataFreshness } from "../../components/DataFreshness";
import { canSeeReport, type ReportKey } from "../../lib/domain";
import { go } from "../../router";
import { DigitalSalesReport } from "../sales/DigitalSales";
import { MarketingAnalytics } from "./MarketingAnalytics";
import { Client360Report } from "./Client360";

type Tab = "digital" | "analytics" | "client360";

const TABS: [Tab, string, ReportKey][] = [
  ["digital", "დიჯიტალ გაყიდვები", "digital_sales"],
  ["analytics", "მარკეტინგის ანალიტიკა", "marketing_analytics"],
  ["client360", "Client 360 View", "marketing_client360"],
];

export function MarketingPage({ tab }: { tab: string }) {
  const { profile } = useAuth();
  const visibleTabs = TABS.filter(([, , report]) => canSeeReport(profile, report));
  const allowed = useMemo(() => new Set(visibleTabs.map(([key]) => key)), [profile]);
  useEffect(() => {
    if (visibleTabs.length && !allowed.has(tab as Tab)) go(`/marketing/${visibleTabs[0][0]}`);
  }, [tab, profile]);

  const t = (allowed.has(tab as Tab) ? tab : visibleTabs[0]?.[0] ?? "digital") as Tab;
  const head = t === "analytics"
    ? { title: "მარკეტინგის ანალიტიკა", sub: "ლიდი — შექმნის თარიღი. კოჰორტის გაყიდვა — იმავე ლიდების ხელშეკრულება. ხელშეკრულებით გაყიდვა — ხელშეკრულების თარიღი. USD" }
    : t === "client360"
      ? { title: "Client 360 View", sub: "გაყიდვის 4 ეტაპზე მყოფი გარიგებების კლიენტები (დახარვეზებული, გადასამოწმებელი, გადამოწმებული/პირველი ტრანში, დასრულება) · პერიოდი — ხელშეკრულების თარიღით · USD" }
      : { title: "მარკეტინგი", sub: "დიჯიტალ გაყიდვები · კოჰორტა და თვის აქტივობა" };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{head.title}</h1>
          <p className="muted">{head.sub}</p>
          <DataFreshness />
        </div>
      </div>
      {visibleTabs.length > 0 && <Tabs<Tab> value={t} onChange={(value) => go(`/marketing/${value}`)} items={visibleTabs.map(([key, label]) => [key, label])} />}
      {!visibleTabs.length && <div className="empty">ამ ანგარიშებზე წვდომა არ გაქვთ. სუპერ ადმინს შეუძლია რეპორტის ჩართვა.</div>}
      {t === "digital" && allowed.has("digital") && <DigitalSalesReport />}
      {t === "analytics" && allowed.has("analytics") && <MarketingAnalytics />}
      {t === "client360" && allowed.has("client360") && <Client360Report />}
    </>
  );
}
