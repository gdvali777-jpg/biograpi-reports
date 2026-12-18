import { describe, expect, it } from "vitest";
import { MODULES } from "./types";
import {
  MODULE_KEYS,
  REPORT_KEYS,
  REPORT_MODULE,
  SYNC_BUDGET_MS,
  SYNC_CONTINUATION_LIMIT,
  authLinkKind,
  isValidEmail,
  passwordError,
  passwordUpdateMessage,
  protectedSuperAdminUpdateNarrows,
  roleForNewUser,
  syncCallShouldContinue,
  syncProgressText,
} from "./domain";

const fullAccess = {
  role: "super_admin",
  active: true,
  modules: [...MODULE_KEYS],
  reports: [...REPORT_KEYS],
  project_scope: [] as string[],
  can_export: true,
  can_view_pii: true,
};

describe("დაცული სუპერ ადმინის შენახვა", () => {
  it("სახელის შეცვლა და სრული წვდომის ხელახლა შენახვა დაშვებულია", () => {
    expect(protectedSuperAdminUpdateNarrows({ full_name: "გიორგი დვალი" })).toBe(false);
    expect(protectedSuperAdminUpdateNarrows(fullAccess)).toBe(false);
    expect(protectedSuperAdminUpdateNarrows({ ...fullAccess, role: "admin" })).toBe(false);
    expect(protectedSuperAdminUpdateNarrows({ ...fullAccess, project_scope: ["  "] })).toBe(false);
  });

  it("როლის, სტატუსის ან უფლების რეალური შევიწროება უარყოფილია", () => {
    expect(protectedSuperAdminUpdateNarrows({ role: "viewer" })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ role: "" })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ role: 1 })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ active: false })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ can_export: false })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ can_view_pii: false })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ modules: MODULE_KEYS.slice(0, -1) })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ modules: "sales" })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ reports: ["overview"] })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ project_scope: ["HISNI"] })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ ...fullAccess, can_export: false })).toBe(true);
  });
});

describe("digital_sales მარკეტინგშია", () => {
  it("ადმინის რეპორტი მარკეტინგის მოდულს მიყვება და მოდული აქტიურია", () => {
    expect(REPORT_MODULE.digital_sales).toBe("marketing");
    expect(REPORT_KEYS).toContain("digital_sales");
    expect(MODULE_KEYS).toContain("marketing");
    expect(MODULES.find((item) => item.key === "marketing")?.enabled).toBe(true);
    expect(MODULES.find((item) => item.key === "finance")?.enabled).toBe(true); // 18.12.2026: ფინანსები — „ჩარიცხვები“
    expect(MODULES.find((item) => item.key === "operations")?.enabled).toBe(false);
  });
});

describe("პაროლი და ახალი მომხმარებლის როლი", () => {
  it("პაროლი მინიმუმ 8 სიმბოლოა და გამეორებას ემთხვევა", () => {
    expect(passwordError("1234567")).toBe("პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს");
    expect(passwordError("1234567", "1234567")).toBe("პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს");
    expect(passwordError("12345678")).toBeNull();
    expect(passwordError("12345678", "12345678")).toBeNull();
    expect(passwordError("12345678", "abcdefgh")).toBe("პაროლები არ ემთხვევა");
    expect(passwordUpdateMessage("New password should be different from the old password.")).toBe("ახალი პაროლი ძველისგან უნდა განსხვავდებოდეს");
    expect(passwordUpdateMessage("Auth session missing!")).toBe("სესია ვერ მოიძებნა — თავიდან შედი");
    expect(passwordUpdateMessage("ქსელი გაწყდა")).toBe("ქსელი გაწყდა");
    expect(isValidEmail("  user@biograpi.ge ")).toBe(true);
    expect(isValidEmail("არასწორი")).toBe(false);
  });

  it("სუპერ ადმინის როლს მხოლოდ სუპერ ადმინი ანიჭებს, დაცული ელ-ფოსტა კი ყოველთვის სუპერ ადმინია", () => {
    expect(roleForNewUser({ email: "g.dvali@biograpi.ge", requestedRole: "viewer", callerEmail: "admin@biograpi.ge", callerRole: "super_admin" })).toEqual({ role: "super_admin" });
    expect(roleForNewUser({ email: "staff@biograpi.ge", requestedRole: "super_admin", callerRole: "super_admin" })).toEqual({ role: "super_admin" });
    expect(roleForNewUser({ email: "staff@biograpi.ge", requestedRole: "department_head", callerRole: "executive" })).toEqual({ role: "department_head" });
    expect(roleForNewUser({ email: "staff@biograpi.ge", requestedRole: "super_admin", callerRole: "executive" })).toEqual({ error: "სუპერ ადმინის შექმნა მხოლოდ სუპერ ადმინს შეუძლია" });
    expect(roleForNewUser({ email: "G.DVALI@biograpi.ge", requestedRole: "viewer", callerRole: "viewer" })).toEqual({ error: "სუპერ ადმინის შექმნა მხოლოდ სუპერ ადმინს შეუძლია" });
    expect(roleForNewUser({ email: "staff@biograpi.ge", requestedRole: "viewer", callerEmail: "g.dvali@biograpi.ge", callerRole: "viewer" })).toEqual({ role: "viewer" });
  });

  it("დადასტურებულ მომხმარებელს აღდგენის ბმული სჭირდება, ახალს — მოწვევის", () => {
    expect(authLinkKind({})).toBe("invite");
    expect(authLinkKind({ email_confirmed_at: null, last_sign_in_at: null })).toBe("invite");
    expect(authLinkKind({ email_confirmed_at: "2026-12-01" })).toBe("recovery");
    expect(authLinkKind({ confirmed_at: "2026-12-01" })).toBe("recovery");
    expect(authLinkKind({ last_sign_in_at: "2026-12-01" })).toBe("recovery");
  });
});

describe("Bitrix სინქრონიზაციის ბიუჯეტი", () => {
  it("გამოძახება 25 წამია, გაგრძელებების ჭერი კი ძველ ჯამურ დროს ინარჩუნებს", () => {
    expect(SYNC_BUDGET_MS).toBe(25_000);
    expect(SYNC_CONTINUATION_LIMIT).toBe(176);
    expect(SYNC_CONTINUATION_LIMIT).toBeGreaterThan(40);
    expect(SYNC_CONTINUATION_LIMIT * SYNC_BUDGET_MS).toBeGreaterThanOrEqual(40 * 110_000);
  });

  it("ციკლი ჩერდება დასრულებაზე, დაკავებულ საკეტზე და ჭერზე", () => {
    expect(syncCallShouldContinue({ calls: 0 })).toBe(true);
    expect(syncCallShouldContinue({ done: false, busy: false, calls: SYNC_CONTINUATION_LIMIT - 1 })).toBe(true);
    expect(syncCallShouldContinue({ calls: SYNC_CONTINUATION_LIMIT })).toBe(false);
    expect(syncCallShouldContinue({ done: true, calls: 1 })).toBe(false);
    expect(syncCallShouldContinue({ busy: true, calls: 1 })).toBe(false);
    expect(syncCallShouldContinue({ calls: 2, limit: 2 })).toBe(false);
    expect(syncProgressText({ step: 3, phase: "deals", deals: 120 })).toBe("მიმდინარეობს… ნაბიჯი 3, ეტაპი: deals, გარიგებები: 120");
    expect(syncProgressText({ step: 1 })).toBe("მიმდინარეობს… ნაბიჯი 1, ეტაპი: —, გარიგებები: 0");
  });
});
