import {
  lstatSync,
  readFileSync,
  realpathSync,
  statSync
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseSkillDocument } from "./frontmatter.mjs";
import {
  findDisallowedSymlinkSync,
  isPathInside,
  sha256,
  trustedPathBoundary
} from "./path-utils.mjs";

export const MAX_SKILL_BYTES = 512 * 1024;

function invalid(code) {
  return { status: "invalid", valid: false, findings: [{ code }] };
}

function symlinkEscape() {
  return {
    ...invalid("SYMLINK_ESCAPE"),
    contentHash: null,
    symlink: true
  };
}

export function validateSkillPathSync(inputPath, { allowedRealRoots = [] } = {}) {
  const absoluteInput = resolve(inputPath);
  const parentPath = dirname(absoluteInput);
  const trustedBoundary = trustedPathBoundary(absoluteInput);
  let path = absoluteInput;
  let inputBoundary;
  try {
    if (findDisallowedSymlinkSync(parentPath, {
      boundary: trustedBoundary,
      allowedRealRoots
    })) return symlinkEscape();

    const inputLinkStat = lstatSync(absoluteInput);
    const parentRealPath = realpathSync(parentPath);
    if (inputLinkStat.isSymbolicLink()) {
      const inputRealPath = realpathSync(absoluteInput);
      if (![parentRealPath, ...allowedRealRoots].some((root) => isPathInside(inputRealPath, root))) {
        return symlinkEscape();
      }
      const targetStat = statSync(inputRealPath);
      if (targetStat.isDirectory()) return symlinkEscape();
    }

    const inputStat = statSync(absoluteInput);
    if (inputStat.isDirectory()) {
      inputBoundary = realpathSync(absoluteInput);
      path = join(absoluteInput, "SKILL.md");
    } else {
      inputBoundary = parentRealPath;
    }
  } catch (error) {
    if (error?.code === "ENOENT") return invalid("SKILL_FILE_MISSING");
    return invalid("SKILL_FILE_UNREADABLE");
  }

  try {
    if (findDisallowedSymlinkSync(path, {
      boundary: inputStatBoundary(absoluteInput, path),
      allowedRealRoots: [inputBoundary, ...allowedRealRoots]
    })) return symlinkEscape();
    const linkStat = lstatSync(path);
    const realPath = realpathSync(path);
    const fileStat = statSync(realPath);
    if (!fileStat.isFile()) return invalid("SKILL_FILE_NOT_REGULAR");
    if (fileStat.size > MAX_SKILL_BYTES) return invalid("FILE_TOO_LARGE");

    const bytes = readFileSync(realPath);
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
      realPath,
      symlink: linkStat.isSymbolicLink()
    };
  } catch (error) {
    if (error?.code === "ENOENT") return invalid("SKILL_FILE_MISSING");
    return invalid("SKILL_FILE_UNREADABLE");
  }
}

function inputStatBoundary(inputPath, skillPath) {
  return inputPath === skillPath ? dirname(inputPath) : inputPath;
}

export async function validateSkillPath(path) {
  return validateSkillPathSync(path);
}
