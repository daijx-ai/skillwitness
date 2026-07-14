import { createHash } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, parse, relative, resolve, sep } from "node:path";

export function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

export function redactPath(path, home) {
  const absolute = resolve(path);
  const homePath = resolve(home);
  const child = relative(homePath, absolute);
  if (child === "") return "~";
  if (child !== ".." && !child.startsWith(`..${sep}`)) {
    return `~/${child.split(sep).join("/")}`;
  }
  return absolute.split(sep).join("/");
}

export function isPathInside(target, root) {
  const child = relative(resolve(root), resolve(target));
  return child === "" || (child !== ".." && !child.startsWith(`..${sep}`));
}

export function trustedPathBoundary(path, {
  cwd = process.cwd(),
  home = homedir(),
  temporary = tmpdir()
} = {}) {
  const target = resolve(path);
  const candidates = [...new Set([cwd, home, temporary].filter(Boolean).map((item) => resolve(item)))]
    .filter((item) => isPathInside(target, item))
    .sort((left, right) => right.length - left.length);
  return candidates[0] || parse(target).root;
}

export function findDisallowedSymlinkSync(path, {
  boundary = trustedPathBoundary(path),
  allowedRealRoots = []
} = {}) {
  const target = resolve(path);
  const trustedBoundary = resolve(boundary);
  if (!isPathInside(target, trustedBoundary)) {
    return { path: target, reason: "OUTSIDE_TRUSTED_BOUNDARY" };
  }

  const child = relative(trustedBoundary, target);
  if (!child) return null;
  let current = trustedBoundary;
  for (const component of child.split(sep)) {
    current = join(current, component);
    let linkStat;
    try {
      linkStat = lstatSync(current);
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
    if (!linkStat.isSymbolicLink()) continue;

    let realPath;
    try {
      realPath = realpathSync(current);
    } catch {
      return { path: current, reason: "BROKEN_SYMLINK" };
    }
    if (!allowedRealRoots.some((root) => isPathInside(realPath, root))) {
      return { path: current, realPath, reason: "SYMLINK_ESCAPE" };
    }
  }
  return null;
}

export function stableSort(value) {
  if (Array.isArray(value)) return value.map(stableSort);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, stableSort(value[key])])
  );
}
