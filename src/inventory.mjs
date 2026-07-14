import {
  lstatSync,
  opendirSync,
  realpathSync,
  statSync
} from "node:fs";
import { basename, join, relative, sep } from "node:path";
import {
  findDisallowedSymlinkSync,
  isPathInside,
  redactPath,
  sha256
} from "./path-utils.mjs";
import { validateSkillPathSync } from "./validate.mjs";

const MAX_DIRECTORIES = 50_000;
const MAX_SKILLS = 10_000;
const MAX_DEPTH = 12;

function scanRoot(root, home, limits, allowedRealRoots, currentRootRealPath) {
  const instances = [];
  const findings = [];
  let exists = false;
  let readable = true;
  let complete = true;
  try {
    if (findDisallowedSymlinkSync(root.path, {
      boundary: root.boundary,
      allowedRealRoots: []
    })) {
      findings.push({
        code: "ROOT_SYMLINK_DISALLOWED",
        severity: "warning",
        runtime: root.runtime,
        path: redactPath(root.path, home)
      });
      return { root: { ...root, exists: true, readable: false, complete: false }, instances, findings };
    }
    const rootLinkStat = lstatSync(root.path);
    if (rootLinkStat.isSymbolicLink()) {
      findings.push({
        code: "ROOT_SYMLINK_DISALLOWED",
        severity: "warning",
        runtime: root.runtime,
        path: redactPath(root.path, home)
      });
      return { root: { ...root, exists: true, readable: false, complete: false }, instances, findings };
    }
    const rootStat = statSync(root.path);
    if (!rootStat.isDirectory()) {
      return { root: { ...root, exists: true, readable: false, complete: false }, instances, findings };
    }
    exists = true;
  } catch (error) {
    if (error?.code === "ENOENT") {
      return { root: { ...root, exists: false, readable: false, complete: true }, instances, findings };
    }
    findings.push({
      code: "ROOT_UNREADABLE",
      severity: "warning",
      runtime: root.runtime,
      path: redactPath(root.path, home)
    });
    return { root: { ...root, exists: true, readable: false, complete: false }, instances, findings };
  }

  const stack = [{ path: root.path, depth: 0, viaDirectorySymlink: false }];
  const visitedDirectories = new Set();
  while (stack.length && limits.directories < MAX_DIRECTORIES && limits.skills < MAX_SKILLS) {
    const current = stack.pop();
    let currentRealPath;
    try {
      currentRealPath = realpathSync(current.path);
      if (visitedDirectories.has(currentRealPath)) continue;
      visitedDirectories.add(currentRealPath);
    } catch {
      complete = false;
      continue;
    }
    limits.directories += 1;
    let directory;
    try {
      directory = opendirSync(current.path);
    } catch {
      complete = false;
      if (current.depth === 0) readable = false;
      findings.push({
        code: "DIRECTORY_UNREADABLE",
        severity: "warning",
        runtime: root.runtime,
        path: redactPath(current.path, home)
      });
      continue;
    }
    for (let entry = directory.readSync(); entry; entry = directory.readSync()) {
      const path = join(current.path, entry.name);
      if (entry.name === "SKILL.md" && (entry.isFile() || entry.isSymbolicLink())) {
        let realPath = path;
        let symlink = entry.isSymbolicLink();
        let fileIdentityFingerprint = null;
        let escapedSymlink = false;
        try {
          realPath = realpathSync(path);
          symlink ||= lstatSync(path).isSymbolicLink();
          symlink ||= current.viaDirectorySymlink;
          escapedSymlink = symlink && !allowedRealRoots.some((allowedRoot) => isPathInside(realPath, allowedRoot));
          if (!escapedSymlink) {
            const targetStat = statSync(realPath);
            fileIdentityFingerprint = sha256(`${targetStat.dev}:${targetStat.ino}`);
          }
        } catch {
          // The validator records unreadable targets.
        }
        const validation = escapedSymlink
          ? {
            status: "invalid",
            valid: false,
            findings: [{ code: "SYMLINK_ESCAPE" }],
            contentHash: null,
            symlink: true
          }
          : validateSkillPathSync(path, { allowedRealRoots });
        const name = validation.name || basename(current.path);
        let rootEligibility = root.eligibility;
        if (Number.isFinite(root.maxDiscoveryDepth) && current.depth > root.maxDiscoveryDepth) {
          rootEligibility = "no";
        }
        if (root.runtime === "openclaw" &&
            ["workspace", "workspace-agents"].includes(root.origin) &&
            symlink && !isPathInside(realPath, currentRootRealPath)) {
          rootEligibility = "no";
        }
        const logicalPath = relative(root.path, path).split(sep).join("/");
        instances.push({
          id: sha256(`${root.runtime}\0${root.id}\0${logicalPath}`),
          runtime: root.runtime,
          rootId: root.id,
          rootKind: root.kind,
          rootOrigin: root.origin,
          rootEligibility,
          rootPrecedence: root.precedence,
          absolutePath: path,
          realPath,
          realPathFingerprint: sha256(realPath),
          fileIdentityFingerprint,
          path: redactPath(path, home),
          name,
          nameSource: validation.name ? "frontmatter" : "directory",
          contentHash: validation.contentHash || null,
          symlink,
          validation: {
            status: validation.status,
            valid: validation.valid,
            name: validation.name,
            descriptionLength: validation.descriptionLength,
            bodyLength: validation.bodyLength,
            byteLength: validation.byteLength,
            findings: validation.findings
          }
        });
        limits.skills += 1;
      } else if (entry.isDirectory() && current.depth < MAX_DEPTH) {
        stack.push({ path, depth: current.depth + 1, viaDirectorySymlink: current.viaDirectorySymlink });
      } else if (entry.isSymbolicLink() && current.depth < MAX_DEPTH) {
        try {
          const target = realpathSync(path);
          if (statSync(path).isDirectory()) {
            if (allowedRealRoots.some((allowedRoot) => isPathInside(target, allowedRoot))) {
              stack.push({ path, depth: current.depth + 1, viaDirectorySymlink: true });
            } else {
              complete = false;
              findings.push({
                code: "SYMLINK_DIRECTORY_ESCAPE",
                severity: "warning",
                runtime: root.runtime,
                path: redactPath(path, home)
              });
            }
          }
        } catch {
          complete = false;
        }
      } else if (entry.isDirectory() || entry.isSymbolicLink()) {
        complete = false;
        findings.push({
          code: "SCAN_DEPTH_REACHED",
          severity: "warning",
          runtime: root.runtime,
          path: redactPath(path, home)
        });
      }
    }
    directory.closeSync();
  }
  if (limits.directories >= MAX_DIRECTORIES || limits.skills >= MAX_SKILLS) {
    complete = false;
    findings.push({
      code: "SCAN_LIMIT_REACHED",
      severity: "warning",
      runtime: root.runtime,
      path: redactPath(root.path, home)
    });
  }
  return { root: { ...root, exists, readable, complete }, instances, findings };
}

export function scanInventory({ roots, home }) {
  const limits = { directories: 0, skills: 0 };
  const result = { roots: [], instances: [], findings: [] };
  const rootRealPaths = new Map();
  const allowedRealRoots = roots.flatMap((root) => {
    try {
      if (findDisallowedSymlinkSync(root.path, {
        boundary: root.boundary,
        allowedRealRoots: []
      })) return [];
      if (lstatSync(root.path).isSymbolicLink()) return [];
      if (!statSync(root.path).isDirectory()) return [];
      const realPath = realpathSync(root.path);
      rootRealPaths.set(root.id, realPath);
      return [realPath];
    } catch {
      return [];
    }
  });
  const priority = new Map([
    ["canonical", 0],
    ["extra", 1],
    ["internal", 2],
    ["source", 3],
    ["legacy", 4],
    ["cache", 5]
  ]);
  const orderedRoots = roots.map((root, index) => ({ root, index }))
    .sort((a, b) => (priority.get(a.root.kind) ?? 9) - (priority.get(b.root.kind) ?? 9) || a.index - b.index)
    .map((item) => item.root);
  for (const root of orderedRoots) {
    const scanned = scanRoot(root, home, limits, allowedRealRoots, rootRealPaths.get(root.id) || root.path);
    result.roots.push(scanned.root);
    result.instances.push(...scanned.instances);
    result.findings.push(...scanned.findings);
  }
  return result;
}
