import { RUNTIMES } from "./runtime-registry.mjs";

const runtimeLabels = new Map(RUNTIMES.map((runtime) => [runtime.id, runtime.label]));

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function joinLabels(values) {
  if (values.length <= 1) return values[0] || "A runtime path";
  return `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`;
}

export function relationDiagnostics(report, skillName = null) {
  const instances = new Map((report.instances || []).map((instance) => [instance.id, instance]));
  const relations = report.relations || [];
  const skillNames = unique(relations.map((relation) => relation.skill))
    .filter((name) => !skillName || name === skillName)
    .sort();
  const diagnostics = [];

  for (const skill of skillNames) {
    const skillRelations = relations.filter((relation) => relation.skill === skill);
    const drift = skillRelations.filter((relation) => relation.type === "drift");
    if (drift.length) {
      const driftedLabels = unique(drift.map((relation) => runtimeLabels.get(instances.get(relation.instanceId)?.runtime)));
      const matchingLabels = unique(skillRelations
        .filter((relation) => relation.type === "copy")
        .map((relation) => runtimeLabels.get(instances.get(relation.instanceId)?.runtime)));
      const paths = unique(drift.map((relation) => relation.path || instances.get(relation.instanceId)?.path));
      const comparison = matchingLabels.length
        ? `${joinLabels(driftedLabels)} differs from the declared source; ${joinLabels(matchingLabels)} matches it.`
        : `${joinLabels(driftedLabels)} differs from the declared source.`;
      diagnostics.push({
        code: "drift",
        severity: "warning",
        skill,
        summary: comparison,
        nextStep: paths.length
          ? `Compare ${paths[0]} with the declared source before changing either file.`
          : "Compare the drifted runtime path with the declared source before changing either file."
      });
    }

    for (const relation of skillRelations.filter((item) => item.type === "collision_unknown")) {
      const label = runtimeLabels.get(relation.runtime) || relation.runtime || "This runtime";
      diagnostics.push({
        code: "collision_unknown",
        severity: "warning",
        skill,
        summary: `${label} has multiple eligible candidates, but the winning path is unproven.`,
        nextStep: `Verify ${label} precedence or a runtime-owned catalog before removing a candidate.`
      });
    }
  }
  return diagnostics;
}
