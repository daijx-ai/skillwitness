import { projectReport } from "./report-projector.mjs";

export function renderJson(report) {
  return `${JSON.stringify(projectReport(report), null, 2)}\n`;
}

