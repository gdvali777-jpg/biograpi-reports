import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** GitHub job conclusion. `skipped` is not a success, including for an ancestor. */
type JobResult = "success" | "failure" | "cancelled" | "skipped";

interface GateWorld {
  results: Record<string, JobResult>;
  frontend: boolean;
  /** `.github/workflows/deploy.yml` matched the changes filter. */
  workflow: boolean;
  /** `github.event_name`, for example `push` or `workflow_dispatch`. */
  event: string;
  /** `cancelled()` — the workflow run was cancelled, distinct from one job's result. */
  workflowCancelled: boolean;
  /** Transitive `needs` chain. Implicit `success()` fails if any of these is not success. */
  chain: string[];
}

const workflow = readFileSync(new URL("../../.github/workflows/deploy.yml", import.meta.url), "utf8");

function jobBlock(name: string): string {
  const match = new RegExp(`^  ${name}:\\s*$`, "m").exec(workflow);
  if (!match) throw new Error(`job ${name} missing`);
  const start = match.index;
  const rest = workflow.slice(start + match[0].length);
  const next = /^  [A-Za-z0-9_-]+:\s*$/m.exec(rest);
  return next ? workflow.slice(start, start + match[0].length + next.index) : workflow.slice(start);
}

function jobIf(block: string): string | null {
  const match = block.match(/^    if:\s*(.+)\s*$/m);
  return match ? match[1].trim() : null;
}

function jobNeeds(block: string): string[] {
  const match = block.match(/^    needs:\s*(.+)\s*$/m);
  if (!match) return [];
  const raw = match[1].trim();
  if (raw.startsWith("[")) {
    return raw
      .slice(1, raw.indexOf("]"))
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [raw];
}

/**
 * GitHub prepends `success()` when an `if` contains none of
 * `success()`, `always()`, `cancelled()`, or `failure()`.
 * That implicit `success()` is false when any ancestor was skipped,
 * which is why `pages-deploy` used to be skipped after a skipped `supabase`.
 */
function expressionText(ifLine: string | null): string {
  if (ifLine == null) return "success()";
  const inner = ifLine.replace(/^\$\{\{\s*/, "").replace(/\s*\}\}$/, "").trim();
  if (!/\b(?:success|always|cancelled|failure)\s*\(\s*\)/.test(inner)) {
    return `success() && (${inner})`;
  }
  return inner;
}

function tokenize(input: string): string[] {
  return input.match(/!|&&|\|\||\(|\)|==|[A-Za-z_][A-Za-z0-9_.]*|'[^']*'/g) ?? [];
}

function compile(ifLine: string | null): (world: GateWorld) => boolean {
  const tokens = tokenize(expressionText(ifLine));
  let index = 0;

  const peek = () => tokens[index];
  const eat = (expected?: string): string => {
    const token = tokens[index++];
    if (token === undefined) throw new Error(`expected ${expected ?? "token"} in ${expressionText(ifLine)}`);
    if (expected && token !== expected) {
      throw new Error(`expected ${expected}, got ${token} in ${expressionText(ifLine)}`);
    }
    return token;
  };

  const parseOr = (): ((world: GateWorld) => boolean) => {
    let left = parseAnd();
    while (peek() === "||") {
      eat("||");
      const right = parseAnd();
      const prev = left;
      left = (world) => prev(world) || right(world);
    }
    return left;
  };

  const parseAnd = (): ((world: GateWorld) => boolean) => {
    let left = parseUnary();
    while (peek() === "&&") {
      eat("&&");
      const right = parseUnary();
      const prev = left;
      left = (world) => prev(world) && right(world);
    }
    return left;
  };

  const parseUnary = (): ((world: GateWorld) => boolean) => {
    if (peek() === "!") {
      eat("!");
      const inner = parseUnary();
      return (world) => !inner(world);
    }
    return parsePrimary();
  };

  const parsePrimary = (): ((world: GateWorld) => boolean) => {
    const token = peek();
    if (token === "(") {
      eat("(");
      const inner = parseOr();
      eat(")");
      return inner;
    }
    if (token === "always" || token === "cancelled" || token === "success" || token === "failure") {
      eat();
      eat("(");
      eat(")");
      if (token === "always") return () => true;
      if (token === "cancelled") return (world) => world.workflowCancelled;
      if (token === "success") {
        return (world) => !world.workflowCancelled && world.chain.every((job) => world.results[job] === "success");
      }
      return (world) => world.chain.some((job) => world.results[job] === "failure");
    }
    if (token === "github.event_name") {
      eat();
      eat("==");
      const literal = eat();
      const expected = literal.slice(1, -1);
      return (world) => world.event === expected;
    }
    if (token?.startsWith("needs.")) {
      eat();
      eat("==");
      const literal = eat();
      const expected = literal.slice(1, -1);
      const parts = token.split(".");
      if (parts.length === 3 && parts[2] === "result") {
        const job = parts[1];
        return (world) => world.results[job] === expected;
      }
      if (parts.length === 4 && parts[1] === "changes" && parts[2] === "outputs" && parts[3] === "frontend") {
        return (world) => String(world.frontend) === expected;
      }
      if (parts.length === 4 && parts[1] === "changes" && parts[2] === "outputs" && parts[3] === "workflow") {
        return (world) => String(world.workflow) === expected;
      }
    }
    throw new Error(`unexpected ${token} in ${expressionText(ifLine)}`);
  };

  const expr = parseOr();
  if (index !== tokens.length) throw new Error(`leftover ${tokens[index]} in ${expressionText(ifLine)}`);
  return expr;
}

const pagesBlock = jobBlock("pages");
const deployBlock = jobBlock("pages-deploy");
const pagesIf = jobIf(pagesBlock);
const deployIf = jobIf(deployBlock);
const pagesGate = compile(pagesIf);
const deployGate = compile(deployIf);

interface Scenario {
  name: string;
  changes: JobResult;
  supabase: JobResult;
  frontend: boolean;
  /** Deploy workflow file matched. Omitted means it did not. */
  workflow?: boolean;
  /** Defaults to a push on `main`. */
  event?: string;
  workflowCancelled?: boolean;
  /** Conclusion when `pages` is allowed to start. */
  pagesOutcome?: JobResult;
  /** Pages already finished with this conclusion (for a cancel that lands afterwards). */
  forcePagesResult?: JobResult;
  pages: boolean;
  deploy: boolean;
}

function decide(scenario: Scenario): { pages: boolean; deploy: boolean } {
  const results: Record<string, JobResult> = {
    changes: scenario.changes,
    supabase: scenario.supabase,
  };
  const world = {
    results,
    frontend: scenario.frontend,
    workflow: scenario.workflow ?? false,
    event: scenario.event ?? "push",
    workflowCancelled: scenario.workflowCancelled ?? false,
    chain: ["changes", "supabase"],
  };
  const pages = pagesGate(world);
  results.pages = scenario.forcePagesResult ?? (pages ? (scenario.pagesOutcome ?? "success") : "skipped");
  const deploy = deployGate({ ...world, chain: ["changes", "supabase", "pages"] });
  return { pages, deploy };
}

const scenarios: Scenario[] = [
  {
    name: "ფრონტის push: supabase გამოტოვებულია და საიტი მაინც ქვეყნდება",
    changes: "success",
    supabase: "skipped",
    frontend: true,
    pages: true,
    deploy: true,
  },
  {
    name: "supabase წარმატებულია და საიტი ქვეყნდება",
    changes: "success",
    supabase: "success",
    frontend: true,
    pages: true,
    deploy: true,
  },
  {
    name: "მხოლოდ ბექენდი შეიცვალა: pages ელოდება supabase-ს და მერე ქვეყნდება",
    changes: "success",
    supabase: "success",
    frontend: false,
    pages: true,
    deploy: true,
  },
  {
    name: "supabase ჩავარდა — pages-deploy არ ეშვება",
    changes: "success",
    supabase: "failure",
    frontend: true,
    pages: false,
    deploy: false,
  },
  {
    name: "supabase გაუქმდა — pages-deploy არ ეშვება",
    changes: "success",
    supabase: "cancelled",
    frontend: true,
    pages: false,
    deploy: false,
  },
  {
    name: "pages ჩავარდა — pages-deploy არ ეშვება",
    changes: "success",
    supabase: "success",
    frontend: true,
    pagesOutcome: "failure",
    pages: true,
    deploy: false,
  },
  {
    name: "pages გაუქმდა — pages-deploy არ ეშვება",
    changes: "success",
    supabase: "success",
    frontend: true,
    pagesOutcome: "cancelled",
    pages: true,
    deploy: false,
  },
  {
    name: "pages გამოტოვებულია (მხოლოდ markdown) — pages-deploy არ ეშვება",
    changes: "success",
    supabase: "skipped",
    frontend: false,
    pages: false,
    deploy: false,
  },
  {
    name: "გაშვება გაუქმდა — არც აწყობა, არც გამოქვეყნება",
    changes: "success",
    supabase: "skipped",
    frontend: true,
    workflowCancelled: true,
    pages: false,
    deploy: false,
  },
  {
    name: "გაშვება pages-ის წარმატების შემდეგ გაუქმდა — აღარ ქვეყნდება",
    changes: "success",
    supabase: "skipped",
    frontend: true,
    workflowCancelled: true,
    forcePagesResult: "success",
    pages: false,
    deploy: false,
  },
  {
    name: "changes ჩავარდა — არც pages, არც deploy",
    changes: "failure",
    supabase: "skipped",
    frontend: true,
    pages: false,
    deploy: false,
  },
  {
    name: ".github/workflows/deploy.yml შეიცვალა main-ზე — საიტი ქვეყნდება",
    changes: "success",
    supabase: "skipped",
    frontend: true,
    workflow: true,
    pages: true,
    deploy: true,
  },
  {
    name: "deploy.yml შეიცვალა, frontend ფილტრმაც რომ გამოტოვოს — workflow მაინც აქვეყნებს",
    changes: "success",
    supabase: "skipped",
    frontend: false,
    workflow: true,
    pages: true,
    deploy: true,
  },
  {
    name: "workflow_dispatch: supabase გამოტოვებულია და საიტი მაინც ქვეყნდება",
    changes: "success",
    supabase: "skipped",
    frontend: false,
    event: "workflow_dispatch",
    pages: true,
    deploy: true,
  },
  {
    name: "deploy.yml შეიცვალა, მაგრამ supabase ჩავარდა — საიტი არ ქვეყნდება",
    changes: "success",
    supabase: "failure",
    frontend: true,
    workflow: true,
    pages: false,
    deploy: false,
  },
  {
    name: "workflow_dispatch და supabase ჩავარდა — საიტი არ ქვეყნდება",
    changes: "success",
    supabase: "failure",
    frontend: true,
    event: "workflow_dispatch",
    pages: false,
    deploy: false,
  },
];

describe("გამოქვეყნების workflow", () => {
  it("pages ელოდება changes-ს და supabase-ს, pages-deploy კი მხოლოდ pages-ს", () => {
    expect(jobNeeds(pagesBlock)).toEqual(["changes", "supabase"]);
    expect(jobNeeds(deployBlock)).toEqual(["pages"]);
  });

  it("ორივე if შეიცავს სტატუს-ფუნქციას, რომ skipped წინაპარმა success() არ ჩართოს", () => {
    expect(pagesIf).toBe(
      "${{ !cancelled() && needs.changes.result == 'success' && (needs.supabase.result == 'success' || (needs.supabase.result == 'skipped' && (needs.changes.outputs.frontend == 'true' || needs.changes.outputs.workflow == 'true' || github.event_name == 'workflow_dispatch'))) }}",
    );
    expect(deployIf).toBe("${{ !cancelled() && needs.pages.result == 'success' }}");
    expect(expressionText(pagesIf)).not.toMatch(/success\(\)/);
    expect(expressionText(deployIf)).not.toMatch(/success\(\)/);
  });

  it("if-ის გარეშე skipped supabase ჩუმად აჩერებს pages-deploy-ს, თუნდაც pages წარმატებული იყოს", () => {
    const bare = compile(null);
    const ran = bare({
      results: { changes: "success", supabase: "skipped", pages: "success" },
      frontend: true,
      workflow: false,
      event: "push",
      workflowCancelled: false,
      chain: ["changes", "supabase", "pages"],
    });
    expect(ran).toBe(false);
  });

  it.each(scenarios)("$name", (scenario) => {
    expect(decide(scenario)).toEqual({ pages: scenario.pages, deploy: scenario.deploy });
  });
});

/**
 * picomatch `{dot:true}` for the globs in this workflow.
 * Checked against dorny/paths-filter's matcher (picomatch 4, dot: true).
 */
function globMatch(pattern: string, file: string): boolean {
  const negated = pattern.startsWith("!");
  const body = negated ? pattern.slice(1) : pattern;
  let src = "";
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (char === "*" && body[i + 1] === "*") {
      if (body[i + 2] === "/") {
        src += "(?:.*/)?";
        i += 2;
      } else {
        src += ".*";
        i += 1;
      }
    } else if (char === "*") {
      src += "[^/]*";
    } else if (".+^${}()|[]\\".includes(char)) {
      src += `\\${char}`;
    } else {
      src += char;
    }
  }
  const matched = new RegExp(`^${src}$`).test(file);
  return negated ? !matched : matched;
}

function predicateQuantifier(): "every" | "some" {
  const match = jobBlock("changes").match(/predicate-quantifier:\s*(every|some)\s*$/m);
  if (!match) throw new Error("predicate-quantifier missing");
  return match[1] as "every" | "some";
}

function filterPatterns(): Record<string, string[]> {
  const block = jobBlock("changes");
  const start = block.indexOf("filters: |");
  if (start < 0) throw new Error("filters missing");
  const filters: Record<string, string[]> = {};
  let current: string | null = null;
  for (const line of block.slice(start).split("\n").slice(1)) {
    const name = line.match(/^            ([A-Za-z0-9_-]+):\s*$/);
    if (name) {
      current = name[1];
      filters[current] = [];
      continue;
    }
    const pattern = line.match(/^              - '(.+)'\s*$/);
    if (pattern && current) {
      filters[current].push(pattern[1]);
      continue;
    }
    if (line.trim() === "") continue;
    break;
  }
  return filters;
}

function changesOutputs(files: string[]): { supabase: boolean; frontend: boolean; workflow: boolean } {
  const quantifier = predicateQuantifier();
  const filters = filterPatterns();
  const hit = (name: string) =>
    files.some((file) => {
      const patterns = filters[name];
      if (!patterns?.length) throw new Error(`filter ${name} missing`);
      const matched = patterns.map((pattern) => globMatch(pattern, file));
      return quantifier === "every" ? matched.every(Boolean) : matched.some(Boolean);
    });
  return { supabase: hit("supabase"), frontend: hit("frontend"), workflow: hit("workflow") };
}

function publishDecision(files: string[], supabase: JobResult): { pages: boolean; deploy: boolean } {
  const outputs = changesOutputs(files);
  return decide({
    name: files.join(","),
    changes: "success",
    supabase,
    frontend: outputs.frontend,
    workflow: outputs.workflow,
    pages: false,
    deploy: false,
  });
}

const REQUIRED_SECRET_NAMES = [
  "SUPABASE_ACCESS_TOKEN",
  "SUPABASE_PROJECT_REF",
  "SUPABASE_DB_PASSWORD",
  "BITRIX_WEBHOOK_URL",
  "SYNC_SECRET",
] as const;

const PRESENT_SECRETS: Record<string, string> = {
  SUPABASE_ACCESS_TOKEN: "token",
  PROJECT_REF: "ref",
  SUPABASE_DB_PASSWORD: "password",
  BITRIX_WEBHOOK_URL: "https://crm.example/rest/1/code/",
  SYNC_SECRET: "sync-secret",
};

const HAS_SECRETS_IF = "steps.secrets-check.outputs.has_secrets == 'true'";

const CLI_COMMANDS = [
  "actions/checkout@v4",
  "supabase/setup-cli@v1",
  "version: 3.6.0",
  'supabase link --project-ref "$PROJECT_REF"',
  "supabase db push --dry-run --remote",
  "supabase db push --yes --remote",
  'supabase secrets set --yes "${args[@]}"',
  "supabase functions deploy admin-users --no-verify-jwt --yes",
  "supabase functions deploy bitrix-sync --no-verify-jwt --yes",
  '["supabase", "migration", "list", "--remote"]',
  '"supabase", "db", "query", "--read-only", "--remote", "--agent=no", "-o", "json"',
  '["supabase", "functions", "list"]',
];

function stepScript(jobName: string, stepName: string): string {
  const block = jobBlock(jobName);
  const start = block.indexOf(`      - name: ${stepName}\n`);
  if (start < 0) throw new Error(`step ${stepName} missing`);
  const rest = block.slice(start);
  const runHeader = "\n        run: |\n";
  const runAt = rest.indexOf(runHeader);
  if (runAt < 0) throw new Error(`run missing for ${stepName}`);
  const lines: string[] = [];
  for (const line of rest.slice(runAt + runHeader.length).split("\n")) {
    if (/^      - /.test(line) || /^  [A-Za-z0-9_-]+:\s*$/.test(line)) break;
    if (line.startsWith("          ")) lines.push(line.slice(10));
    else if (line.trim() === "") lines.push("");
    else break;
  }
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

function supabaseSteps(): string[] {
  const block = jobBlock("supabase");
  const stepsAt = block.indexOf("\n    steps:\n");
  if (stepsAt < 0) throw new Error("supabase steps missing");
  return block.slice(stepsAt).split(/\n(?=      - )/).slice(1);
}

function stepIfLine(step: string): string | null {
  const match = step.match(/^        if:\s*(.+)\s*$/m);
  return match ? match[1].trim() : null;
}

/** Step `if` is false when `has_secrets` is false, so the CLI steps are skipped. */
function cliStepWouldRun(step: string, hasSecrets: boolean): boolean {
  const line = stepIfLine(step);
  if (line == null) return true;
  const inner = line.replace(/^\$\{\{\s*/, "").replace(/\s*\}\}$/, "").trim();
  const match = inner.match(/^steps\.secrets-check\.outputs\.has_secrets == '(true|false)'$/);
  if (!match) throw new Error(`unexpected CLI if: ${line}`);
  return String(hasSecrets) === match[1];
}

function warnedSecrets(stdout: string): string[] {
  const line = stdout.split("\n").find((item) => item.includes("::warning::"));
  if (!line) return [];
  const match = line.match(/აკლია Secrets: ([^.]+)\./);
  if (!match) throw new Error(`warning did not list secrets: ${line}`);
  return match[1].split(", ").map((name) => name.trim());
}

function runSecretsCheck(values: Record<string, string>): {
  status: number;
  stdout: string;
  stderr: string;
  hasSecrets: string;
} {
  const script = stepScript("supabase", "Secrets-ის შემოწმება");
  const dir = mkdtempSync(join(tmpdir(), "deploy-secrets-"));
  const outputPath = join(dir, "github_output");
  try {
    const result = spawnSync("/bin/bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
      encoding: "utf8",
      env: {
        PATH: "/usr/bin:/bin",
        HOME: "/tmp",
        GITHUB_OUTPUT: outputPath,
        SUPABASE_ACCESS_TOKEN: values.SUPABASE_ACCESS_TOKEN ?? "",
        PROJECT_REF: values.PROJECT_REF ?? "",
        SUPABASE_DB_PASSWORD: values.SUPABASE_DB_PASSWORD ?? "",
        BITRIX_WEBHOOK_URL: values.BITRIX_WEBHOOK_URL ?? "",
        SYNC_SECRET: values.SYNC_SECRET ?? "",
      },
    });
    let output = "";
    try {
      output = readFileSync(outputPath, "utf8");
    } catch {
      output = "";
    }
    return {
      status: result.status ?? -1,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
      hasSecrets: output.match(/^has_secrets=(.*)$/m)?.[1] ?? "",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("Supabase Secrets", () => {
  const secretsScript = stepScript("supabase", "Secrets-ის შემოწმება");
  const steps = supabaseSteps();
  const cliSteps = steps.slice(1);

  it("შემოწმება პირველი ნაბიჯია და CLI-ს exit 1 აღარ აქვს", () => {
    expect(steps[0]).toContain("id: secrets-check");
    expect(stepIfLine(steps[0])).toBeNull();
    expect(cliSteps).toHaveLength(8);
    expect(secretsScript).toContain("::warning::");
    expect(secretsScript).not.toContain("::error::");
    expect(secretsScript).not.toMatch(/\bexit\s+1\b/);
    expect(secretsScript).toContain('echo "has_secrets=false" >> "$GITHUB_OUTPUT"');
    expect(secretsScript).toContain('echo "has_secrets=true" >> "$GITHUB_OUTPUT"');
    expect(jobBlock("supabase")).not.toContain("continue-on-error");
    expect(cliSteps[cliSteps.length - 1]).toContain("sys.exit(1)");
  });

  it("ხუთივე Secret აკლია — გაფრთხილება, CLI გამოტოვება, job არ ჩავარდება და საიტი ქვეყნდება", () => {
    const ran = runSecretsCheck({});
    expect({ status: ran.status, stderr: ran.stderr }).toMatchObject({ status: 0, stderr: "" });
    expect(ran.stdout).toContain("::warning::");
    expect(ran.stdout).not.toContain("::error::");
    expect(warnedSecrets(ran.stdout)).toEqual([...REQUIRED_SECRET_NAMES]);
    expect(ran.hasSecrets).toBe("false");
    expect(cliSteps.map((step) => cliStepWouldRun(step, false))).toEqual(cliSteps.map(() => false));
    expect(
      decide({
        name: "secrets missing",
        changes: "success",
        supabase: "success",
        frontend: true,
        pages: true,
        deploy: true,
      }),
    ).toEqual({ pages: true, deploy: true });
  });

  it("ნაწილი აკლია — გაფრთხილება მხოლოდ ნაკლულ სახელებს ჩამოთვლის და CLI გამოტოვება", () => {
    const ran = runSecretsCheck({
      SUPABASE_ACCESS_TOKEN: "token",
      PROJECT_REF: "ref",
      SUPABASE_DB_PASSWORD: "password",
    });
    expect(ran.status).toBe(0);
    expect(warnedSecrets(ran.stdout)).toEqual(["BITRIX_WEBHOOK_URL", "SYNC_SECRET"]);
    expect(ran.hasSecrets).toBe("false");
    expect(cliSteps.map((step) => cliStepWouldRun(step, false))).toEqual(cliSteps.map(() => false));

    const onlyProject = runSecretsCheck({
      ...PRESENT_SECRETS,
      PROJECT_REF: "",
    });
    expect(onlyProject.status).toBe(0);
    expect(warnedSecrets(onlyProject.stdout)).toEqual(["SUPABASE_PROJECT_REF"]);
    expect(onlyProject.hasSecrets).toBe("false");
  });

  it("ხუთივე Secret დგას — CLI ნაბიჯები უცვლელად ეშვება", () => {
    const ran = runSecretsCheck(PRESENT_SECRETS);
    expect({ status: ran.status, stderr: ran.stderr, stdout: ran.stdout }).toMatchObject({
      status: 0,
      stderr: "",
      stdout: "",
    });
    expect(ran.hasSecrets).toBe("true");
    expect(warnedSecrets(ran.stdout)).toEqual([]);
    expect(cliSteps).toHaveLength(8);
    expect(cliSteps.map((step) => stepIfLine(step))).toEqual(cliSteps.map(() => HAS_SECRETS_IF));
    expect(cliSteps.map((step) => cliStepWouldRun(step, true))).toEqual(cliSteps.map(() => true));
    const commands = cliSteps.join("\n");
    for (const command of CLI_COMMANDS) expect(commands).toContain(command);
    expect(jobIf(jobBlock("supabase"))).toBe(
      "github.event_name == 'workflow_dispatch' || needs.changes.outputs.supabase == 'true'",
    );
  });

  it("supabase და ფრონტი ერთად შეიცვალა, Secrets აკლია — საიტი მაინც ქვეყნდება", () => {
    const files = [
      "supabase/migrations/20261213000002_deals_safe_defective_contracts.sql",
      "src/pages/sales/DefectiveContracts.tsx",
    ];
    expect(changesOutputs(files)).toEqual({ supabase: true, frontend: true, workflow: false });
    const ran = runSecretsCheck({});
    expect(ran.status).toBe(0);
    expect(ran.hasSecrets).toBe("false");
    expect(publishDecision(files, "success")).toEqual({ pages: true, deploy: true });
    expect(publishDecision(files, "failure")).toEqual({ pages: false, deploy: false });
  });
});

describe("ცვლილების ფილტრი", () => {
  it("glob ემთხვევა paths-filter-ის picomatch ქცევას", () => {
    const cases: Array<[string, string, boolean]> = [
      ["**", ".github/workflows/deploy.yml", true],
      ["**", "src/lib/deployWorkflow.test.ts", true],
      ["**", "supabase/migrations/x.sql", true],
      ["**", "README.md", true],
      ["!supabase/**", "supabase/migrations/x.sql", false],
      ["!supabase/**", ".github/workflows/deploy.yml", true],
      ["!*.md", "README.md", false],
      ["!*.md", "docs/a.md", true],
      ["!**/*.md", "docs/a.md", false],
      ["!**/*.md", "README.md", false],
      ["!**/*.md", "src/lib/deployWorkflow.test.ts", true],
      ["supabase/**", "supabase/migrations/x.sql", true],
      ["supabase/**", ".github/workflows/deploy.yml", false],
      [".github/workflows/deploy.yml", ".github/workflows/deploy.yml", true],
      [".github/workflows/deploy.yml", ".github/workflows/ci.yml", false],
    ];
    for (const [pattern, file, expected] of cases) {
      expect(globMatch(pattern, file), `${pattern} vs ${file}`).toBe(expected);
    }
  });

  it("deploy.yml-ის შერწყმა main-ზე pages-ს და pages-deploy-ს რთავს", () => {
    expect(predicateQuantifier()).toBe("every");
    const alone = changesOutputs([".github/workflows/deploy.yml"]);
    expect(alone).toEqual({ supabase: false, frontend: true, workflow: true });
    expect(publishDecision([".github/workflows/deploy.yml"], "skipped")).toEqual({ pages: true, deploy: true });

    const thisChange = changesOutputs([
      ".github/workflows/deploy.yml",
      "src/lib/deployWorkflow.test.ts",
    ]);
    expect(thisChange).toEqual({ supabase: false, frontend: true, workflow: true });
    expect(
      publishDecision([".github/workflows/deploy.yml", "src/lib/deployWorkflow.test.ts"], "skipped"),
    ).toEqual({ pages: true, deploy: true });
  });

  it("მხოლოდ markdown არ აქვეყნებს, ci.yml და წყაროს ფაილი კი აქვეყნებს", () => {
    expect(changesOutputs(["README.md"])).toEqual({ supabase: false, frontend: false, workflow: false });
    expect(publishDecision(["README.md"], "skipped")).toEqual({ pages: false, deploy: false });
    expect(changesOutputs([".github/workflows/ci.yml"])).toEqual({
      supabase: false,
      frontend: true,
      workflow: false,
    });
    expect(publishDecision([".github/workflows/ci.yml"], "skipped")).toEqual({ pages: true, deploy: true });
    expect(changesOutputs(["src/lib/deployWorkflow.test.ts"])).toEqual({
      supabase: false,
      frontend: true,
      workflow: false,
    });
  });
});
