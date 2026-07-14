import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { runCli } from "../src/cli.mjs";
import { demoReport } from "../src/demo.mjs";
import { renderTerminal } from "../src/render-terminal.mjs";
import { renderJson } from "../src/render-json.mjs";
import { renderHtml } from "../src/render-html.mjs";

const BODY_CANARY = "BODY_CANARY_MUST_NEVER_APPEAR_7f34a9";
const HTML_PAYLOAD = '<img src=x onerror="alert(7)">';

function makeSandbox(t) {
  const base = mkdtempSync(join(tmpdir(), "skillwitness-cli-"));
  const home = join(base, "home");
  const cwd = join(base, "project");
  mkdirSync(home, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return { base, home, cwd };
}

function freshDemoReport() {
  const report = typeof demoReport === "function" ? demoReport() : demoReport;
  return structuredClone(report);
}

function firstDemoSkillName() {
  const report = freshDemoReport();
  assert.ok(report.skills?.length > 0, "demo report must contain a skill");
  assert.equal(typeof report.skills[0].name, "string");
  return report.skills[0].name;
}

async function invokeCli(args, options) {
  const result = await runCli(args, options);
  assert.equal(typeof result, "object");
  assert.equal(typeof result.exitCode, "number");
  assert.equal(typeof result.stdout, "string");
  assert.equal(typeof result.stderr, "string");
  return result;
}

function taintedReport(home) {
  const report = freshDemoReport();
  assert.ok(report.instances?.length > 0, "demo report must contain an instance");
  assert.ok(report.skills?.length > 0, "demo report must contain a skill");

  report.scope = {
    ...report.scope,
    home
  };
  Object.assign(report.instances[0], {
    path: join(home, ".agents", "skills", "private-demo", "SKILL.md"),
    realPath: join(home, ".agents", "skills", "private-demo", "SKILL.md"),
    body: BODY_CANARY,
    description: BODY_CANARY
  });
  report.skills[0].name = HTML_PAYLOAD;
  return report;
}

test("no arguments are exactly the inventory command", async (t) => {
  const { home, cwd } = makeSandbox(t);
  const implicit = await invokeCli([], { home, cwd });
  const explicit = await invokeCli(["inventory"], { home, cwd });

  assert.equal(implicit.exitCode, 0);
  assert.equal(implicit.stderr, "");
  assert.deepEqual(implicit, explicit);
  assert.match(implicit.stdout, /SkillWitness/i);
});

test("help and version are successful, side-effect-free commands", async (t) => {
  const { base } = makeSandbox(t);
  const missingHome = join(base, "home-that-does-not-exist");
  const context = { home: missingHome, cwd: missingHome };

  const help = await invokeCli(["--help"], context);
  assert.equal(help.exitCode, 0);
  assert.equal(help.stderr, "");
  assert.match(help.stdout, /Usage:\s*skillwitness/i);
  for (const command of ["validate", "inventory", "explain", "report"]) {
    assert.match(help.stdout, new RegExp(`\\b${command}\\b`));
  }
  assert.match(help.stdout, /First minute:/i);
  assert.match(help.stdout, /npx --yes github:daijx66-crypto\/skillwitness --demo/);
  assert.match(help.stdout, /npx --yes github:daijx66-crypto\/skillwitness explain portable-demo --demo/);
  assert.match(help.stdout, /npx --yes github:daijx66-crypto\/skillwitness validate <skill-directory> --strict/);

  const version = await invokeCli(["--version"], context);
  assert.equal(version.exitCode, 0);
  assert.equal(version.stderr, "");
  assert.match(version.stdout.trim(), /^(?:SkillWitness\s+)?0\.2\.0-rc\.1$/i);
  assert.equal(statPathExists(missingHome), false);
});

test("usage errors return exit code 2 without throwing", async (t) => {
  const { home, cwd } = makeSandbox(t);

  for (const args of [["not-a-command"], ["explain"], ["report", "--html"]]) {
    const result = await invokeCli(args, { home, cwd });
    assert.equal(result.exitCode, 2, `expected usage failure for ${args.join(" ")}`);
    assert.match(`${result.stdout}\n${result.stderr}`, /usage|requires|unknown/i);
  }
});

test("malformed, unknown, or out-of-scope extra roots are usage errors", async (t) => {
  const { home, cwd } = makeSandbox(t);
  for (const value of ["hermes:", "unknown:/tmp/skills", "codex:/tmp/skills"]) {
    const result = await invokeCli(
      ["inventory", "--platform", "hermes", "--extra-root", value],
      { home, cwd }
    );
    assert.equal(result.exitCode, 2, value);
  }
});

test("command-specific positionals and options fail as usage, never as internal errors", async (t) => {
  const { home, cwd } = makeSandbox(t);
  const cases = [
    ["inventory", "unexpected"],
    ["validate", "--demo"],
    ["inventory", "--platform", "nope"],
    ["inventory", "--now", "not-a-date"],
    ["report", "extra", "--html", join(home, "report.html")]
  ];
  for (const args of cases) {
    const result = await invokeCli(args, { home, cwd });
    assert.equal(result.exitCode, 2, args.join(" "));
  }
});

test("validate --strict reports portable findings and exits 1", async (t) => {
  const { base, home, cwd } = makeSandbox(t);
  const file = join(base, "skills", "missing-description", "SKILL.md");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, [
    "---",
    "name: missing-description",
    "---",
    "",
    "# Missing description",
    "",
    "Non-empty synthetic body.",
    ""
  ].join("\n"));

  const advisory = await invokeCli(["validate", file], { home, cwd });
  assert.equal(advisory.exitCode, 0);
  assert.match(advisory.stdout, /REQUIRED_FIELD_MISSING/);
  assert.match(advisory.stdout, /description/i);

  const strict = await invokeCli(["validate", file, "--strict"], { home, cwd });
  assert.equal(strict.exitCode, 1);
  assert.equal(strict.stderr, "");
  assert.match(strict.stdout, /REQUIRED_FIELD_MISSING/);
  assert.match(strict.stdout, /description/i);
  assert.match(strict.stdout, /Next: Fix the listed portable-profile fields, then rerun with --strict\./);
});

test("validate gives a concrete next step for success and a missing SKILL.md", async (t) => {
  const { base, home, cwd } = makeSandbox(t);
  const valid = join(base, "skills", "valid-skill");
  mkdirSync(valid, { recursive: true });
  writeFileSync(join(valid, "SKILL.md"), [
    "---",
    "name: valid-skill",
    "description: Use when testing the first validation path.",
    "---",
    "",
    "# Valid skill",
    ""
  ].join("\n"));

  const success = await invokeCli(["validate", valid, "--strict"], { home, cwd });
  assert.equal(success.exitCode, 0);
  assert.match(success.stdout, /Next: Run skillwitness inventory to check runtime placement/);

  const missing = await invokeCli(["validate", join(base, "missing-skill"), "--strict"], { home, cwd });
  assert.equal(missing.exitCode, 1);
  assert.match(missing.stdout, /SKILL_FILE_MISSING/);
  assert.match(missing.stdout, /Next: Pass a Skill directory containing SKILL\.md/);
});

test("--demo is in-memory, ignores a nonexistent home, and renders PVE???", async (t) => {
  const { base } = makeSandbox(t);
  const missing = join(base, "must-not-be-read");

  const result = await invokeCli([
    "inventory",
    "--demo",
    "--home",
    missing,
    "--cwd",
    missing
  ], { home: missing, cwd: missing });

  assert.equal(result.exitCode, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /PVE\?\?\?/);
  assert.match(result.stdout, /ATTENTION[\s\S]*drift[\s\S]*portable-demo/i);
  assert.match(result.stdout, /Claude Code differs from the declared source/i);
  assert.match(result.stdout, /Next: Compare ~\/\.claude\/skills\/portable-demo\/SKILL\.md/i);
  assert.doesNotMatch(result.stdout, new RegExp(escapeRegExp(missing)));
  assert.equal(statPathExists(missing), false);
});

test("--platform narrows the reported runtime scope", async (t) => {
  const { home, cwd } = makeSandbox(t);
  const result = await invokeCli(["inventory", "--platform", "codex", "--json"], { home, cwd });

  assert.equal(result.exitCode, 0);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.scope.platforms, ["codex"]);
});

test("duplicate source and runtime roots stay unique in JSON arrays", async (t) => {
  const { home, cwd } = makeSandbox(t);
  const canonical = join(home, ".agents", "skills");
  const source = join(home, "source-skills");
  for (const root of [canonical, source]) {
    const file = join(root, "dedupe-skill", "SKILL.md");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "---\nname: dedupe-skill\ndescription: Use when testing duplicate roots.\n---\n\n# Dedupe\n");
  }

  const result = await invokeCli([
    "inventory", "--platform", "codex", "--json",
    "--source-root", source,
    "--source-root", source,
    "--extra-root", `codex:${canonical}`
  ], { home, cwd });
  assert.equal(result.exitCode, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(new Set(report.scope.sourceRoots).size, report.scope.sourceRoots.length);
  for (const skill of report.skills) {
    for (const runtime of Object.values(skill.runtimes)) {
      assert.equal(new Set(runtime.paths).size, runtime.paths.length);
    }
  }
  for (const evidence of report.evidence) {
    if (evidence.locators) assert.equal(new Set(evidence.locators).size, evidence.locators.length);
  }
});

test("explain not found uses the documented unsuccessful lookup exit", async (t) => {
  const { home, cwd } = makeSandbox(t);
  const result = await invokeCli(["explain", "absent-skill", "--demo"], { home, cwd });
  assert.equal(result.exitCode, 1);
});

test("terminal inventory and explain keep later runtime states unknown", async (t) => {
  const report = freshDemoReport();
  const terminal = renderTerminal(report);
  assert.equal(typeof terminal, "string");
  assert.match(terminal, /PVE\?\?\?/);
  assert.match(terminal, /drift[\s\S]*Claude Code differs from the declared source/i);

  const secretHome = join(tmpdir(), "skillwitness-terminal-home-canary");
  const privateTerminal = renderTerminal(taintedReport(secretHome));
  assert.doesNotMatch(privateTerminal, new RegExp(escapeRegExp(secretHome)));
  assert.doesNotMatch(privateTerminal, new RegExp(BODY_CANARY));

  const { base } = makeSandbox(t);
  const missing = join(base, "demo-home-does-not-exist");
  const explained = await invokeCli([
    "explain",
    firstDemoSkillName(),
    "--demo",
    "--home",
    missing
  ], { home: missing, cwd: missing });

  assert.equal(explained.exitCode, 0);
  assert.equal(explained.stderr, "");
  for (const state of [
    "present",
    "portable_valid",
    "eligible_by_path",
    "runtime_discovered",
    "enabled",
    "invoked"
  ]) {
    assert.match(explained.stdout, new RegExp(state, "i"));
  }
  assert.match(explained.stdout, /unknown/i);
  assert.match(explained.stdout, /drift[\s\S]*Next: Compare/i);
});

test("demo exposes the same drift fact in JSON, terminal, explain, and HTML", () => {
  const report = freshDemoReport();
  const skill = report.skills.find((item) => item.name === "portable-demo");

  assert.equal(skill.runtimes["claude-code"].copied.state, "no");
  assert.equal(skill.runtimes.codex.copied.state, "yes");
  assert.ok(report.relations.some((item) => item.type === "drift" && item.skill === "portable-demo"));
  assert.ok(report.findings.some((item) => item.code === "SKILL_CONTENT_DRIFT" && item.skill === "portable-demo"));

  const json = JSON.parse(renderJson(report));
  assert.ok(json.relations.some((item) => item.type === "drift" && item.skill === "portable-demo"));
  const diagnostic = json.diagnostics.find((item) => item.code === "drift" && item.skill === "portable-demo");
  assert.ok(diagnostic);
  assert.equal(diagnostic.nextStep, "Compare ~/.claude/skills/portable-demo/SKILL.md with the declared source before changing either file.");
  assert.match(renderTerminal(report), /drift/);
  assert.match(renderHtml(report), /<code>drift<\/code>/);
});

test("JSON is parseable, stable, schema-shaped, and privacy projected", () => {
  const secretHome = join(tmpdir(), "skillwitness-absolute-home-canary");
  const report = taintedReport(secretHome);
  const first = renderJson(report);
  const second = renderJson(structuredClone(report));

  assert.equal(typeof first, "string");
  assert.equal(first, second);
  const parsed = JSON.parse(first);
  assert.equal(parsed.schemaVersion, "0.2");
  assert.equal(parsed.readOnly, true);
  assert.equal(parsed.synthetic, true);
  for (const key of [
    "scope",
    "roots",
    "instances",
    "skills",
    "relations",
    "diagnostics",
    "evidence",
    "findings",
    "summary"
  ]) {
    assert.ok(Object.hasOwn(parsed, key), `JSON report must include ${key}`);
  }
  assert.doesNotMatch(first, new RegExp(escapeRegExp(secretHome)));
  assert.doesNotMatch(first, new RegExp(BODY_CANARY));
});

test("demo instance counts and references are internally consistent", () => {
  const report = freshDemoReport();
  const ids = new Set(report.instances.map((instance) => instance.id));
  const rootIds = new Set(report.roots.map((root) => root.id));
  const evidenceIds = new Set(report.evidence.map((evidence) => evidence.id));

  assert.equal(report.summary.instances, report.instances.length);
  for (const skill of report.skills) {
    for (const runtime of Object.values(skill.runtimes)) {
      for (const id of runtime.instanceIds) assert.ok(ids.has(id), `missing demo instance ${id}`);
      for (const value of [runtime.present, runtime.portable_valid, runtime.copied, runtime.eligible_by_path, runtime.runtime_discovered, runtime.enabled, runtime.invoked]) {
        for (const id of value.evidenceIds) assert.ok(evidenceIds.has(id), `missing demo evidence ${id}`);
      }
    }
  }
  for (const instance of report.instances) assert.ok(rootIds.has(instance.rootId), `missing demo root ${instance.rootId}`);
  for (const relation of report.relations) {
    for (const key of ["instanceId", "sourceInstanceId", "shadowedBy"]) {
      if (relation[key]) assert.ok(ids.has(relation[key]), `missing relation ${key} ${relation[key]}`);
    }
    for (const id of relation.instanceIds || []) assert.ok(ids.has(id), `missing relation instance ${id}`);
  }
  const unknownStates = report.skills.reduce((total, skill) => total + Object.values(skill.runtimes)
    .flatMap((runtime) => [runtime.copied, runtime.eligible_by_path, runtime.runtime_discovered, runtime.enabled, runtime.invoked])
    .filter((value) => value.state === "unknown").length, 0);
  assert.equal(report.summary.unknownStates, unknownStates);
});

test("HTML is self-contained, escapes data, and leaks no body or home path", () => {
  const secretHome = join(tmpdir(), "skillwitness-html-home-canary");
  const html = renderHtml(taintedReport(secretHome));

  assert.equal(typeof html, "string");
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<style(?:\s|>)/i);
  assert.match(html, /PVE\?\?\?/);
  assert.match(html, /Needs attention/);
  assert.match(html, /<code>drift<\/code>/);
  assert.match(html, /Compare ~\/\.claude\/skills\/portable-demo\/SKILL\.md/);
  assert.match(html, /&lt;img(?:\s|&)/i);
  assert.doesNotMatch(html, new RegExp(escapeRegExp(HTML_PAYLOAD)));
  assert.doesNotMatch(html, new RegExp(escapeRegExp(secretHome)));
  assert.doesNotMatch(html, new RegExp(BODY_CANARY));
  assert.doesNotMatch(html, /<link\b/i);
  assert.doesNotMatch(
    html,
    /<(?:a|script|img|iframe)\b[^>]+\b(?:href|src)\s*=\s*["'](?:https?:)?\/\//i
  );
  assert.doesNotMatch(html, /<(?:script|img|iframe)\b[^>]+\bsrc\s*=/i);
  assert.doesNotMatch(html, /@import|\bfetch\s*\(|XMLHttpRequest|sendBeacon/i);
});

test("report --html writes the self-contained demo report to the requested path", async (t) => {
  const { base } = makeSandbox(t);
  const missingHome = join(base, "home-must-stay-missing");
  const output = join(base, "skillwitness-report.html");

  const result = await invokeCli([
    "report",
    "--html",
    output,
    "--demo",
    "--home",
    missingHome
  ], { home: missingHome, cwd: missingHome });

  assert.equal(result.exitCode, 0);
  assert.equal(result.stderr, "");
  assert.equal(statSync(output).isFile(), true);
  const html = readFileSync(output, "utf8");
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /PVE\?\?\?/);
  assert.doesNotMatch(html, new RegExp(escapeRegExp(missingHome)));
  assert.doesNotMatch(html, new RegExp(BODY_CANARY));
  assert.doesNotMatch(
    html,
    /<(?:a|link|script|img|iframe)\b[^>]+\b(?:href|src)\s*=\s*["'](?:https?:)?\/\//i
  );
  assert.equal(statPathExists(missingHome), false);
});

test("report success output redacts a selected home path", async (t) => {
  const { home, cwd } = makeSandbox(t);
  const output = join(home, "reports", "receipt.html");
  mkdirSync(dirname(output), { recursive: true });

  const result = await invokeCli(["report", "--html", output, "--demo", "--home", home], { home, cwd });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /~\/reports\/receipt\.html/);
  assert.doesNotMatch(result.stdout, new RegExp(escapeRegExp(home)));
});

function statPathExists(path) {
  try {
    statSync(path);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
