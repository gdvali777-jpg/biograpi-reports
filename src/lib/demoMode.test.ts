import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { demoActive, demoBuildEnabled } from "./demoMode";

declare const process: { env: Record<string, string | undefined>; execPath: string };

const root = new URL("../..", import.meta.url);

function text(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

function childEnv(overrides: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") env[key] = value;
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function build(mode: string, enableDemo: string | undefined): string {
  const outDir = mkdtempSync(join(tmpdir(), `biograpi-demo-${mode}-`));
  const viteBin = new URL("../../node_modules/vite/bin/vite.js", import.meta.url).pathname;
  try {
    const result = spawnSync(process.execPath, [viteBin, "build", "--mode", mode, "--outDir", outDir], {
      encoding: "utf8",
      cwd: new URL(".", root).pathname,
      env: childEnv({ VITE_ENABLE_DEMO: enableDemo }),
    });
    if (result.status !== 0) {
      throw new Error(`vite build --mode ${mode} failed\n${result.stdout}\n${result.stderr}`);
    }
    const grep = spawnSync("grep", ["-R", "-F", "-l", "სადემონსტრაციო რეჟიმი", outDir], { encoding: "utf8" });
    const email = spawnSync("grep", ["-R", "-F", "-l", "sales.head@biograpi.ge", outDir], { encoding: "utf8" });
    const gate = spawnSync("grep", ["-R", "-F", "-l", "__DEMO_BUILD_ENABLED__", outDir], { encoding: "utf8" });
    return [
      grep.status === 0 ? "banner" : "",
      email.status === 0 ? "demo-user" : "",
      gate.status === 0 ? "unreplaced-gate" : "",
    ].filter(Boolean).join(" ");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

describe("demo build gate", () => {
  it("is off for a production build and on for dev and preview", () => {
    expect(demoBuildEnabled(true, "false")).toBe(false);
    expect(demoBuildEnabled(true, undefined)).toBe(false);
    expect(demoBuildEnabled(true, "")).toBe(false);
    expect(demoBuildEnabled(false, undefined)).toBe(true);
    expect(demoBuildEnabled(false, "false")).toBe(false);
    expect(demoBuildEnabled(true, "true")).toBe(true);
    expect(demoBuildEnabled(false, "true")).toBe(true);
    expect(demoBuildEnabled(true, undefined, "preview")).toBe(true);
    expect(demoBuildEnabled(true, "false", "preview")).toBe(false);

    expect(demoActive(false, true, "?demo")).toBe(false);
    expect(demoActive(false, true, "?demo=1")).toBe(false);
    expect(demoActive(false, false, "")).toBe(false);
    expect(demoActive(true, true, "?demo")).toBe(true);
    expect(demoActive(true, true, "?x=1&demo=")).toBe(true);
    expect(demoActive(true, true, "?demonstration=1")).toBe(false);
    expect(demoActive(true, true, "")).toBe(false);
    expect(demoActive(true, false, "")).toBe(true);
  });

  it("production Pages forces the flag off and PR/preview builds opt in", () => {
    const deploy = text(".github/workflows/deploy.yml");
    const ci = text(".github/workflows/ci.yml");
    const pkg = text("package.json");
    expect(deploy).toContain('VITE_ENABLE_DEMO: "false"');
    expect(deploy).not.toContain('VITE_ENABLE_DEMO: "true"');
    expect(ci).toContain('VITE_ENABLE_DEMO: "true"');
    expect(pkg).toContain("vite build --mode preview && vite preview");
    expect(text("vite.config.ts")).toContain("demoBuildEnabled(command === \"build\", env.VITE_ENABLE_DEMO, mode)");
    expect(text("src/lib/supabase.ts")).toContain("__DEMO_BUILD_ENABLED__");
  });

  it("production bundle drops demo and a preview bundle keeps it", () => {
    expect(build("production", "false")).toBe("");
    expect(build("production", undefined)).toBe("");
    expect(build("production", "true")).toBe("banner demo-user");
    expect(build("preview", undefined)).toBe("banner demo-user");
  }, 180_000);
});
