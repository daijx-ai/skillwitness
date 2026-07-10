import {
  lstatSync,
  readFileSync,
  realpathSync,
  statSync
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseSkillDocument } from "./frontmatter.mjs";
import { sha256 } from "./path-utils.mjs";

export const MAX_SKILL_BYTES = 512 * 1024;

function invalid(code) {
  return { status: "invalid", valid: false, findings: [{ code }] };
}

export function validateSkillPathSync(inputPath) {
  let path = inputPath;
  try {
    const inputStat = statSync(path);
    if (inputStat.isDirectory()) path = join(path, "SKILL.md");
  } catch (error) {
    if (error?.code === "ENOENT") return invalid("SKILL_FILE_MISSING");
    return invalid("SKILL_FILE_UNREADABLE");
  }

  try {
    const linkStat = lstatSync(path);
    const fileStat = statSync(path);
    if (!fileStat.isFile()) return invalid("SKILL_FILE_NOT_REGULAR");
    if (fileStat.size > MAX_SKILL_BYTES) return invalid("FILE_TOO_LARGE");

    const bytes = readFileSync(path);
    const parsed = parseSkillDocument(bytes);
    const findings = [...parsed.findings];
    if (parsed.name && parsed.name !== basename(dirname(path))) {
      findings.push({ code: "NAME_DIRECTORY_MISMATCH", field: "name" });
    }
    const unsupported = findings.some((item) => item.code === "REQUIRED_FIELD_UNSUPPORTED");
    const invalidFinding = findings.some((item) => item.code !== "REQUIRED_FIELD_UNSUPPORTED");
    const status = invalidFinding ? "invalid" : unsupported ? "unsupported" : "valid";
    return {
      ...parsed,
      status,
      valid: status === "valid",
      findings,
      contentHash: sha256(bytes),
      byteLength: bytes.length,
      realPath: realpathSync(path),
      symlink: linkStat.isSymbolicLink()
    };
  } catch (error) {
    if (error?.code === "ENOENT") return invalid("SKILL_FILE_MISSING");
    return invalid("SKILL_FILE_UNREADABLE");
  }
}

export async function validateSkillPath(path) {
  return validateSkillPathSync(path);
}
