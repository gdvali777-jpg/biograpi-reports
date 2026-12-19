import { describe, expect, it } from "vitest";
import type { AdminUser } from "./types";
import { accessSummary, filterUsers, userState, visibleReports, EMPTY_USER_FILTER } from "./adminView";

const u = (p: Partial<AdminUser>): AdminUser => ({
  id: p.id ?? "x", email: p.email ?? "x@biograpi.ge", full_name: p.full_name ?? "", role: p.role ?? "viewer",
  modules: p.modules ?? ["sales"], reports: p.reports ?? ["overview"], project_scope: p.project_scope ?? [],
  can_export: p.can_export ?? false, can_view_pii: p.can_view_pii ?? false, active: p.active ?? true, ...p,
} as AdminUser);

describe("admin users view", () => {
  it("knows who never signed in", () => {
    expect(userState(u({ confirmed_at: "2026-12-01", last_sign_in_at: undefined }))).toBe("never");
    expect(userState(u({ confirmed_at: undefined, last_sign_in_at: undefined }))).toBe("invited");
    expect(userState(u({ active: false }))).toBe("disabled");
    expect(userState(u({ last_sign_in_at: "2026-12-18" }))).toBe("active");
  });
  it("searches by name or email and filters by role and state", () => {
    const list = [u({ id: "1", full_name: "ნინო", email: "nino@biograpi.ge" }), u({ id: "2", full_name: "დათო", email: "d@biograpi.ge", role: "executive", last_sign_in_at: "x" })];
    expect(filterUsers(list, { ...EMPTY_USER_FILTER, q: "nino" }).map((x) => x.id)).toEqual(["1"]);
    expect(filterUsers(list, { ...EMPTY_USER_FILTER, role: "executive" }).map((x) => x.id)).toEqual(["2"]);
    expect(filterUsers(list, { ...EMPTY_USER_FILTER, state: "invited" }).map((x) => x.id)).toEqual(["1"]);
  });
  it("shows the protected owner as super admin with full access", () => {
    const s = accessSummary(u({ email: "g.dvali@biograpi.ge", role: "viewer" }));
    expect(s.full).toBe(true);
    expect(s.canExport).toBe(true);
  });
  it("a disabled user sees nothing", () => {
    const s = accessSummary(u({ active: false }));
    expect(s.disabled).toBe(true);
    expect(s.modules).toEqual([]);
  });
  it("lists only reports the user can open", () => {
    expect(visibleReports(u({ modules: ["sales"], reports: ["overview"] }))).toEqual(["overview"]);
  });
});
