import { RUNTIMES } from "./runtime-registry.mjs";
import { relationDiagnostics } from "./relation-diagnostics.mjs";

function mark(value, letter) {
  if (value?.state === "yes") return letter;
  if (value?.state === "no" || value?.state === "not_applicable") return "-";
  return "?";
}

export function stateCell(runtime) {
  if (!runtime) return "------";
  return [
    mark(runtime.present, "P"),
    mark(runtime.portable_valid, "V"),
    mark(runtime.eligible_by_path, "E"),
    mark(runtime.runtime_discovered, "D"),
    mark(runtime.enabled, "A"),
    mark(runtime.invoked, "I")
  ].join("");
}

function safeText(value, max = 38) {
  const text = String(value || "unknown").replace(/[\u0000-\u001f\u007f]/g, " ");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function renderTerminal(report) {
  const skills = report.skills || [];
  const runtimeIds = report.scope?.platforms || RUNTIMES.map((runtime) => runtime.id);
  const runtimes = RUNTIMES.filter((runtime) => runtimeIds.includes(runtime.id));
  const skillCount = report.summary?.skills ?? skills.length;
  const instanceCount = report.summary?.instances ?? 0;
  const runtimeCount = runtimes.length;
  const diagnostics = report.diagnostics || relationDiagnostics(report);
  const lines = [
    "SkillWitness 0.2.0-rc.1",
    `READ-ONLY · ${runtimeCount} ${runtimeCount === 1 ? "runtime" : "runtimes"} · ${skillCount} ${skillCount === 1 ? "skill" : "skills"} · ${instanceCount} ${instanceCount === 1 ? "instance" : "instances"}`,
    ""
  ];
  if (diagnostics.length) {
    lines.push("ATTENTION");
    for (const diagnostic of diagnostics) lines.push(
      `[${diagnostic.code}] ${safeText(diagnostic.skill, 80)}`,
      `  ${diagnostic.summary}`,
      `  Next: ${diagnostic.nextStep}`
    );
    lines.push("");
  }
  lines.push(`${"Skill".padEnd(28)} ${runtimes.map((runtime) => runtime.label.padEnd(12)).join(" ")}`);
  if (!skills.length) lines.push("(no skills found)");
  for (const skill of skills) {
    lines.push(
      `${safeText(skill.name, 27).padEnd(28)} ${runtimes.map((runtime) => stateCell(skill.runtimes?.[runtime.id]).padEnd(12)).join(" ")}`
    );
  }
  lines.push(
    "",
    "P present · V portable-valid · E eligible-by-path · D runtime-discovered · A enabled · I invoked",
    "letter = yes · - = no/not-applicable · ? = unknown",
    "Path eligibility never proves runtime discovery, enablement, or invocation."
  );
  return `${lines.join("\n")}\n`;
}

export function renderExplanation(report, name) {
  const skill = (report.skills || []).find((item) => item.name === name);
  if (!skill) return null;
  const diagnostics = (report.diagnostics || relationDiagnostics(report)).filter((item) => item.skill === name);
  const lines = [`SkillWitness explain: ${safeText(skill.name, 80)}`, ""];
  for (const diagnostic of diagnostics) lines.push(
    `[${diagnostic.code}] ${diagnostic.summary}`,
    `Next: ${diagnostic.nextStep}`,
    ""
  );
  for (const runtime of RUNTIMES) {
    const value = skill.runtimes?.[runtime.id];
    if (!value || value.present?.state === "no") continue;
    lines.push(runtime.label);
    for (const key of [
      "present",
      "portable_valid",
      "eligible_by_path",
      "runtime_discovered",
      "enabled",
      "invoked"
    ]) {
      lines.push(`  ${key.padEnd(20)} ${(value[key]?.state || "unknown").toUpperCase().padEnd(14)} ${value[key]?.reason || "no-evidence"}`);
    }
    lines.push(`  copied${"".padEnd(14)} ${(value.copied?.state || "unknown").toUpperCase().padEnd(14)} ${value.copied?.reason || "no-evidence"}`, "");
  }
  lines.push("A missing runtime receipt remains UNKNOWN; it is never inferred from placement.");
  return `${lines.join("\n")}\n`;
}
