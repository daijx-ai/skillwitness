import { createHash } from "node:crypto";
import { relative, resolve, sep } from "node:path";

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

export function stableSort(value) {
  if (Array.isArray(value)) return value.map(stableSort);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, stableSort(value[key])])
  );
}

