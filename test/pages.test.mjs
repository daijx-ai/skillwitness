import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");

test("the README opens the evidence guide before the first command", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const home = JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).homepage;
  assert.ok(readme.split("```")[0].includes(`(${home}#check)`));
  assert.match(page, /id="check"/);
  for (const asset of ["SkillWitness-demo.zip", "skillwitness.gif"]) {
    assert.ok(page.includes(`href="${asset}" download`));
    assert.ok(readFileSync(new URL(`../docs/${asset}`, import.meta.url)).length > 0);
  }
  assert.ok(readme.includes(`(${home}SkillWitness-demo.zip)`));
  assert.doesNotMatch(readme + page + home, /daijx66-crypto\.github\.io/);
});

test("only a runtime invocation for the same skill and run meets the threshold", () => {
  const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, "provide an offline evidence check in docs/index.html");
  const elements = Object.fromEntries([...page.matchAll(/ id="([^"]+)"/g)].map(([, id]) => [id, {}]));
  elements.source.value = "file";
  const document = { getElementById: id => elements[id] };
  runInNewContext(script, { document, location: { protocol: "file:" } });
  assert.equal(elements.downloads.hidden, true);
  runInNewContext(script, { document, location: { protocol: "https:" } });
  assert.equal(elements.downloads.hidden, false);
  const { source, skill, run, verdict, matches } = elements;
  const choices = [...page.matchAll(/<option value="([^"]+)"/g)].map(([, value]) => value);
  assert.deepEqual(choices, ["file", "catalog", "enabled", "reply", "event"]);
  for (const value of choices) {
    source.value = value;
    source.onchange();
    assert.equal(matches.hidden, value !== "event");
    for (skill.checked of [false, true]) {
      for (run.checked of [false, true]) {
        run.onchange();
        const exact = value === "event" && skill.checked && run.checked;
        assert.equal(verdict.textContent, exact ? "Meets the invocation criteria" : "Invocation unknown");
      }
    }
  }
  source.value = "file";
  source.onchange();
  assert.equal(verdict.textContent, "Invocation unknown");
  assert.equal(skill.checked || run.checked, false);

  elements.try.onclick();
  assert.equal(verdict.textContent, "Invocation unknown");
  assert.match(elements.call.textContent, /portable-demo.*41/);
  run.checked = true;
  run.onchange();
  assert.match(elements.call.textContent, /portable-demo.*42/);
  assert.equal(verdict.textContent, "Meets the invocation criteria");
  skill.checked = false;
  skill.onchange();
  assert.equal(verdict.textContent, "Invocation unknown");
  assert.doesNotMatch(elements.call.textContent, /portable-demo/);
});
