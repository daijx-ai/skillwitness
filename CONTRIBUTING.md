# Contributing

Thank you for helping make Agent Skills easier to verify.

## Before opening a change

1. Keep the change read-only and dependency-free at runtime.
2. Add a failing `node:test` case using synthetic paths and content.
3. Preserve the evidence semantics in [AGENTS.md](AGENTS.md).
4. Run:

```bash
npm install
npm run check
npm run demo
git diff --exit-code -- docs/demo.html
```

Runtime root changes need a link to current first-party documentation. If precedence is undocumented, report a collision as unknown instead of choosing a winner.

Before changing the runtime registry, update [`docs/runtime-sources.json`](docs/runtime-sources.json) and explicitly run `npm run check:sources`. That command makes network requests to the listed public documentation; it is a maintainer check, is not part of `npm run check`, and is not included in the npm package.

## Privacy-safe issue reports

Start with `skillwitness --demo` or a minimal synthetic Skill. Share the smallest JSON or terminal excerpt that reproduces the problem. Do not attach a real inventory by default, and never paste credentials, conversations, private config, private skill bodies, or absolute home paths. The public [diagnostic sample](docs/examples/diagnostic-sample.json) shows the intended shape.

## Good first contributions

- Add a synthetic regression fixture for a loader edge case.
- Improve a runtime root description with first-party evidence.
- Add a privacy test for a path or metadata leak.
- Improve Windows path coverage without weakening redaction.
