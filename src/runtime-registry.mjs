import { existsSync } from "node:fs";
import { dirname, join, parse, resolve } from "node:path";

export const RUNTIMES = [
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "cursor", label: "Cursor" },
  { id: "openclaw", label: "OpenClaw" },
  { id: "hermes", label: "Hermes" }
];

export function resolveUserPath(path, home) {
  if (path === "~") return resolve(home);
  if (path.startsWith("~/")) return resolve(home, path.slice(2));
  return resolve(path);
}

function projectAncestors(cwd) {
  const start = resolve(cwd);
  let current = start;
  let repositoryRoot = null;
  while (current !== parse(current).root) {
    if (existsSync(join(current, ".git"))) {
      repositoryRoot = current;
      break;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  if (!repositoryRoot) return [start];
  const ancestors = [];
  current = start;
  while (true) {
    ancestors.push(current);
    if (current === repositoryRoot) break;
    current = dirname(current);
  }
  return ancestors;
}

function add(list, runtime, path, options) {
  const index = list.filter((item) => item.runtime === runtime).length;
  list.push({
    id: `${runtime}:${options.kind}:${index}`,
    runtime,
    path: resolve(path),
    boundary: resolve(options.boundary || dirname(path)),
    kind: options.kind,
    origin: options.origin || options.kind,
    eligibility: options.eligibility,
    precedence: options.precedence ?? null,
    maxDiscoveryDepth: options.maxDiscoveryDepth ?? null,
    recursive: true,
    label: options.label || options.origin || options.kind
  });
}

function addClaude(list, home, ancestors) {
  add(list, "claude-code", join(home, ".claude", "skills"), {
    kind: "canonical", origin: "user", eligibility: "yes", precedence: 20, boundary: home
  });
  ancestors.forEach((path, index) => add(list, "claude-code", join(path, ".claude", "skills"), {
    kind: "canonical", origin: "project", eligibility: "yes", precedence: 30 + index, boundary: path
  }));
  add(list, "claude-code", join(home, ".claude", "plugins", "cache"), {
    kind: "cache", origin: "plugin-cache", eligibility: "no", boundary: home
  });
}

function addCodex(list, home, ancestors) {
  add(list, "codex", join(home, ".agents", "skills"), {
    kind: "canonical", origin: "user", eligibility: "yes", boundary: home
  });
  ancestors.forEach((path) => add(list, "codex", join(path, ".agents", "skills"), {
    kind: "canonical", origin: "project", eligibility: "yes", boundary: path
  }));
  add(list, "codex", "/etc/codex/skills", {
    kind: "canonical", origin: "admin", eligibility: "yes", boundary: "/etc"
  });
  add(list, "codex", join(home, ".codex", "skills"), {
    kind: "legacy", origin: "legacy-observed", eligibility: "unknown", boundary: home
  });
  add(list, "codex", join(home, ".codex", "plugins", "cache"), {
    kind: "cache", origin: "plugin-cache", eligibility: "no", boundary: home
  });
}

function addCursor(list, home, ancestors) {
  for (const [relative, origin] of [
    [[".agents", "skills"], "compat-user"],
    [[".cursor", "skills"], "user"],
    [[".claude", "skills"], "compat-user"],
    [[".codex", "skills"], "compat-user"]
  ]) add(list, "cursor", join(home, ...relative), {
    kind: "canonical", origin, eligibility: "yes", boundary: home
  });
  for (const ancestor of ancestors) {
    for (const [relative, origin] of [
      [[".agents", "skills"], "compat-project"],
      [[".cursor", "skills"], "project"],
      [[".claude", "skills"], "compat-project"],
      [[".codex", "skills"], "compat-project"]
    ]) add(list, "cursor", join(ancestor, ...relative), {
      kind: "canonical", origin, eligibility: "yes", boundary: ancestor
    });
  }
  add(list, "cursor", join(home, ".cursor", "skills-cursor"), {
    kind: "internal", origin: "bundled-observed", eligibility: "unknown", boundary: home
  });
}

function addOpenClaw(list, home, workspace, explicitWorkspace) {
  add(list, "openclaw", join(workspace, "skills"), {
    kind: "canonical", origin: "workspace", eligibility: explicitWorkspace ? "yes" : "unknown", precedence: 10, maxDiscoveryDepth: 6, boundary: workspace
  });
  add(list, "openclaw", join(workspace, ".agents", "skills"), {
    kind: "canonical", origin: "workspace-agents", eligibility: explicitWorkspace ? "yes" : "unknown", precedence: 20, maxDiscoveryDepth: 6, boundary: workspace
  });
  add(list, "openclaw", join(home, ".agents", "skills"), {
    kind: "canonical", origin: "personal-agent", eligibility: "yes", precedence: 30, maxDiscoveryDepth: 6, boundary: home
  });
  add(list, "openclaw", join(home, ".openclaw", "skills"), {
    kind: "canonical", origin: "managed-local", eligibility: "yes", precedence: 40, maxDiscoveryDepth: 6, boundary: home
  });
}

function addHermes(list, home) {
  add(list, "hermes", join(home, ".hermes", "skills"), {
    kind: "canonical", origin: "user", eligibility: "yes", precedence: 10, boundary: home
  });
  add(list, "hermes", join(home, ".hermes", "hermes-agent", "skills"), {
    kind: "source", origin: "bundled-seed", eligibility: "no", boundary: home
  });
}

export function buildRuntimeRoots({
  platform = "all",
  home,
  cwd,
  workspace = null,
  sourceRoots = [],
  extraRoots = []
}) {
  const roots = [];
  const ancestors = projectAncestors(cwd);
  const selected = platform === "all" ? RUNTIMES.map((item) => item.id) : [platform];
  if (selected.includes("claude-code")) addClaude(roots, home, ancestors);
  if (selected.includes("codex")) addCodex(roots, home, ancestors);
  if (selected.includes("cursor")) addCursor(roots, home, ancestors);
  if (selected.includes("openclaw")) {
    addOpenClaw(roots, home, resolveUserPath(workspace || join(home, ".openclaw", "workspace"), home), Boolean(workspace));
  }
  if (selected.includes("hermes")) addHermes(roots, home);

  sourceRoots.forEach((path) => add(roots, "source", resolveUserPath(path, home), {
    kind: "source", origin: "declared-source", eligibility: "not_applicable"
  }));
  extraRoots.forEach((entry) => {
    const value = typeof entry === "string" ? entry : `${entry.runtime}:${entry.path}`;
    const split = value.indexOf(":");
    if (split <= 0) return;
    const runtime = value.slice(0, split);
    const path = resolveUserPath(value.slice(split + 1), home);
    if (!selected.includes(runtime)) return;
    add(roots, runtime, path, {
      kind: "extra",
      origin: "explicit-extra",
      eligibility: "unknown",
      precedence: runtime === "hermes" ? 20 : runtime === "openclaw" ? 60 : null,
      maxDiscoveryDepth: runtime === "openclaw" ? 6 : null
    });
  });
  const seen = new Set();
  return roots.filter((root) => {
    const key = `${root.runtime}\0${root.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
