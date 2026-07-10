# SkillWitness contributor rules

## Product boundary

SkillWitness is a local, read-only Agent Skills validator and evidence reporter. It does not install, copy, sync, enable, invoke, score, or repair skills.

## Evidence invariants

- Keep `present`, `copied`, `eligible_by_path`, `runtime_discovered`, `enabled`, and `invoked` independent.
- A conventional path never proves runtime discovery, enablement, or invocation.
- Equal content hashes prove byte identity, not provenance. Only a declared source plus exact hash may produce `copied=yes`.
- A realpath alias or symlink is never a copy.
- Use `unknown` when the required runtime-owned receipt is absent.

## Privacy invariants

- Never read conversations, config values, credentials, cookies, environment variables, or telemetry.
- Never render skill body text, description text, unknown metadata values, or absolute home paths.
- Follow a skill-directory symlink only when its target stays inside a registered root; record it as an alias, never a copy.
- Fixtures and demo data must remain synthetic.

## Development

Use Node.js 22 or newer. Runtime code must stay dependency-free.

```bash
npm test
npm run check
npm run demo
```

Add a failing test before changing behavior. Every finding needs a stable code and evidence boundary.
