import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationUrl = new URL("../../supabase/migrations/20261215032039_notification_reads.sql", import.meta.url);
const sql = readFileSync(migrationUrl, "utf8");

function statements(source: string): string {
  return source
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
}

describe("notification_reads", () => {
  const body = statements(sql);

  it("enables RLS and only select plus insert policies for the owner", () => {
    expect(body).toContain("alter table public.notification_reads enable row level security;");
    expect(body).toContain("create policy notification_reads_select on public.notification_reads");
    expect(body).toContain("for select to authenticated using (user_id = (select auth.uid()));");
    expect(body).toContain("create policy notification_reads_insert on public.notification_reads");
    expect(body).toContain("for insert to authenticated with check (user_id = (select auth.uid()));");
    expect(body).not.toMatch(/for\s+update\b/i);
    expect(body).not.toMatch(/for\s+delete\b/i);
    expect(body).not.toMatch(/for\s+all\b/i);
    expect(body.match(/create policy/g)).toHaveLength(2);
  });

  it("does not grant anon and gives authenticated only select and insert", () => {
    expect(body).toContain("revoke all on table public.notification_reads from public, anon, authenticated;");
    expect(body).toContain("grant select, insert on table public.notification_reads to authenticated;");
    expect(body).not.toMatch(/to\s+anon\b/i);
    expect(body).not.toMatch(/grant\s+(?!select, insert on table public\.notification_reads to authenticated)[^;]*\bto\s+authenticated\b/i);
    expect(body).not.toMatch(/grant\s+[^;]*\b(update|delete|truncate)\b[^;]*\bto\s+authenticated\b/i);
    expect(body).toContain("grant select, insert, delete on table public.notification_reads to service_role;");
  });

  it("checks event_key length and format", () => {
    expect(body).toContain("constraint notification_reads_key_format check (");
    expect(body).toContain("char_length(event_key) <= 120");
    expect(body).toContain("event_key ~ '^[a-z][a-z0-9_]*(:[A-Za-z0-9_.-]+)+$'");
    expect(body).toContain("primary key (user_id, event_key)");
    expect(body).not.toMatch(/booking_sla_notification_reads/);
  });
});
