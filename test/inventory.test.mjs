import assert from "node:assert/strict";
import {
  mkdirSync,
  linkSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import test from "node:test";
import { analyzeInventory } from "../src/analyze.mjs";
import { scanInventory } from "../src/inventory.mjs";
import { buildRuntimeRoots } from "../src/runtime-registry.mjs";

const NOW = "2026-07-11T06:00:00.000Z";

function makeSandbox(t) {
  const base = mkdtempSync(join(tmpdir(), "skillwitness-inventory-"));
  const home = join(base, "home");
  const cwd = join(home, "project");
  const workspace = join(home, "workspace");
  const source = join(home, "source-skills");
  for (const path of [home, cwd, workspace, source]) {
    mkdirSync(path, { recursive: true });
  }
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return { base, home, cwd, workspace, source };
}

function skillDocument(name, marker = "portable") {
  return [
    "---",
    `name: ${name}`,
    `description: Use when testing ${name}.`,
    "---",
    "",
    `# ${name}`,
    "",
    `Synthetic fixture: ${marker}.`,
    ""
  ].join("\n");
}

function writeSkill(root, name, marker = "portable") {
  const file = join(root, name, "SKILL.md");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, skillDocument(name, marker));
  return file;
}

function pipeline({ home, cwd, workspace, sourceRoots = [] }) {
  const roots = buildRuntimeRoots({
    platform: "all",
    home,
    cwd,
    workspace,
    sourceRoots
  });
  const scanned = scanInventory({ roots, home });
  return analyzeInventory({
    ...scanned,
    roots: scanned.roots,
    home,
    sourceRoots,
    generatedAt: NOW
  });
}

function rootBy(roots, runtime, suffix) {
  return roots.find((root) =>
    root.runtime === runtime && root.path.endsWith(suffix.split("/").join(sep))
  );
}

function runtimeState(report, skillName, runtime) {
  const skill = report.skills.find((item) => item.name === skillName);
  assert.ok(skill, `missing analyzed skill ${skillName}`);
  assert.ok(skill.runtimes[runtime], `missing ${runtime} state for ${skillName}`);
  return skill.runtimes[runtime];
}

test("runtime registry keeps canonical, cache, and legacy eligibility distinct", (t) => {
  const { home, cwd, workspace, source } = makeSandbox(t);
  const roots = buildRuntimeRoots({
    platform: "all",
    home,
    cwd,
    workspace,
    sourceRoots: [source]
  });

  assert.deepEqual(
    roots.filter((root) => root.runtime !== "source").map((root) => root.runtime)
      .filter((runtime, index, all) => all.indexOf(runtime) === index),
    ["claude-code", "codex", "cursor", "openclaw", "hermes"]
  );

  const claudeCanonical = rootBy(roots, "claude-code", ".claude/skills");
  assert.equal(claudeCanonical.kind, "canonical");
  assert.equal(claudeCanonical.eligibility, "yes");

  const claudeCache = rootBy(roots, "claude-code", ".claude/plugins/cache");
  assert.equal(claudeCache.kind, "cache");
  assert.equal(claudeCache.eligibility, "no");

  const codexLegacy = rootBy(roots, "codex", ".codex/skills");
  assert.equal(codexLegacy.kind, "legacy");
  assert.equal(codexLegacy.eligibility, "unknown");

  const hermesCanonical = rootBy(roots, "hermes", ".hermes/skills");
  assert.equal(hermesCanonical.kind, "canonical");
  assert.equal(hermesCanonical.eligibility, "yes");

  const declaredSource = roots.find((root) => root.runtime === "source");
  assert.equal(declaredSource.kind, "source");
  assert.equal(declaredSource.eligibility, "not_applicable");
});

test("project discovery keeps every directory from cwd to the repository root", (t) => {
  const { home, base } = makeSandbox(t);
  const repo = join(base, "repo");
  const parent = join(repo, "packages");
  const cwd = join(parent, "app");
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(cwd, { recursive: true });

  const roots = buildRuntimeRoots({ platform: "codex", home, cwd, workspace: null });
  const projectRoots = roots
    .filter((root) => root.runtime === "codex" && root.origin === "project")
    .map((root) => root.path);

  assert.deepEqual(projectRoots, [cwd, parent, repo].map((path) => join(path, ".agents", "skills")));
});

test("explicit runtime roots expand a home-relative tilde safely", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  const roots = buildRuntimeRoots({
    platform: "hermes",
    home,
    cwd,
    workspace,
    extraRoots: ["hermes:~/team-skills"]
  });
  const extra = roots.find((root) => root.kind === "extra");

  assert.ok(extra);
  assert.equal(extra.path, join(home, "team-skills"));
});

test("missing registered roots are normal absence, not scan errors", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  const roots = buildRuntimeRoots({ platform: "all", home, cwd, workspace });
  const scanned = scanInventory({ roots, home });

  assert.deepEqual(scanned.instances, []);
  assert.equal(
    scanned.findings.some((finding) => finding.severity === "error"),
    false
  );
  assert.equal(
    scanned.roots.filter((root) => root.exists === false).length > 0,
    true
  );
});

test("a registered runtime root symlink cannot authorize an outside tree", (t) => {
  const { home, cwd, workspace, base } = makeSandbox(t);
  const outsideRoot = join(base, "outside-skill-root");
  writeSkill(outsideRoot, "private-skill", "PRIVATE_ROOT_CANARY_DO_NOT_HASH");
  const registeredRoot = join(home, ".claude", "skills");
  mkdirSync(dirname(registeredRoot), { recursive: true });
  symlinkSync(outsideRoot, registeredRoot);

  const roots = buildRuntimeRoots({ platform: "claude-code", home, cwd, workspace });
  const scanned = scanInventory({ roots, home });

  assert.equal(scanned.instances.some((instance) => instance.name === "private-skill"), false);
  assert.ok(scanned.findings.some((finding) =>
    finding.code === "ROOT_SYMLINK_DISALLOWED" && finding.path === "~/.claude/skills"
  ));
  assert.doesNotMatch(JSON.stringify(scanned), /PRIVATE_ROOT_CANARY_DO_NOT_HASH/);
});

test("a symlinked ancestor cannot authorize an outside registered runtime root", (t) => {
  const { home, cwd, workspace, base } = makeSandbox(t);
  const outsideClaude = join(base, "outside-claude");
  writeSkill(join(outsideClaude, "skills"), "private-ancestor-skill", "PRIVATE_ANCESTOR_CANARY_DO_NOT_HASH");
  symlinkSync(outsideClaude, join(home, ".claude"));

  const roots = buildRuntimeRoots({ platform: "claude-code", home, cwd, workspace });
  const scanned = scanInventory({ roots, home });

  assert.equal(scanned.instances.some((instance) => instance.name === "private-ancestor-skill"), false);
  assert.ok(scanned.findings.some((finding) =>
    finding.code === "ROOT_SYMLINK_DISALLOWED" && finding.path === "~/.claude/skills"
  ));
  assert.doesNotMatch(JSON.stringify(scanned), /PRIVATE_ANCESTOR_CANARY_DO_NOT_HASH/);
});

test("identical bytes without a declared source prove same content, not copying", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  writeSkill(join(home, ".claude", "skills"), "same-bytes");
  writeSkill(join(home, ".agents", "skills"), "same-bytes");

  const report = pipeline({ home, cwd, workspace });
  const sameContent = report.relations.find((relation) =>
    relation.type === "same_content" && relation.skill === "same-bytes"
  );
  assert.ok(sameContent);
  assert.equal(runtimeState(report, "same-bytes", "claude-code").copied.state, "unknown");
  assert.equal(runtimeState(report, "same-bytes", "codex").copied.state, "unknown");
});

test("public instance ids are stable across different absolute home paths", (t) => {
  const first = makeSandbox(t);
  const second = makeSandbox(t);
  writeSkill(join(first.home, ".claude", "skills"), "stable-id");
  writeSkill(join(second.home, ".claude", "skills"), "stable-id");

  const firstReport = pipeline(first);
  const secondReport = pipeline(second);
  const firstId = firstReport.instances.find((item) => item.runtime === "claude-code" && item.name === "stable-id").id;
  const secondId = secondReport.instances.find((item) => item.runtime === "claude-code" && item.name === "stable-id").id;
  assert.equal(firstId, secondId);
});

test("a declared source distinguishes exact copies, aliases, and drift", (t) => {
  const { home, cwd, workspace, source } = makeSandbox(t);
  const sourceExact = writeSkill(source, "exact-copy");
  writeSkill(join(home, ".claude", "skills"), "exact-copy");

  const sourceAlias = writeSkill(source, "linked-skill");
  const aliasFile = join(home, ".cursor", "skills", "linked-skill", "SKILL.md");
  mkdirSync(dirname(aliasFile), { recursive: true });
  symlinkSync(sourceAlias, aliasFile);

  writeSkill(source, "drifted-skill", "source version");
  writeSkill(join(home, ".hermes", "skills"), "drifted-skill", "runtime version");

  const report = pipeline({ home, cwd, workspace, sourceRoots: [source] });

  assert.equal(runtimeState(report, "exact-copy", "claude-code").copied.state, "yes");
  assert.ok(report.relations.some((relation) =>
    relation.type === "copy" && relation.skill === "exact-copy"
  ));

  assert.ok(report.relations.some((relation) =>
    relation.type === "alias" && relation.skill === "linked-skill"
  ));
  assert.notEqual(runtimeState(report, "linked-skill", "cursor").copied.state, "yes");

  assert.ok(report.relations.some((relation) =>
    relation.type === "drift" && relation.skill === "drifted-skill"
  ));
  assert.ok(report.findings.some((finding) =>
    finding.code === "SKILL_CONTENT_DRIFT" && finding.skill === "drifted-skill"
  ));

  assert.equal(sourceExact.endsWith(join("exact-copy", "SKILL.md")), true);
});

test("a hard link is the same file identity, never copied provenance", (t) => {
  const { home, cwd, workspace, source } = makeSandbox(t);
  const sourceFile = writeSkill(source, "hard-linked");
  const targetFile = join(home, ".agents", "skills", "hard-linked", "SKILL.md");
  mkdirSync(dirname(targetFile), { recursive: true });
  linkSync(sourceFile, targetFile);

  const report = pipeline({ home, cwd, workspace, sourceRoots: [source] });
  assert.ok(report.relations.some((relation) => relation.type === "alias" && relation.skill === "hard-linked"));
  assert.equal(runtimeState(report, "hard-linked", "codex").copied.state, "unknown");
  assert.equal(report.relations.some((relation) => relation.type === "copy" && relation.skill === "hard-linked"), false);
});

test("a registered source may back a symlinked skill directory without becoming a copy", (t) => {
  const { home, cwd, workspace, source } = makeSandbox(t);
  writeSkill(source, "directory-alias");
  const target = join(home, ".agents", "skills", "directory-alias");
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(join(source, "directory-alias"), target);

  const report = pipeline({ home, cwd, workspace, sourceRoots: [source] });
  assert.ok(report.instances.some((instance) => instance.runtime === "codex" && instance.name === "directory-alias"));
  assert.ok(report.relations.some((relation) => relation.type === "alias" && relation.skill === "directory-alias"));
  assert.notEqual(runtimeState(report, "directory-alias", "codex").copied.state, "yes");
});

test("a SKILL.md symlink cannot make the scanner read outside registered roots", (t) => {
  const { home, cwd, workspace, base } = makeSandbox(t);
  const privateFile = join(base, "private-canary.txt");
  writeFileSync(privateFile, "PRIVATE_FILE_CANARY_DO_NOT_HASH");
  const linkedFile = join(home, ".claude", "skills", "escaped-skill", "SKILL.md");
  mkdirSync(dirname(linkedFile), { recursive: true });
  symlinkSync(privateFile, linkedFile);

  const report = pipeline({ home, cwd, workspace });
  const instance = report.instances.find((item) => item.name === "escaped-skill");
  assert.ok(instance);
  assert.equal(instance.contentHash, null);
  assert.ok(instance.validation.findings.some((finding) => finding.code === "SYMLINK_ESCAPE"));
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE_FILE_CANARY_DO_NOT_HASH/);
});

test("a broken SKILL.md symlink is never reported as a readable present skill", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  const linkedFile = join(home, ".claude", "skills", "broken-link", "SKILL.md");
  mkdirSync(dirname(linkedFile), { recursive: true });
  symlinkSync(join(home, "missing-target.md"), linkedFile);

  const report = pipeline({ home, cwd, workspace });
  const state = runtimeState(report, "broken-link", "claude-code");
  assert.notEqual(state.present.state, "yes");
  assert.notEqual(state.present.reason, "readable-skill-file");
});

test("Cursor reports unknown precedence while OpenClaw emits its documented winner", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);

  writeSkill(join(cwd, ".agents", "skills"), "cursor-collision", "agents root");
  writeSkill(join(cwd, ".cursor", "skills"), "cursor-collision", "cursor root");

  const openClawWinner = writeSkill(join(workspace, "skills"), "openclaw-order", "workspace");
  writeSkill(join(home, ".openclaw", "skills"), "openclaw-order", "user root");

  const report = pipeline({ home, cwd, workspace });

  assert.ok(report.relations.some((relation) =>
    relation.type === "collision_unknown" &&
    relation.runtime === "cursor" &&
    relation.skill === "cursor-collision"
  ));
  assert.equal(report.relations.some((relation) =>
    ["winner", "shadowed"].includes(relation.type) &&
    relation.runtime === "cursor" &&
    relation.skill === "cursor-collision"
  ), false);

  const winner = report.relations.find((relation) =>
    relation.type === "winner" &&
    relation.runtime === "openclaw" &&
    relation.skill === "openclaw-order"
  );
  assert.ok(winner);
  assert.equal(winner.path, `~/${relative(home, openClawWinner).split(sep).join("/")}`);
  assert.ok(report.relations.some((relation) =>
    relation.type === "shadowed" &&
    relation.runtime === "openclaw" &&
    relation.skill === "openclaw-order" &&
    relation.shadowedBy === winner.instanceId
  ));
});

test("OpenClaw keeps deep files present but outside loader depth eligibility", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  const tooDeep = join(workspace, "skills", "a", "b", "c", "d", "e", "f");
  writeSkill(tooDeep, "deep-openclaw");

  const report = pipeline({ home, cwd, workspace });
  const value = runtimeState(report, "deep-openclaw", "openclaw");
  assert.equal(value.present.state, "yes");
  assert.equal(value.eligible_by_path.state, "no");
});

test("OpenClaw may inspect an allowed alias without claiming path eligibility", (t) => {
  const { home, cwd, workspace, source } = makeSandbox(t);
  const sourceFile = writeSkill(source, "openclaw-alias");
  const targetFile = join(workspace, "skills", "openclaw-alias", "SKILL.md");
  mkdirSync(dirname(targetFile), { recursive: true });
  symlinkSync(sourceFile, targetFile);

  const report = pipeline({ home, cwd, workspace, sourceRoots: [source] });
  assert.equal(runtimeState(report, "openclaw-alias", "openclaw").eligible_by_path.state, "no");
});

test("OpenClaw personal skill-directory aliases remain eligible", (t) => {
  const { home, cwd, workspace, source } = makeSandbox(t);
  writeSkill(source, "personal-alias");
  const target = join(home, ".agents", "skills", "personal-alias");
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(join(source, "personal-alias"), target);

  const report = pipeline({ home, cwd, workspace, sourceRoots: [source] });
  assert.equal(runtimeState(report, "personal-alias", "openclaw").eligible_by_path.state, "yes");
});

test("cache and seed-only trees do not participate in runtime collisions", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  writeSkill(join(home, ".claude", "skills"), "cache-name", "user");
  writeSkill(join(home, ".claude", "plugins", "cache"), "cache-name", "cache");
  writeSkill(join(home, ".hermes", "skills"), "seed-name", "active");
  writeSkill(join(home, ".hermes", "hermes-agent", "skills"), "seed-name", "seed");

  const report = pipeline({ home, cwd, workspace });
  for (const [runtime, skill] of [["claude-code", "cache-name"], ["hermes", "seed-name"]]) {
    assert.equal(report.relations.some((relation) =>
      relation.runtime === runtime && relation.skill === skill &&
      ["winner", "shadowed", "collision_unknown", "coexists"].includes(relation.type)
    ), false);
  }
});

test("an incomplete runtime scan keeps absence unknown", () => {
  const report = analyzeInventory({
    home: "/synthetic/home",
    generatedAt: NOW,
    sourceRoots: [],
    roots: [
      {
        id: "claude-code:canonical:0",
        runtime: "claude-code",
        path: "/synthetic/home/.claude/skills",
        kind: "canonical",
        origin: "user",
        eligibility: "yes",
        precedence: 20,
        exists: true,
        readable: true,
        complete: true
      },
      {
        id: "codex:canonical:0",
        runtime: "codex",
        path: "/synthetic/home/.agents/skills",
        kind: "canonical",
        origin: "user",
        eligibility: "yes",
        precedence: null,
        exists: true,
        readable: false,
        complete: false
      }
    ],
    instances: [
      {
        id: "synthetic-instance",
        runtime: "claude-code",
        rootId: "claude-code:canonical:0",
        rootKind: "canonical",
        rootOrigin: "user",
        rootEligibility: "yes",
        rootPrecedence: 20,
        path: "~/.claude/skills/known-skill/SKILL.md",
        name: "known-skill",
        nameSource: "frontmatter",
        contentHash: "sha256:synthetic",
        realPathFingerprint: "real:synthetic",
        fileIdentityFingerprint: "inode:synthetic",
        symlink: false,
        validation: { status: "valid", valid: true, name: "known-skill", findings: [] }
      }
    ],
    findings: [{ code: "ROOT_UNREADABLE", severity: "warning", runtime: "codex", path: "~/.agents/skills" }]
  });

  const codex = runtimeState(report, "known-skill", "codex");
  assert.equal(codex.present.state, "unknown");
  assert.equal(codex.portable_valid.state, "unknown");
  assert.equal(codex.eligible_by_path.state, "unknown");
});

test("OpenClaw and Hermes registry labels preserve documented provenance", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  const roots = buildRuntimeRoots({
    platform: "all",
    home,
    cwd,
    workspace,
    extraRoots: ["hermes:~/external-skills"]
  });

  assert.equal(roots.find((root) =>
    root.runtime === "openclaw" && root.path === join(home, ".agents", "skills")
  ).origin, "personal-agent");
  assert.equal(rootBy(roots, "openclaw", ".openclaw/skills").origin, "managed-local");
  const hermesExtra = roots.find((root) => root.runtime === "hermes" && root.kind === "extra");
  assert.equal(hermesExtra.precedence > rootBy(roots, "hermes", ".hermes/skills").precedence, true);
});

test("Claude nested project skills coexist instead of inventing a shadow winner", (t) => {
  const { home, base, workspace } = makeSandbox(t);
  const repo = join(base, "claude-repo");
  const cwd = join(repo, "packages", "app");
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(cwd, { recursive: true });
  writeSkill(join(repo, ".claude", "skills"), "nested-claude", "repo scope");
  writeSkill(join(cwd, ".claude", "skills"), "nested-claude", "app scope");

  const report = pipeline({ home, cwd, workspace });
  assert.ok(report.relations.some((relation) =>
    relation.type === "coexists" &&
    relation.runtime === "claude-code" &&
    relation.skill === "nested-claude"
  ));
  assert.equal(report.relations.some((relation) =>
    ["winner", "shadowed"].includes(relation.type) &&
    relation.runtime === "claude-code" &&
    relation.skill === "nested-claude"
  ), false);
});

test("path evidence stops at eligibility and redacts the synthetic home", (t) => {
  const { home, cwd, workspace } = makeSandbox(t);
  writeSkill(join(home, ".claude", "skills"), "path-only");
  writeSkill(join(home, ".claude", "plugins", "cache"), "cache-only");

  const report = pipeline({ home, cwd, workspace });
  const canonical = runtimeState(report, "path-only", "claude-code");
  assert.equal(canonical.present.state, "yes");
  assert.equal(canonical.portable_valid.state, "yes");
  assert.equal(canonical.eligible_by_path.state, "yes");
  assert.equal(canonical.runtime_discovered.state, "unknown");
  assert.equal(canonical.enabled.state, "unknown");
  assert.equal(canonical.invoked.state, "unknown");

  const cache = runtimeState(report, "cache-only", "claude-code");
  assert.equal(cache.present.state, "yes");
  assert.equal(cache.eligible_by_path.state, "no");
  assert.equal(cache.runtime_discovered.state, "unknown");

  const serialized = JSON.stringify(report);
  assert.doesNotMatch(serialized, new RegExp(home.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(serialized, /~\/.claude\/skills\/path-only\/SKILL\.md/);
});
