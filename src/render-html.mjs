import { projectReport } from "./report-projector.mjs";
import { relationDiagnostics } from "./relation-diagnostics.mjs";
import { RUNTIMES } from "./runtime-registry.mjs";
import { stateCell } from "./render-terminal.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderHtml(input) {
  const report = projectReport(input);
  const runtimeIds = report.scope?.platforms || RUNTIMES.map((runtime) => runtime.id);
  const runtimes = RUNTIMES.filter((runtime) => runtimeIds.includes(runtime.id));
  const diagnostics = report.diagnostics || relationDiagnostics(report);
  const rows = report.skills.map((skill) => `
          <tr>
            <th scope="row">${escapeHtml(skill.name)}</th>
            ${runtimes.map((runtime) => `<td><code>${stateCell(skill.runtimes[runtime.id])}</code></td>`).join("")}
          </tr>`).join("");
  const findings = report.findings.length
    ? report.findings.map((item) => `<li><code>${escapeHtml(item.code)}</code>${item.skill ? ` · ${escapeHtml(item.skill)}` : ""}</li>`).join("")
    : "<li>No findings in this report.</li>";
  const attention = diagnostics.length
    ? `<section class="attention"><h2>Needs attention</h2>${diagnostics.map((item) => `
      <article class="diagnostic">
        <p><code>${escapeHtml(item.code)}</code> · <strong>${escapeHtml(item.skill)}</strong></p>
        <p>${escapeHtml(item.summary)}</p>
        <p class="next"><strong>Next:</strong> ${escapeHtml(item.nextStep)}</p>
      </article>`).join("")}</section>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>SkillWitness report</title>
  <style>
    :root { color-scheme: dark; --bg:#0b0d10; --panel:#12161b; --line:#2a313a; --text:#f4f1e8; --muted:#a9b2bd; --lime:#c8ff66; --amber:#ffcc66; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--bg); color:var(--text); font:15px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace; }
    main { width:min(1120px,calc(100% - 32px)); margin:0 auto; padding:64px 0 80px; }
    .eyebrow { color:var(--lime); text-transform:uppercase; letter-spacing:.14em; font-size:12px; }
    h1 { margin:.25rem 0 0; font:700 clamp(42px,8vw,88px)/.96 ui-sans-serif,system-ui,sans-serif; letter-spacing:-.06em; }
    .lede { max-width:760px; color:var(--muted); font:20px/1.45 ui-sans-serif,system-ui,sans-serif; }
    .stats { display:grid; grid-template-columns:repeat(4,1fr); gap:1px; background:var(--line); border:1px solid var(--line); margin:36px 0; }
    .stat { background:var(--panel); padding:20px; }
    .stat strong { display:block; color:var(--lime); font-size:28px; }
    section { border-top:1px solid var(--line); padding-top:28px; margin-top:42px; }
    h2 { font:650 24px/1.2 ui-sans-serif,system-ui,sans-serif; }
    .table-wrap { overflow-x:auto; }
    .scroll-hint { color:var(--amber); font-size:12px; text-transform:uppercase; letter-spacing:.08em; }
    table { border-collapse:collapse; width:100%; min-width:780px; }
    th,td { padding:14px 12px; border-bottom:1px solid var(--line); text-align:left; }
    thead th { color:var(--muted); font-size:12px; text-transform:uppercase; }
    tbody code { color:var(--lime); }
    .proof { color:var(--amber); }
    .attention { border-color:var(--amber); }
    .diagnostic { display:grid; grid-template-columns:minmax(180px,.7fr) minmax(280px,1.3fr); gap:12px 28px; padding:18px 0; border-bottom:1px solid var(--line); }
    .diagnostic p { margin:0; }
    .diagnostic code,.next strong { color:var(--amber); }
    .next { grid-column:2; color:var(--muted); }
    ul { padding-left:20px; color:var(--muted); }
    @media (max-width:700px) { main { padding-top:36px; } .stats { grid-template-columns:repeat(2,1fr); } .diagnostic { grid-template-columns:1fr; } .next { grid-column:auto; } }
  </style>
</head>
<body>
  <main>
    <p class="eyebrow">read-only evidence receipt · ${report.synthetic ? "synthetic demo" : "local report"}</p>
    <h1>SkillWitness</h1>
    <p class="lede">A valid SKILL.md is not proof your agent loaded it. This report separates placement, portable validity, path eligibility, runtime discovery, enablement, and invocation.</p>
    <div class="stats">
      <div class="stat"><strong>${report.summary.instances ?? 0}</strong>instances</div>
      <div class="stat"><strong>${report.summary.skills ?? 0}</strong>skills</div>
      <div class="stat"><strong>${report.summary.errors ?? 0}</strong>errors</div>
      <div class="stat"><strong>${report.summary.unknownStates ?? 0}</strong>unknown checks</div>
    </div>
    ${attention}
    <section>
      <h2>Evidence matrix</h2>
      <p class="scroll-hint">Scroll horizontally to inspect every runtime →</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Skill</th>${runtimes.map((runtime) => `<th>${escapeHtml(runtime.label)}</th>`).join("")}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${runtimes.length + 1}">No skills found.</td></tr>`}</tbody>
      </table></div>
      <p class="proof"><code>P V E D A I</code> · letter = yes · - = no/not-applicable · ? = unknown</p>
      <p>Path eligibility never proves runtime discovery, enablement, or invocation.</p>
    </section>
    <section><h2>Findings</h2><ul>${findings}</ul></section>
    <section><h2>What this does not prove</h2><p>This receipt does not prove that a skill is enabled, invoked, correct, secure, or behaviorally effective unless runtime-owned evidence explicitly says so.</p></section>
  </main>
</body>
</html>
`;
}
