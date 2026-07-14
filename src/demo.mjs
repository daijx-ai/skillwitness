import { RUNTIMES } from "./runtime-registry.mjs";
import { relationDiagnostics } from "./relation-diagnostics.mjs";

function state(value, reason, evidenceIds = []) {
  return { state: value, reason, evidenceIds };
}

function absentRuntime() {
  return {
    present: state("no", "no-instance"),
    portable_valid: state("not_applicable", "not-present"),
    copied: state("not_applicable", "not-present"),
    eligible_by_path: state("not_applicable", "not-present"),
    runtime_discovered: state("unknown", "no-runtime-receipt"),
    enabled: state("unknown", "no-runtime-receipt"),
    invoked: state("unknown", "no-runtime-receipt"),
    instanceIds: [],
    paths: []
  };
}

function presentRuntime(path, id, prefix, copied = "unknown") {
  const copiedReason = copied === "yes"
    ? "declared-source-exact-hash"
    : copied === "no"
      ? "declared-source-content-drift"
      : "no-declared-source";
  return {
    present: state("yes", "readable-skill-file", [`${prefix}-present`]),
    portable_valid: state("yes", "portable-profile-passed", [`${prefix}-valid`]),
    copied: state(copied, copiedReason, ["yes", "no"].includes(copied) ? [`${prefix}-copy`] : []),
    eligible_by_path: state("yes", "documented-runtime-root", [`${prefix}-eligible`]),
    runtime_discovered: state("unknown", "no-runtime-owned-catalog-receipt"),
    enabled: state("unknown", "no-runtime-owned-enable-receipt"),
    invoked: state("unknown", "no-runtime-owned-invocation-receipt"),
    instanceIds: [id],
    paths: [path]
  };
}

export function demoReport() {
  const runtimes = Object.fromEntries(RUNTIMES.map((runtime) => [runtime.id, absentRuntime()]));
  runtimes["claude-code"] = presentRuntime(
    "~/.claude/skills/portable-demo/SKILL.md",
    "demo-instance-1",
    "demo-claude",
    "no"
  );
  runtimes.codex = presentRuntime(
    "~/.agents/skills/portable-demo/SKILL.md",
    "demo-instance-2",
    "demo-codex",
    "yes"
  );
  const report = {
    schemaVersion: "0.2",
    generatedAt: "2026-07-11T06:00:00.000Z",
    readOnly: true,
    synthetic: true,
    scope: {
      platforms: RUNTIMES.map((runtime) => runtime.id),
      sourceRoots: ["~/source-skills"]
    },
    roots: [
      {
        id: "claude-code:canonical:0",
        runtime: "claude-code",
        kind: "canonical",
        origin: "user",
        eligibility: "yes",
        precedence: 20,
        path: "~/.claude/skills",
        exists: true,
        readable: true,
        complete: true
      },
      {
        id: "codex:canonical:0",
        runtime: "codex",
        kind: "canonical",
        origin: "user",
        eligibility: "yes",
        precedence: null,
        path: "~/.agents/skills",
        exists: true,
        readable: true,
        complete: true
      },
      {
        id: "source:source:0",
        runtime: "source",
        kind: "source",
        origin: "declared-source",
        eligibility: "not_applicable",
        precedence: null,
        path: "~/source-skills",
        exists: true,
        readable: true,
        complete: true
      }
    ],
    instances: [
      {
        id: "demo-instance-1",
        runtime: "claude-code",
        rootId: "claude-code:canonical:0",
        rootKind: "canonical",
        rootOrigin: "user",
        path: "~/.claude/skills/portable-demo/SKILL.md",
        name: "portable-demo",
        nameSource: "frontmatter",
        contentHash: "sha256:demo-drifted",
        symlink: false,
        validation: {
          status: "valid",
          valid: true,
          name: "portable-demo",
          descriptionLength: 43,
          bodyLength: 92,
          byteLength: 196,
          findings: []
        }
      },
      {
        id: "demo-instance-2",
        runtime: "codex",
        rootId: "codex:canonical:0",
        rootKind: "canonical",
        rootOrigin: "user",
        path: "~/.agents/skills/portable-demo/SKILL.md",
        name: "portable-demo",
        nameSource: "frontmatter",
        contentHash: "sha256:demo",
        symlink: false,
        validation: {
          status: "valid",
          valid: true,
          name: "portable-demo",
          descriptionLength: 43,
          bodyLength: 92,
          byteLength: 196,
          findings: []
        }
      },
      {
        id: "demo-source-1",
        runtime: "source",
        rootId: "source:source:0",
        rootKind: "source",
        rootOrigin: "declared-source",
        path: "~/source-skills/portable-demo/SKILL.md",
        name: "portable-demo",
        nameSource: "frontmatter",
        contentHash: "sha256:demo",
        symlink: false,
        validation: {
          status: "valid",
          valid: true,
          name: "portable-demo",
          descriptionLength: 43,
          bodyLength: 92,
          byteLength: 196,
          findings: []
        }
      }
    ],
    skills: [{ id: "skill:portable-demo", name: "portable-demo", runtimes }],
    relations: [
      {
        type: "drift",
        skill: "portable-demo",
        instanceId: "demo-instance-1",
        sourceInstanceId: "demo-source-1",
        match: "drifted",
        path: "~/.claude/skills/portable-demo/SKILL.md"
      },
      {
        type: "copy",
        skill: "portable-demo",
        instanceId: "demo-instance-2",
        sourceInstanceId: "demo-source-1",
        match: "exact",
        path: "~/.agents/skills/portable-demo/SKILL.md"
      }
    ],
    evidence: [
      {
        id: "demo-claude-present",
        kind: "filesystem",
        runtime: "claude-code",
        claim: "skill-file-present",
        result: "yes",
        locator: "~/.claude/skills/portable-demo/SKILL.md"
      },
      { id: "demo-claude-valid", kind: "validation", runtime: "claude-code", claim: "portable-profile-passed", result: "yes" },
      { id: "demo-claude-eligible", kind: "path", runtime: "claude-code", claim: "documented-runtime-root", result: "yes" },
      { id: "demo-claude-copy", kind: "content", runtime: "claude-code", claim: "declared-source-content-relation", result: "no", contentHash: "sha256:demo-drifted" },
      { id: "demo-codex-present", kind: "filesystem", runtime: "codex", claim: "skill-file-present", result: "yes", locator: "~/.agents/skills/portable-demo/SKILL.md" },
      { id: "demo-codex-valid", kind: "validation", runtime: "codex", claim: "portable-profile-passed", result: "yes" },
      { id: "demo-codex-eligible", kind: "path", runtime: "codex", claim: "documented-runtime-root", result: "yes" },
      { id: "demo-codex-copy", kind: "content", runtime: "codex", claim: "declared-source-exact-hash", result: "yes", contentHash: "sha256:demo" }
    ],
    findings: [
      {
        code: "SKILL_CONTENT_DRIFT",
        severity: "warning",
        skill: "portable-demo"
      },
      {
        code: "RUNTIME_STATES_UNPROVEN",
        severity: "info",
        runtime: "claude-code",
        skill: "portable-demo"
      }
    ],
    summary: { instances: 3, skills: 1, errors: 0, warnings: 1, unknownStates: 15 }
  };
  report.diagnostics = relationDiagnostics(report);
  return report;
}
