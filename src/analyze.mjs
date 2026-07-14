import { RUNTIMES } from "./runtime-registry.mjs";
import { redactPath } from "./path-utils.mjs";
import { relationDiagnostics } from "./relation-diagnostics.mjs";

function state(value, reason, evidenceIds = []) {
  return { state: value, reason, evidenceIds };
}

function groupBy(items, key) {
  const groups = new Map();
  for (const item of items) {
    const value = typeof key === "function" ? key(item) : item[key];
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(item);
  }
  return groups;
}

function uniquePhysical(items) {
  return [...new Map(items.map((item) => [item.fileIdentityFingerprint || item.realPathFingerprint, item])).values()];
}

function sanitizeInstance(instance) {
  return {
    id: instance.id,
    runtime: instance.runtime,
    rootId: instance.rootId,
    rootKind: instance.rootKind,
    rootOrigin: instance.rootOrigin,
    path: instance.path,
    name: instance.name,
    nameSource: instance.nameSource,
    contentHash: instance.contentHash,
    symlink: instance.symlink,
    validation: instance.validation
  };
}

function observedPresent(items) {
  const codes = items.flatMap((item) => item.validation.findings.map((finding) => finding.code));
  const readable = items.some((item) => !item.validation.findings.some((finding) =>
    ["SKILL_FILE_MISSING", "SKILL_FILE_UNREADABLE", "SKILL_FILE_NOT_REGULAR", "SYMLINK_ESCAPE"].includes(finding.code)
  ));
  if (readable) return state("yes", "readable-skill-file");
  if (codes.some((code) => ["SKILL_FILE_UNREADABLE", "SYMLINK_ESCAPE"].includes(code))) {
    return state("unknown", "skill-file-not-safely-readable");
  }
  return state("no", "no-readable-regular-skill-file");
}

function findingSeverity(code) {
  if ([
    "REQUIRED_FIELD_UNSUPPORTED",
    "SKILL_FILE_MISSING",
    "SKILL_FILE_UNREADABLE",
    "SKILL_FILE_NOT_REGULAR",
    "SYMLINK_ESCAPE"
  ].includes(code)) return "warning";
  return "error";
}

function relationForCopies(name, runtimeItems, sourceItems, relations, findings) {
  if (!runtimeItems.length || !sourceItems.length) return state("unknown", "no-declared-source");
  let exact = false;
  let drift = false;
  for (const target of runtimeItems) {
    for (const source of sourceItems) {
      const sameFile = (target.fileIdentityFingerprint && target.fileIdentityFingerprint === source.fileIdentityFingerprint) ||
        target.realPathFingerprint === source.realPathFingerprint;
      if (sameFile) {
        relations.push({
          type: "alias",
          skill: name,
          instanceId: target.id,
          sourceInstanceId: source.id,
          path: target.path
        });
      } else if (target.contentHash && target.contentHash === source.contentHash) {
        exact = true;
        relations.push({
          type: "copy",
          skill: name,
          instanceId: target.id,
          sourceInstanceId: source.id,
          match: "exact",
          path: target.path
        });
      } else if (target.contentHash && source.contentHash) {
        drift = true;
        relations.push({
          type: "drift",
          skill: name,
          instanceId: target.id,
          sourceInstanceId: source.id,
          match: "drifted",
          path: target.path
        });
      }
    }
  }
  if (drift) findings.push({
    code: "SKILL_CONTENT_DRIFT",
    severity: "warning",
    skill: name
  });
  if (exact && drift) return state("unknown", "mixed-exact-and-drifted-targets");
  if (exact) return state("yes", "declared-source-exact-hash");
  if (drift) return state("no", "declared-source-content-drift");
  return state("unknown", "source-relation-unproven");
}

function addContentRelations(name, runtimeItems, sourceItems, relations) {
  if (sourceItems.length) return;
  const byHash = groupBy(
    runtimeItems.filter((item) => item.contentHash),
    "contentHash"
  );
  for (const [contentHash, items] of byHash) {
    const physical = uniquePhysical(items);
    if (physical.length > 1) relations.push({
      type: "same_content",
      skill: name,
      contentHash,
      instanceIds: physical.map((item) => item.id).sort()
    });
  }
}

function addAliasRelations(name, items, relations) {
  const byRealPath = groupBy(items, (item) => item.fileIdentityFingerprint || item.realPathFingerprint);
  for (const group of byRealPath.values()) {
    if (group.length < 2) continue;
    if (relations.some((item) => item.type === "alias" && item.skill === name && group.some((entry) => entry.id === item.instanceId))) continue;
    relations.push({
      type: "alias",
      skill: name,
      instanceIds: group.map((item) => item.id).sort(),
      paths: [...new Set(group.map((item) => item.path))].sort()
    });
  }
}

function addCollisionRelations(name, runtime, items, relations) {
  const activeItems = items.filter((item) =>
    !["cache", "source", "legacy"].includes(item.rootKind) && item.rootEligibility !== "no"
  );
  const physical = uniquePhysical(activeItems);
  if (physical.length < 2) return;
  if (runtime === "cursor") {
    relations.push({
      type: "collision_unknown",
      runtime,
      skill: name,
      instanceIds: physical.map((item) => item.id).sort()
    });
    return;
  }
  if (runtime === "claude-code" && physical.every((item) => item.rootOrigin === "project")) {
    relations.push({
      type: "coexists",
      runtime,
      skill: name,
      reason: "nested-project-scope",
      instanceIds: physical.map((item) => item.id).sort()
    });
    return;
  }
  if (["openclaw", "hermes", "claude-code"].includes(runtime)) {
    const ranked = physical.filter((item) => Number.isFinite(item.rootPrecedence))
      .sort((a, b) => a.rootPrecedence - b.rootPrecedence || a.path.localeCompare(b.path));
    if (ranked.length === physical.length) {
      const winner = ranked[0];
      relations.push({ type: "winner", runtime, skill: name, instanceId: winner.id, path: winner.path });
      for (const item of ranked.slice(1)) relations.push({
        type: "shadowed",
        runtime,
        skill: name,
        instanceId: item.id,
        path: item.path,
        shadowedBy: winner.id
      });
      return;
    }
  }
  relations.push({
    type: runtime === "codex" ? "coexists" : "collision_unknown",
    runtime,
    skill: name,
    instanceIds: physical.map((item) => item.id).sort()
  });
}

export function analyzeInventory({
  instances,
  roots,
  findings: scanFindings = [],
  home,
  sourceRoots = [],
  generatedAt = new Date().toISOString(),
  synthetic = false
}) {
  const platformIds = RUNTIMES.map((item) => item.id)
    .filter((runtime) => roots.some((root) => root.runtime === runtime));
  const evidence = [];
  const relations = [];
  const findings = [...scanFindings];
  const sourceInstances = instances.filter((item) => item.runtime === "source");
  const runtimeInstances = instances.filter((item) => item.runtime !== "source");
  const byName = groupBy([...runtimeInstances, ...sourceInstances], "name");
  const skills = [];

  for (const [name, allItems] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
    const sources = allItems.filter((item) => item.runtime === "source");
    const runtimeItems = allItems.filter((item) => item.runtime !== "source");
    if (!runtimeItems.length) continue;
    addAliasRelations(name, allItems, relations);
    addContentRelations(name, runtimeItems, sources, relations);
    const runtimes = {};
    for (const runtime of platformIds) {
      const items = runtimeItems.filter((item) => item.runtime === runtime);
      if (!items.length) {
        const incomplete = roots.some((root) =>
          root.runtime === runtime && root.exists === true && (root.readable === false || root.complete === false)
        );
        runtimes[runtime] = {
          present: incomplete ? state("unknown", "runtime-scan-incomplete") : state("no", "no-instance"),
          portable_valid: incomplete ? state("unknown", "runtime-scan-incomplete") : state("not_applicable", "not-present"),
          copied: incomplete ? state("unknown", "runtime-scan-incomplete") : state("not_applicable", "not-present"),
          eligible_by_path: incomplete ? state("unknown", "runtime-scan-incomplete") : state("not_applicable", "not-present"),
          runtime_discovered: state("unknown", "no-runtime-receipt"),
          enabled: state("unknown", "no-runtime-receipt"),
          invoked: state("unknown", "no-runtime-receipt"),
          instanceIds: [],
          paths: []
        };
        continue;
      }

      const presentEvidence = `ev-${evidence.length + 1}`;
      const present = observedPresent(items);
      evidence.push({
        id: presentEvidence,
        kind: "filesystem",
        runtime,
        claim: "skill-file-present",
        result: present.state,
        locators: [...new Set(items.map((item) => item.path))].sort()
      });
      const validItems = items.filter((item) => item.validation.status === "valid");
      const unsupported = items.some((item) => item.validation.status === "unsupported");
      const eligibility = items.map((item) => item.rootEligibility);
      let portableValid = present.state === "no"
        ? state("not_applicable", "not-present")
        : present.state === "unknown"
          ? state("unknown", "skill-file-not-safely-readable")
          : validItems.length
            ? state("yes", "portable-profile-passed")
            : unsupported
              ? state("unknown", "required-yaml-unsupported")
              : state("no", "portable-profile-failed");
      if (portableValid.state !== "not_applicable") {
        const id = `ev-${evidence.length + 1}`;
        evidence.push({
          id,
          kind: "validation",
          runtime,
          claim: "portable-profile",
          result: portableValid.state,
          locators: [...new Set(items.map((item) => item.path))].sort()
        });
        portableValid = state(portableValid.state, portableValid.reason, [id]);
      }
      let eligibleByPath = present.state !== "yes"
        ? state("unknown", "skill-file-not-safely-readable")
        : eligibility.includes("yes")
          ? state("yes", "documented-runtime-root")
          : eligibility.every((value) => value === "no")
            ? state("no", "cache-or-source-only-root")
            : state("unknown", "runtime-context-required");
      const eligibilityEvidenceId = `ev-${evidence.length + 1}`;
      evidence.push({
        id: eligibilityEvidenceId,
        kind: "path",
        runtime,
        claim: "runtime-path-eligibility",
        result: eligibleByPath.state,
        locators: [...new Set(items.map((item) => item.path))].sort()
      });
      eligibleByPath = state(eligibleByPath.state, eligibleByPath.reason, [eligibilityEvidenceId]);
      let copied = relationForCopies(name, items, sources, relations, findings);
      if (["yes", "no"].includes(copied.state)) {
        const id = `ev-${evidence.length + 1}`;
        evidence.push({
          id,
          kind: "content",
          runtime,
          claim: "declared-source-content-relation",
          result: copied.state,
          contentHash: items.find((item) => item.contentHash)?.contentHash
        });
        copied = state(copied.state, copied.reason, [id]);
      }
      runtimes[runtime] = {
        present: state(present.state, present.reason, [presentEvidence]),
        portable_valid: portableValid,
        copied,
        eligible_by_path: eligibleByPath,
        runtime_discovered: state("unknown", "no-runtime-owned-catalog-receipt"),
        enabled: state("unknown", "no-runtime-owned-enable-receipt"),
        invoked: state("unknown", "no-runtime-owned-invocation-receipt"),
        instanceIds: [...new Set(items.map((item) => item.id))].sort(),
        paths: [...new Set(items.map((item) => item.path))].sort()
      };
      for (const item of items) {
        for (const itemFinding of item.validation.findings) findings.push({
          ...itemFinding,
          severity: findingSeverity(itemFinding.code),
          runtime,
          skill: name,
          path: item.path
        });
      }
      addCollisionRelations(name, runtime, items, relations);
    }
    skills.push({
      id: `skill:${name}`,
      name,
      runtimes
    });
  }

  const sanitizedRoots = roots.map((root) => ({
    id: root.id,
    runtime: root.runtime,
    kind: root.kind,
    origin: root.origin,
    eligibility: root.eligibility,
    precedence: root.precedence,
    maxDiscoveryDepth: root.maxDiscoveryDepth,
    path: redactPath(root.path, home),
    ...(Object.hasOwn(root, "exists") ? { exists: root.exists, readable: root.readable, complete: root.complete } : {})
  }));
  const sanitizedInstances = instances.map(sanitizeInstance)
    .sort((a, b) => a.runtime.localeCompare(b.runtime) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
  const errorCount = findings.filter((item) => item.severity === "error").length;
  const warningCount = findings.filter((item) => item.severity === "warning").length;
  const unknownStates = skills.reduce((total, skill) => total + Object.values(skill.runtimes)
    .reduce((count, runtime) => count + [
      runtime.copied,
      runtime.eligible_by_path,
      runtime.runtime_discovered,
      runtime.enabled,
      runtime.invoked
    ].filter((item) => item.state === "unknown").length, 0), 0);

  const report = {
    schemaVersion: "0.2",
    generatedAt,
    readOnly: true,
    synthetic,
    scope: {
      platforms: platformIds,
      sourceRoots: [...new Set(sourceRoots.map((path) => redactPath(path, home)))]
    },
    roots: sanitizedRoots,
    instances: sanitizedInstances,
    skills,
    relations: relations.sort((a, b) => `${a.skill}:${a.runtime || ""}:${a.type}`.localeCompare(`${b.skill}:${b.runtime || ""}:${b.type}`)),
    evidence,
    findings: findings.sort((a, b) => `${a.code}:${a.skill || ""}:${a.path || ""}`.localeCompare(`${b.code}:${b.skill || ""}:${b.path || ""}`)),
    summary: {
      instances: sanitizedInstances.length,
      skills: skills.length,
      errors: errorCount,
      warnings: warningCount,
      unknownStates
    }
  };
  report.diagnostics = relationDiagnostics(report);
  return report;
}
