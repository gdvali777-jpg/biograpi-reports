import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationUrl = new URL("../../supabase/migrations/20261214150000_revoke_anon_excess_privileges.sql", import.meta.url);
const sql = readFileSync(migrationUrl, "utf8");

const keepSelect = [
  "modules",
  "app_settings",
  "holidays",
  "bx_stages",
  "bx_users",
  "bx_sources",
  "bx_fields",
  "bx_field_map",
  "deal_stage_history",
  "deal_products",
  "sync_state",
  "sync_runs",
  "deal_tasks",
  "booking_sla_notification_reads",
];

function statements(source: string): string {
  return source
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
}

describe("anon excess grants", () => {
  const body = statements(sql);

  it("revokes every privilege from anon on profiles and deals", () => {
    expect(body).toContain("revoke all on table public.profiles from anon;");
    expect(body).toContain("revoke all on table public.deals from anon;");
  });

  it("revokes anon write and maintain on other public tables and keeps select", () => {
    for (const table of keepSelect) {
      expect(body).toContain(`public.${table}`);
      expect(body).toContain(`'${table}'`);
    }
    expect(body).toContain("revoke insert, update, delete, truncate, references, trigger on table");
    expect(body).toContain("from anon;");
    expect(body).toContain("revoke maintain on table public.%I from anon");
    expect(body).toContain("current_setting('server_version_num')::int < 170000");
    expect(body).not.toMatch(/grant\s+select/i);
  });

  it("revokes anon sequence privileges and postgres default privileges only", () => {
    expect(body).toContain("revoke all on sequence");
    expect(body).toContain("public.sync_runs_id_seq");
    expect(body).toContain("public.digital_sales_snapshots_id_seq");
    expect(body).toContain("public.digital_sales_snapshot_deltas_id_seq");
    expect(body).toContain("alter default privileges for role postgres in schema public revoke all on tables from anon;");
    expect(body).toContain("alter default privileges for role postgres in schema public revoke all on sequences from anon;");
    expect(body).toContain("alter default privileges for role postgres in schema public revoke all on functions from anon;");
    expect(body).toContain("alter default privileges for role postgres revoke execute on functions from public;");
    expect(body).not.toContain("in schema public revoke execute on functions from public");
    expect(body).not.toMatch(/supabase_admin/i);
    expect(body).not.toMatch(/revoke\s+(all\s+on\s+function|execute\s+on\s+function)\s+public\./i);
  });

  it("does not touch authenticated, service_role, or policies", () => {
    expect(body).not.toMatch(/\bauthenticated\b/);
    expect(body).not.toMatch(/\bservice_role\b/);
    expect(body).not.toMatch(/\bgrant\b/i);
    expect(body).not.toMatch(/\bpolicy\b/i);
    expect(body).not.toMatch(/\bdrop\b/i);
    expect(sql).not.toMatch(/alter\s+policy/i);
  });

  it("rollback file re-grants sequences and postgres default privileges to anon", () => {
    const rollback = statements(readFileSync(new URL("../../supabase/rollback/rp28_rollback.sql", import.meta.url), "utf8"));
    expect(rollback).toContain("grant usage, select, update on sequence");
    expect(rollback).toContain("public.sync_runs_id_seq");
    expect(rollback).toContain("public.digital_sales_snapshots_id_seq");
    expect(rollback).toContain("public.digital_sales_snapshot_deltas_id_seq");
    expect(rollback).toContain("to anon;");
    expect(rollback).toContain("alter default privileges for role postgres in schema public grant all on tables to anon;");
    expect(rollback).toContain("alter default privileges for role postgres in schema public grant all on sequences to anon;");
    expect(rollback).toContain("alter default privileges for role postgres in schema public grant all on functions to anon;");
    expect(rollback).toContain("alter default privileges for role postgres grant execute on functions to public;");
    expect(rollback).not.toContain("in schema public grant execute on functions to public");
    expect(rollback).not.toMatch(/\bauthenticated\b/);
    expect(rollback).not.toMatch(/\bservice_role\b/);
    expect(rollback).not.toMatch(/supabase_admin/i);
    const names = readdirSync(new URL("../../supabase/migrations/", import.meta.url));
    expect(names).not.toContain("rp28_rollback.sql");
  });

  it("is the only new migration and stays idempotent", () => {
    const names = readdirSync(new URL("../../supabase/migrations/", import.meta.url))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    expect(names[names.length - 1]).toBe("20261214150000_revoke_anon_excess_privileges.sql");
    expect(body).not.toMatch(/\bcreate\b/i);
    expect(body.match(/revoke all on table public\.profiles from anon;/g)).toHaveLength(1);
    expect(body.match(/revoke all on table public\.deals from anon;/g)).toHaveLength(1);
  });
});
