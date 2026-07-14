import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { VERSION } from "../src/cli.mjs";
import { RUNTIMES } from "../src/runtime-registry.mjs";

const rootUrl = new URL("../", import.meta.url);
const rootPath = fileURLToPath(rootUrl);

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, rootUrl), "utf8"));
}

function markdownTargets(markdown) {
  return [...markdown.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((match) => match[1]);
}

function relativeTarget(target) {
  if (target.startsWith("#") || /^[a-z][a-z+.-]*:/i.test(target)) return null;
  return decodeURIComponent(target.split("#", 1)[0]);
}

function packageIncludes(path, files) {
  const normalized = path.replace(/^\.\//, "");
  return ["package.json", "README.md", "LICENSE"].includes(normalized)
    || files.some((entry) => normalized === entry || normalized.startsWith(`${entry}/`));
}

test("release candidate version is consistent", () => {
  const packageJson = readJson("package.json");
  const packageLock = readJson("package-lock.json");

  assert.equal(packageJson.version, "0.2.0-rc.1");
  assert.equal(packageLock.version, packageJson.version);
  assert.equal(packageLock.packages[""].version, packageJson.version);
  assert.equal(VERSION, packageJson.version);
});

test("every runtime registry entry has a current first-party source", () => {
  const manifest = readJson("docs/runtime-sources.json");
  const runtimeIds = RUNTIMES.map(({ id }) => id).sort();

  assert.equal(manifest.schemaVersion, "1.0");
  assert.match(manifest.lastReviewed, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(manifest.policy.unknownRule, /unknown/i);
  assert.match(manifest.specification.sourceUrl, /^https:\/\//);
  assert.deepEqual(manifest.runtimes.map(({ runtimeId }) => runtimeId).sort(), runtimeIds);

  for (const source of manifest.runtimes) {
    assert.match(source.sourceUrl, /^https:\/\//, source.runtimeId);
    assert.match(source.lastVerified, /^\d{4}-\d{2}-\d{2}$/, source.runtimeId);
    assert.ok(source.registryClaims.length > 0, source.runtimeId);
  }
});

test("release candidate includes privacy-safe issue intake and a diagnostic sample", () => {
  const bugTemplate = readFileSync(new URL(".github/ISSUE_TEMPLATE/bug_report.yml", rootUrl), "utf8");
  const runtimeTemplate = readFileSync(new URL(".github/ISSUE_TEMPLATE/runtime_rule.yml", rootUrl), "utf8");
  const diagnostic = readJson("docs/examples/diagnostic-sample.json");

  assert.match(bugTemplate, /synthetic/i);
  assert.match(bugTemplate, /absolute home paths/i);
  assert.match(runtimeTemplate, /first-party/i);
  assert.match(runtimeTemplate, /source URL/i);
  assert.equal(diagnostic.schemaVersion, "0.2");
  assert.doesNotMatch(JSON.stringify(diagnostic), /\/Users\/|\\Users\\|api[_-]?key|token|cookie/i);
});

test("README links work in the repository and the npm package", () => {
  const packageJson = readJson("package.json");
  const readme = readFileSync(new URL("README.md", rootUrl), "utf8");
  const targets = markdownTargets(readme);

  for (const target of targets) {
    const relative = relativeTarget(target);
    if (relative === null) continue;
    assert.ok(existsSync(resolve(rootPath, relative)), `missing repository README target: ${target}`);
    assert.ok(packageIncludes(relative, packageJson.files), `missing npm README target: ${target}`);
  }

  for (const target of targets.filter((value) => value.includes("daijx66-crypto/skillwitness"))) {
    assert.match(
      target,
      /^https:\/\/(?:github\.com\/daijx66-crypto\/skillwitness\/(?:actions\/|blob\/main\/)|raw\.githubusercontent\.com\/daijx66-crypto\/skillwitness\/main\/|daijx66-crypto\.github\.io\/skillwitness\/)/,
      `unexpected repository URL form: ${target}`,
    );
  }
});

test("release references distinguish stable users, branch smoke, and future tags", () => {
  const readme = readFileSync(new URL("README.md", rootUrl), "utf8");
  const workflow = readFileSync(new URL(".github/workflows/release-smoke.yml", rootUrl), "utf8");
  const releaseNotes = readFileSync(new URL("docs/release-notes/v0.2.0-rc.1.md", rootUrl), "utf8");

  assert.match(readme, /daijx66-crypto\/skillwitness@v0\.1\.0/);
  assert.doesNotMatch(readme, /daijx66-crypto\/skillwitness@v0\.2\.0-rc\.1/);
  assert.match(workflow, /uses:\s*\.\//);
  assert.doesNotMatch(workflow, /uses:\s*daijx66-crypto\/skillwitness@/);
  assert.match(releaseNotes, /after[^\n]*tag[^\n]*exists/i);
  assert.match(releaseNotes, /daijx66-crypto\/skillwitness@v0\.2\.0-rc\.1/);
  assert.match(releaseNotes, /daijx66-crypto\/skillwitness@v0\.2\.0(?!-)/);
});
