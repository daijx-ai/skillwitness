# SkillWitness v0.1 design

## Product promise

`SkillWitness` validates Agent Skills, maps their placement across five coding-agent runtimes, and states exactly what the available evidence does and does not prove.

The first screen must answer three questions:

1. Is this `SKILL.md` portable and structurally valid?
2. Which runtime roots contain it, and are those roots canonical, contextual, legacy, or cache-only?
3. Which later states remain unproven?

The core invariant is:

```text
present != copied != eligible_by_path != runtime_discovered != enabled != invoked
```

No later state may be inferred from an earlier state. `unknown` is a first-class result.

## Scope

v0.1 includes:

- Portable Agent Skills frontmatter validation.
- Runtime-aware root discovery for Claude Code, Codex, Cursor, OpenClaw, and Hermes.
- Content identity, alias detection, same-name drift, and only evidence-backed copy relations.
- A terminal matrix, JSON output, per-skill explanation, and self-contained HTML report.
- A composite GitHub Action for portable validation.
- Synthetic demo data that never scans the real home directory.

v0.1 does not install, copy, sync, enable, execute, score, or repair skills. It does not inspect conversations, config values, credentials, cookies, environment variables, or telemetry. Runtime discovery, enablement, and invocation remain `unknown` unless a future runtime-owned receipt is supplied.

## Commands

```text
skillwitness validate [PATH...] [--json] [--strict]
skillwitness inventory [--json] [--demo]
skillwitness explain <NAME> [--json] [--demo]
skillwitness report --html <PATH> [--demo]
```

Inventory options:

```text
--platform <id|all>
--home <path>
--cwd <path>
--workspace <path>
--source-root <path>          repeatable
--extra-root <runtime:path>   repeatable
--now <ISO timestamp>
```

Exit codes are `0` for success, `1` for strict validation findings or a requested skill not found, `2` for usage errors, and `3` for unexpected failures.

## Evidence model

Every state uses `yes`, `no`, `unknown`, or `not_applicable`, plus a reason and evidence IDs.

| State | A `yes` requires | Static path scan default |
|---|---|---|
| `present` | Readable regular `SKILL.md` | provable |
| `portable_valid` | Portable metadata and document rules pass | provable |
| `copied` | Declared source root plus exact content hash match | usually unknown |
| `eligible_by_path` | Valid placement under a documented runtime root | provable |
| `runtime_discovered` | Runtime-owned catalog or receipt | unknown |
| `enabled` | Runtime-owned config or probe evidence | unknown |
| `invoked` | Exact runtime invocation receipt | unknown |

`same_content` is not called `copied`; identical bytes do not establish provenance. A symlink or shared realpath is an `alias`, not a copy.

## Runtime roots

The registry records a root's origin and eligibility separately.

- Claude Code: user and project `.claude/skills` are canonical; plugin caches are present-only evidence.
- Codex: user/project `.agents/skills` and `/etc/codex/skills` are canonical; `~/.codex/skills` is reported as locally observed legacy; plugin caches are present-only evidence. Same-name skills coexist.
- Cursor: `.agents/skills`, `.cursor/skills`, and compatibility roots are canonical; `~/.cursor/skills-cursor` is an observed internal root. Undocumented precedence yields a collision, never a fabricated winner.
- OpenClaw: workspace roots, `.agents/skills`, `~/.agents/skills`, and `~/.openclaw/skills` follow documented precedence. A workspace must be explicit or the conventional default is labeled contextual.
- Hermes: `~/.hermes/skills` is the active root; explicit external roots are contextual; the bundled repository tree is source-only and never treated as active.

Only runtimes with documented, applicable precedence may emit `winner` or `shadowed`. All other duplicate names emit `coexists` or `collision_unknown`.

## Portable validation

The portable profile checks:

- `SKILL.md` is a readable regular file no larger than 512 KiB.
- Frontmatter starts at byte zero, closes, and has no duplicate top-level keys.
- `name` and `description` exist.
- `name` is 1-64 characters, lowercase alphanumeric plus single hyphens, and matches the parent directory.
- `description` is 1-1024 characters.
- The Markdown body is non-empty.
- Unsupported YAML constructs in required fields produce `unsupported`, not a false parser claim.

Claude Code may tolerate omitted metadata, but that does not make the file portable. Hermes-native underscores may be accepted by Hermes while failing the portable profile; both facts remain visible.

## Privacy and safety

- Scan only registered roots and explicit paths.
- Follow a skill-directory symlink only when its real target stays inside a registered root; skip escape targets and record safe aliases by file identity.
- Bound traversal to 50,000 directories, 10,000 skills, depth 12, and 512 KiB per file.
- Read file content only for parsing and hashing; never render body text, description text, unknown values, or config values.
- Render home-relative paths as `~`; never emit absolute home paths by default.
- Escape all HTML and ship reports without remote scripts, fonts, analytics, or network requests.
- `--demo` is built entirely from in-memory synthetic records.

## Report shape

The versioned JSON report contains:

```text
schemaVersion, generatedAt, readOnly, synthetic, scope,
roots, instances, skills, relations, evidence, findings, summary
```

Each skill groups physical instances by logical name and exposes a per-runtime state vector. The terminal cell order is `P V E D A I`:

```text
P present  V portable valid  E eligible by path
D runtime discovered  A enabled  I invoked
```

`letter` means yes, `-` means no, and `?` means unknown.

## Success criteria

- The same synthetic tree produces stable output on macOS and Ubuntu with Node 22.
- A symlink alias is never called a copy.
- A cache entry is never called runtime-discovered.
- A canonical valid path can be eligible while discovered/enabled/invoked all remain unknown.
- Declared source plus exact digest is copied=yes; same name with a different digest is drifted.
- No body canary or absolute home path appears in text, JSON, or HTML.
- The GitHub Action fails an invalid portable skill and passes the bundled example.
