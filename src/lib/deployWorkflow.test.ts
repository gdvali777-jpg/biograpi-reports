import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** GitHub job conclusion. `skipped` is not a success, including for an ancestor. */
type JobResult = "success" | "failure" | "cancelled" | "skipped";

interface GateWorld {
  results: Record<string, JobResult>;
  frontend: boolean;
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
];

describe("გამოქვეყნების workflow", () => {
  it("pages ელოდება changes-ს და supabase-ს, pages-deploy კი მხოლოდ pages-ს", () => {
    expect(jobNeeds(pagesBlock)).toEqual(["changes", "supabase"]);
    expect(jobNeeds(deployBlock)).toEqual(["pages"]);
  });

  it("ორივე if შეიცავს სტატუს-ფუნქციას, რომ skipped წინაპარმა success() არ ჩართოს", () => {
    expect(pagesIf).toBe(
      "${{ !cancelled() && needs.changes.result == 'success' && (needs.supabase.result == 'success' || (needs.supabase.result == 'skipped' && needs.changes.outputs.frontend == 'true')) }}",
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
      workflowCancelled: false,
      chain: ["changes", "supabase", "pages"],
    });
    expect(ran).toBe(false);
  });

  it.each(scenarios)("$name", (scenario) => {
    expect(decide(scenario)).toEqual({ pages: scenario.pages, deploy: scenario.deploy });
  });
});
