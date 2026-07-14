import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { analyzeInventory } from "./analyze.mjs";
import { demoReport } from "./demo.mjs";
import { scanInventory } from "./inventory.mjs";
import { redactPath } from "./path-utils.mjs";
import { renderHtml } from "./render-html.mjs";
import { renderJson } from "./render-json.mjs";
import { renderExplanation, renderTerminal } from "./render-terminal.mjs";
import { buildRuntimeRoots, resolveUserPath, RUNTIMES } from "./runtime-registry.mjs";
import { validateSkillPath } from "./validate.mjs";

export const VERSION = "0.2.0-rc.1";
const PUBLIC_COMMAND = "npx --yes github:daijx66-crypto/skillwitness";

const HELP = `SkillWitness ${VERSION}
Validate Agent Skills and separate path evidence from runtime proof.

First minute:
  ${PUBLIC_COMMAND} --demo
  ${PUBLIC_COMMAND} explain portable-demo --demo
  ${PUBLIC_COMMAND} validate <skill-directory> --strict

Usage:
  skillwitness validate [PATH...] [--json] [--strict]
  skillwitness inventory [--json] [--demo]
  skillwitness explain <NAME> [--json] [--demo]
  skillwitness report --html <PATH> [--demo]

Options:
  --platform <id|all>         claude-code, codex, cursor, openclaw, hermes
  --home <path>               alternate home root
  --cwd <path>                project context
  --workspace <path>          OpenClaw workspace context
  --source-root <path>        declared provenance source; repeatable
  --extra-root <runtime:path> explicit runtime root; repeatable
  --now <ISO>                 reproducible report timestamp
  --demo                      synthetic in-memory evidence; no filesystem scan
  --json                      versioned JSON output
  --strict                    validation findings exit 1
  --help                      show this help
  --version                   print the version
`;

function output(exitCode, stdout = "", stderr = "") {
  return { exitCode, stdout, stderr };
}

function parseArgs(args) {
  const options = {
    demo: false,
    json: false,
    strict: false,
    platform: "all",
    sourceRoots: [],
    extraRoots: [],
    positionals: [],
    seen: new Set()
  };
  const valueFlags = new Set(["--home", "--cwd", "--workspace", "--platform", "--source-root", "--extra-root", "--now", "--html"]);
  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--demo") { options.demo = true; options.seen.add(arg); }
    else if (arg === "--json") { options.json = true; options.seen.add(arg); }
    else if (arg === "--strict") { options.strict = true; options.seen.add(arg); }
    else if (valueFlags.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`${arg} requires a value`);
      if (arg === "--source-root") options.sourceRoots.push(value);
      else if (arg === "--extra-root") options.extraRoots.push(value);
      else options[arg.slice(2)] = value;
      options.seen.add(arg);
      index += 1;
    } else if (arg.startsWith("--")) throw new Error(`Unknown option: ${arg}`);
    else options.positionals.push(arg);
  }
  return options;
}

function parseNow(value) {
  if (!value) return new Date().toISOString();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid --now timestamp: ${value}`);
  return date.toISOString();
}

function buildReport(options, context) {
  if (options.demo) return demoReport();
  const home = resolve(options.home || context.home || homedir());
  const cwd = resolve(options.cwd || context.cwd || process.cwd());
  const allowedPlatforms = new Set(["all", ...RUNTIMES.map((item) => item.id)]);
  if (!allowedPlatforms.has(options.platform)) throw new Error(`Unknown platform: ${options.platform}`);
  const sourceRoots = options.sourceRoots.map((path) => resolveUserPath(path, home));
  const roots = buildRuntimeRoots({
    platform: options.platform,
    home,
    cwd,
    workspace: options.workspace ? resolveUserPath(options.workspace, home) : null,
    sourceRoots,
    extraRoots: options.extraRoots
  });
  const scanned = scanInventory({ roots, home });
  return analyzeInventory({
    ...scanned,
    roots: scanned.roots,
    home,
    sourceRoots,
    generatedAt: parseNow(options.now)
  });
}

function renderValidation(results, home) {
  const lines = ["SkillWitness validate", ""];
  for (const result of results) {
    lines.push(`${result.valid ? "PASS" : result.status.toUpperCase()} ${redactPath(result.path, home)}`);
    for (const item of result.findings) lines.push(`  ${item.code}${item.field ? ` · ${item.field}` : ""}`);
    lines.push(`  Next: ${validationNextStep(result)}`);
  }
  return `${lines.join("\n")}\n`;
}

function validationNextStep(result) {
  const codes = new Set((result.findings || []).map((finding) => finding.code));
  if (result.valid) return "Run skillwitness inventory to check runtime placement; placement still does not prove loading.";
  if (codes.has("SKILL_FILE_MISSING")) {
    return "Pass a Skill directory containing SKILL.md, or pass the SKILL.md file itself.";
  }
  if (codes.has("SYMLINK_ESCAPE")) {
    return "Replace the escaping symlink, or validate its trusted target directly.";
  }
  if (result.status === "unsupported") {
    return "Simplify the required YAML fields to portable scalars, then rerun with --strict.";
  }
  return "Fix the listed portable-profile fields, then rerun with --strict.";
}

export async function runCli(inputArgs = [], context = {}) {
  let args = [...inputArgs];
  if (args.includes("--help") || args.includes("-h")) return output(0, HELP);
  if (args.includes("--version") || args.includes("-v")) return output(0, `${VERSION}\n`);
  if (!args.length) args = ["inventory"];
  if (args[0]?.startsWith("--")) args = ["inventory", ...args];
  const command = args[0];
  if (!["validate", "inventory", "explain", "report"].includes(command)) {
    return output(2, "", `Unknown command: ${command}\nRun skillwitness --help for usage.\n`);
  }

  let options;
  try {
    options = parseArgs(args);
    const runtimeIds = new Set(RUNTIMES.map((item) => item.id));
    const allowedFlags = {
      validate: new Set(["--json", "--strict", "--home"]),
      inventory: new Set(["--json", "--demo", "--platform", "--home", "--cwd", "--workspace", "--source-root", "--extra-root", "--now"]),
      explain: new Set(["--json", "--demo", "--platform", "--home", "--cwd", "--workspace", "--source-root", "--extra-root", "--now"]),
      report: new Set(["--demo", "--platform", "--home", "--cwd", "--workspace", "--source-root", "--extra-root", "--now", "--html"])
    };
    for (const flag of options.seen) {
      if (!allowedFlags[command].has(flag)) throw new Error(`${flag} is not valid with ${command}`);
    }
    if (!new Set(["all", ...runtimeIds]).has(options.platform)) throw new Error(`Unknown platform: ${options.platform}`);
    if (options.now) parseNow(options.now);
    for (const entry of options.extraRoots) {
      const split = entry.indexOf(":");
      const runtime = split > 0 ? entry.slice(0, split) : "";
      const path = split > 0 ? entry.slice(split + 1) : "";
      if (!runtime || !path) throw new Error(`Invalid --extra-root: ${entry}`);
      if (!runtimeIds.has(runtime)) throw new Error(`Unknown extra-root runtime: ${runtime}`);
      if (options.platform !== "all" && runtime !== options.platform) {
        throw new Error(`Extra root ${runtime} is outside --platform ${options.platform}`);
      }
    }
    if (["inventory", "report"].includes(command) && options.positionals.length) {
      throw new Error(`${command} does not accept positional arguments`);
    }
    if (command === "explain" && options.positionals.length !== 1) throw new Error("explain requires one skill name");
    if (command === "report" && !options.html) throw new Error("report requires --html <path>");
    if (command !== "validate" && options.strict) throw new Error("--strict is only valid with validate");
  } catch (error) {
    return output(2, "", `${error.message}\nRun skillwitness --help for usage.\n`);
  }

  try {
    const home = resolve(options.home || context.home || homedir());
    if (command === "validate") {
      const paths = options.positionals.length ? options.positionals : [options.cwd || context.cwd || process.cwd()];
      const results = await Promise.all(paths.map(async (path) => ({
        path: resolve(path),
        ...await validateSkillPath(resolve(path))
      })));
      const stdout = options.json
        ? `${JSON.stringify(results.map((item) => ({
          path: redactPath(item.path, home),
          status: item.status,
          valid: item.valid,
          name: item.name,
          descriptionLength: item.descriptionLength,
          bodyLength: item.bodyLength,
          byteLength: item.byteLength,
          contentHash: item.contentHash,
          findings: item.findings
        })), null, 2)}\n`
        : renderValidation(results, home);
      return output(options.strict && results.some((item) => !item.valid) ? 1 : 0, stdout);
    }

    const report = buildReport(options, context);
    if (command === "inventory") return output(0, options.json ? renderJson(report) : renderTerminal(report));
    if (command === "explain") {
      const explanation = renderExplanation(report, options.positionals[0]);
      if (!explanation) return output(1, "", `Skill not found: ${options.positionals[0]}\n`);
      return output(0, options.json ? renderJson(report) : explanation);
    }
    const path = resolve(options.html);
    writeFileSync(path, renderHtml(report));
    return output(0, `Wrote SkillWitness report: ${redactPath(path, home)}\n`);
  } catch (error) {
    return output(3, "", `SkillWitness failed: ${error.message}\n`);
  }
}
