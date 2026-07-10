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

## Good first contributions

- Add a synthetic regression fixture for a loader edge case.
- Improve a runtime root description with first-party evidence.
- Add a privacy test for a path or metadata leak.
- Improve Windows path coverage without weakening redaction.

