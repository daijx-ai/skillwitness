import { readFile } from "node:fs/promises";

const manifestUrl = new URL("../docs/runtime-sources.json", import.meta.url);
const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
const sources = [manifest.specification, ...manifest.runtimes];

console.log("SkillWitness runtime source availability check (opt-in network request)");
console.log("HTTP success does not verify that registry semantics are still current; review the source before changing a rule.");

const results = await Promise.all(sources.map(async (source) => {
  const id = source.runtimeId || source.id;
  try {
    const response = await fetch(source.sourceUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
      headers: { "user-agent": "skillwitness-source-check/0.2.0-rc.1" }
    });
    await response.body?.cancel();
    return { id, ok: response.ok, status: response.status, finalUrl: response.url };
  } catch (error) {
    return { id, ok: false, status: "ERROR", finalUrl: error.message };
  }
}));

for (const result of results) {
  console.log(`${result.ok ? "PASS" : "FAIL"} ${result.id} ${result.status} ${result.finalUrl}`);
}

if (results.some(({ ok }) => !ok)) process.exitCode = 1;
