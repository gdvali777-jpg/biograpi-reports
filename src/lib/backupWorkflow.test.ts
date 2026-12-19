import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const wf = readFileSync(".github/workflows/backup.yml", "utf8");

describe("database backup workflow", () => {
  it("never writes an unencrypted dump: pg_dump pipes straight into gpg", () => {
    expect(wf).toMatch(/pg_dump[^\n]*\\\n\s*\| gpg --batch/);
    expect(wf).toContain("--cipher-algo AES256");
  });
  it("keeps secrets out of the command line and logs", () => {
    expect(wf).toContain("--passphrase-fd 3");
    expect(wf).not.toMatch(/echo "\$DB_URL"|echo "\$PASSPHRASE"/);
  });
  it("skips quietly until both secrets exist, and keeps 14 days", () => {
    expect(wf).toContain("ready=false");
    expect(wf).toContain("retention-days: 14");
  });
});
