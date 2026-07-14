import { redactPath, stableSort } from "./path-utils.mjs";
import { relationDiagnostics } from "./relation-diagnostics.mjs";

function cleanPath(value, home) {
  if (typeof value !== "string") return value;
  if (!value.startsWith("/")) return value;
  return redactPath(value, home || "/__skillwitness_no_home__");
}

function cleanState(value) {
  if (!value || typeof value !== "object") return value;
  return {
    state: value.state,
    reason: value.reason,
    evidenceIds: Array.isArray(value.evidenceIds) ? [...value.evidenceIds] : []
  };
}

export function projectReport(report) {
  const home = report.scope?.home;
  const skills = (report.skills || []).map((skill) => ({
    id: skill.id,
    name: String(skill.name || "unknown"),
    runtimes: Object.fromEntries(Object.entries(skill.runtimes || {}).map(([runtime, value]) => [
      runtime,
      {
        present: cleanState(value.present),
        portable_valid: cleanState(value.portable_valid),
        copied: cleanState(value.copied),
        eligible_by_path: cleanState(value.eligible_by_path),
        runtime_discovered: cleanState(value.runtime_discovered),
        enabled: cleanState(value.enabled),
        invoked: cleanState(value.invoked),
        instanceIds: Array.isArray(value.instanceIds) ? [...value.instanceIds] : [],
        paths: (value.paths || []).map((path) => cleanPath(path, home))
      }
    ]))
  }));
  const instances = (report.instances || []).map((instance) => ({
    id: instance.id,
    runtime: instance.runtime,
    rootId: instance.rootId,
    rootKind: instance.rootKind,
    rootOrigin: instance.rootOrigin,
    path: cleanPath(instance.path, home),
    name: instance.name,
    nameSource: instance.nameSource,
    contentHash: instance.contentHash,
    symlink: Boolean(instance.symlink),
    validation: instance.validation ? {
      status: instance.validation.status,
      valid: Boolean(instance.validation.valid),
      name: instance.validation.name,
      descriptionLength: instance.validation.descriptionLength,
      bodyLength: instance.validation.bodyLength,
      byteLength: instance.validation.byteLength,
      findings: (instance.validation.findings || []).map((item) => ({ code: item.code, field: item.field }))
    } : undefined
  }));
  const roots = (report.roots || []).map((root) => ({
    id: root.id,
    runtime: root.runtime,
    kind: root.kind,
    origin: root.origin,
    eligibility: root.eligibility,
    precedence: root.precedence,
    maxDiscoveryDepth: root.maxDiscoveryDepth,
    path: cleanPath(root.path, home),
    ...(Object.hasOwn(root, "exists") ? { exists: root.exists, readable: root.readable, complete: root.complete } : {})
  }));
  const relations = (report.relations || []).map((relation) => Object.fromEntries(
    Object.entries(relation)
      .filter(([key]) => !["realPath", "body", "description"].includes(key))
      .map(([key, value]) => [key,
        key === "path" ? cleanPath(value, home)
          : key === "paths" ? value.map((path) => cleanPath(path, home))
            : value])
  ));
  const evidence = (report.evidence || []).map((item) => ({
    id: item.id,
    kind: item.kind,
    runtime: item.runtime,
    claim: item.claim,
    result: item.result,
    ...(item.contentHash ? { contentHash: item.contentHash } : {}),
    ...(item.locator ? { locator: cleanPath(item.locator, home) } : {}),
    ...(item.locators ? { locators: item.locators.map((path) => cleanPath(path, home)) } : {})
  }));
  const findings = (report.findings || []).map((item) => ({
    code: item.code,
    severity: item.severity,
    ...(item.runtime ? { runtime: item.runtime } : {}),
    ...(item.skill ? { skill: item.skill } : {}),
    ...(item.field ? { field: item.field } : {}),
    ...(item.path ? { path: cleanPath(item.path, home) } : {})
  }));
  const projected = {
    schemaVersion: report.schemaVersion || "0.2",
    generatedAt: report.generatedAt,
    readOnly: true,
    synthetic: Boolean(report.synthetic),
    scope: {
      platforms: [...(report.scope?.platforms || [])],
      sourceRoots: (report.scope?.sourceRoots || []).map((path) => cleanPath(path, home))
    },
    roots,
    instances,
    skills,
    relations,
    evidence,
    findings,
    summary: { ...(report.summary || {}) }
  };
  projected.diagnostics = relationDiagnostics(projected);
  return stableSort(projected);
}
