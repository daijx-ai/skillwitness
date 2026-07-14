# SkillWitness

[![CI](https://github.com/daijx66-crypto/skillwitness/actions/workflows/ci.yml/badge.svg)](https://github.com/daijx66-crypto/skillwitness/actions/workflows/ci.yml)
[![Pages](https://github.com/daijx66-crypto/skillwitness/actions/workflows/pages.yml/badge.svg)](https://daijx66-crypto.github.io/skillwitness/)
[![License: MIT](https://img.shields.io/badge/License-MIT-c8ff66.svg)](LICENSE)

**A valid `SKILL.md` is not proof your agent loaded it.**

SkillWitness validates Agent Skills, maps their placement across Claude Code, Codex, Cursor, OpenClaw, and Hermes, and labels every unproven runtime state as `unknown`.

```text
$ npx --yes github:daijx66-crypto/skillwitness --demo

SkillWitness 0.2.0-rc.1
READ-ONLY · 5 runtimes · 1 skill · 3 instances

ATTENTION
[drift] portable-demo
  Claude Code differs from the declared source; Codex matches it.
  Next: Compare ~/.claude/skills/portable-demo/SKILL.md with the declared source before changing either file.

Skill                        Claude Code  Codex        Cursor       OpenClaw     Hermes
portable-demo                PVE???       PVE???       ---???       ---???       ---???

P present · V portable-valid · E eligible-by-path · D runtime-discovered · A enabled · I invoked
letter = yes · - = no/not-applicable · ? = unknown
```

[Open the synthetic report](https://daijx66-crypto.github.io/skillwitness/demo.html) · [See the evidence model](#what-the-matrix-proves)

![A synthetic SkillWitness drift diagnosis](https://raw.githubusercontent.com/daijx66-crypto/skillwitness/main/docs/assets/skillwitness-drift-demo.gif)

## Why this exists

Agent Skills now appear in personal roots, project roots, compatibility roots, plugin caches, bundled trees, and runtime workspaces. The same skill name may be a symlink, an identical independent file, a drifted copy, a shadowed candidate, or only a cache artifact.

Most tools stop at “found.” SkillWitness keeps the claims separate:

```text
present != copied != eligible_by_path != runtime_discovered != enabled != invoked
```

That distinction matters when a skill exists on disk but does not appear in a runtime, when two agents see different bytes, or when a cache looks installed but has no activation evidence.

## Quick start

Node.js 22 or newer is required. No account, API key, configuration, or upload is needed. SkillWitness has zero runtime dependencies and makes no network requests after acquisition; the `npx github:` command downloads the public source from GitHub.

```bash
# 1. See a real conflict without scanning your home directory
npx --yes github:daijx66-crypto/skillwitness --demo

# 2. Explain what differs and what to do next
npx --yes github:daijx66-crypto/skillwitness explain portable-demo --demo

# 3. Validate one Skill directory
npx --yes github:daijx66-crypto/skillwitness validate ./my-skill --strict
```

The first two commands use only in-memory synthetic evidence. The third reads only the named Skill boundary and returns a concrete next step. The directory name must match the frontmatter `name` (`my-skill` in this example). No npm package is published; `npx github:` uses npm's temporary execution cache.

When ready, run `inventory` to inspect documented roots or `report --html ./skillwitness-report.html` to write a self-contained local report. `skillwitness --help` contains the same first-minute path, so the full README is not required.

## What the matrix proves

Each runtime cell always has six positions:

| Mark | State | A `yes` means |
|---|---|---|
| `P` | `present` | A readable regular `SKILL.md` exists. |
| `V` | `portable_valid` | The portable metadata and document profile passed. |
| `E` | `eligible_by_path` | The instance is under a documented runtime discovery root. |
| `D` | `runtime_discovered` | A runtime-owned catalog or receipt observed it. |
| `A` | `enabled` | Runtime-owned evidence says it is enabled. |
| `I` | `invoked` | An exact runtime invocation receipt exists. |

`letter` means yes, `-` means no or not applicable, and `?` means unknown.

v0.2 RC performs a static, read-only scan. It can prove `P`, `V`, and sometimes `E`. It deliberately leaves `D`, `A`, and `I` unknown because a path alone cannot prove them.

## Portable validation

```bash
skillwitness validate path/to/skill --strict
```

The portable profile checks:

- byte-zero frontmatter and a closing delimiter;
- unique top-level keys;
- required `name` and `description`;
- the portable lowercase, single-hyphen name format and 64-character limit;
- exact parent-folder/name agreement;
- the 1024-character description limit;
- a non-empty Markdown body;
- a 512 KiB file limit and UTF-8 BOM detection.

The parser intentionally supports a small, auditable YAML scalar subset. Advanced YAML in a required field is reported as `unsupported`, not falsely accepted or rejected by a guessed parser.

## Cross-runtime inventory

```bash
skillwitness inventory [--platform all] [--json]
```

The default registry follows current first-party documentation and labels noncanonical roots:

| Runtime | Canonical evidence in v0.2 RC | Important boundary |
|---|---|---|
| Claude Code | user and project `.claude/skills` | plugin cache is present-only evidence |
| Codex | user/project `.agents/skills`, admin skills | `~/.codex/skills` is labeled legacy-observed; duplicate names coexist |
| Cursor | `.agents`, `.cursor`, `.claude`, and `.codex` compatibility roots | undocumented precedence becomes `collision_unknown` |
| OpenClaw | workspace, workspace `.agents`, managed, and user roots | only documented precedence can produce winner/shadowed |
| Hermes | `~/.hermes/skills` | bundled repo tree is source-only, not an active root |

Project roots are evaluated in the selected `--cwd`. OpenClaw accepts `--workspace`. Managed, enterprise, external, or custom roots can be supplied explicitly:

```bash
skillwitness inventory \
  --workspace ~/.openclaw/workspace \
  --extra-root hermes:~/team-skills
```

## Copy evidence and drift

Equal hashes are reported as `same_content`, not copied. A symlink or shared realpath is an `alias`, not copied.

Declare a source root when provenance is part of the question:

```bash
skillwitness inventory --source-root ./skills --json
```

Only a different physical target with the same logical name and exact content hash can become `copied=yes`. A different hash produces a drift finding.

## GitHub Action

Validate one portable skill in CI:

```yaml
name: Validate skills
on: [push, pull_request]

jobs:
  skillwitness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
      - uses: daijx66-crypto/skillwitness@v0.1.0
        with:
          path: path/to/skill
```

The action passes its input through an environment variable and never evaluates it as shell code.

## Privacy and safety

SkillWitness is read-only by construction:

- scans only registered roots and explicit paths;
- never reads conversations, config values, credentials, cookies, environment variables, or telemetry;
- never executes a skill, agent runtime, setup command, or hook;
- never renders skill bodies, description text, or unknown metadata values;
- requires every traversed path component to remain inside its registered root, while preserving in-bound aliases;
- rewrites paths under the selected home as `~`;
- ships self-contained reports with no remote scripts, fonts, analytics, or requests.

See [the full privacy model](https://github.com/daijx66-crypto/skillwitness/blob/main/docs/privacy.md) and [security policy](https://github.com/daijx66-crypto/skillwitness/blob/main/SECURITY.md).

## What this does not prove

SkillWitness does not prove that a skill is enabled, invoked, correct, secure, behaviorally effective, or authored by a particular publisher. A digest identifies bytes observed in this run; it is not a signature.

It is also not an installer, sync manager, marketplace, LLM judge, behavior benchmark, or telemetry dashboard. See [alternatives and complementary tools](https://github.com/daijx66-crypto/skillwitness/blob/main/docs/alternatives.md).

## Runtime sources

The registry and evidence vocabulary are based on first-party documentation:

- [Agent Skills specification](https://agentskills.io/specification)
- [Claude Code skills](https://code.claude.com/docs/en/skills)
- [Codex skills](https://developers.openai.com/codex/skills/)
- [Cursor skills](https://cursor.com/docs/skills)
- [OpenClaw skills](https://docs.openclaw.ai/tools/skills)
- [Hermes skills](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/skills.md)

The machine-readable [`docs/runtime-sources.json`](https://github.com/daijx66-crypto/skillwitness/blob/main/docs/runtime-sources.json) records the registry source and review date for every runtime. Maintainers can explicitly run `npm run check:sources` to check those public URLs; this development-only network check is not part of the CLI, the default test suite, or the published package.

Runtime conventions can change. Please use the runtime-rule issue template with a current first-party source when a root or precedence rule drifts. For ordinary bugs, start with the privacy-safe [synthetic diagnostic sample](https://github.com/daijx66-crypto/skillwitness/blob/main/docs/examples/diagnostic-sample.json).

## Development

```bash
git clone https://github.com/daijx66-crypto/skillwitness.git
cd skillwitness
npm install
npm run check
npm run demo
```

The runtime is dependency-free. Tests use Node's built-in test runner and synthetic files only.

## License

[MIT](LICENSE)
