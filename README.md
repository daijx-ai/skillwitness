# SkillWitness

[![CI](https://github.com/daijx-ai/skillwitness/actions/workflows/ci.yml/badge.svg)](https://github.com/daijx-ai/skillwitness/actions/workflows/ci.yml)
[![Pages](https://github.com/daijx-ai/skillwitness/actions/workflows/pages.yml/badge.svg)](https://daijx-ai.github.io/skillwitness/)
[![License: MIT](https://img.shields.io/badge/License-MIT-c8ff66.svg)](LICENSE)

**I installed a skill. Did my agent use it on this run?**

[**Check what your evidence proves →**](https://daijx-ai.github.io/skillwitness/#check) · [Download the offline demo (ZIP)](https://daijx-ai.github.io/skillwitness/SkillWitness-demo.zip)

Try the 30-second guide without installing anything or sharing logs. For offline use, unzip the demo and open `index.html`.

<img src="docs/skillwitness.gif" width="320" alt="Local synthetic demo. Zero errors leave skill use unknown. A call in run 41 cannot prove use in run 42. A runtime event matching both the skill and run 42 supports that call.">

SkillWitness checks skill files and paths across Claude Code, Codex, Cursor, OpenClaw and Hermes. In the [synthetic report](https://daijx-ai.github.io/skillwitness/demo.html), Codex shows `PVE???` for `portable-demo`. The file passed validation in an eligible location. Discovery, enablement and invocation are still **unknown**.

To confirm one use, look for **the runtime’s own invocation event** identifying the exact skill and the run in question. A listing, an enabled switch or the agent saying “I used it” leaves that question open. If the runtime exposes no such record, keep the answer unknown. SkillWitness v0.1 does not collect these events.

```text
$ npx --yes github:daijx-ai/skillwitness --demo

SkillWitness 0.1.0
READ-ONLY · 5 runtimes · 1 skill · 3 instances

Skill                        Claude Code  Codex        Cursor       OpenClaw     Hermes
portable-demo                PVE???       PVE???       ---???       ---???       ---???

P present · V portable-valid · E eligible-by-path · D runtime-discovered · A enabled · I invoked
letter = yes · - = no/not-applicable · ? = unknown
```

[See the evidence model](#what-the-matrix-proves)

## Why this exists

Agent Skills now appear in personal roots, project roots, compatibility roots, plugin caches, bundled trees, and runtime workspaces. The same skill name may be a symlink, an identical independent file, a drifted copy, a shadowed candidate, or only a cache artifact.

Most tools stop at “found.” SkillWitness keeps the claims separate:

```text
present != copied != eligible_by_path != runtime_discovered != enabled != invoked
```

That distinction matters when a skill exists on disk but does not appear in a runtime, when two agents see different bytes, or when a cache looks installed but has no activation evidence.

## Quick start

Node.js 22 or newer is required. SkillWitness has zero runtime dependencies and makes no network requests.

```bash
# Safe synthetic demo: never scans your home directory
npx --yes github:daijx-ai/skillwitness --demo

# See why invocation is unknown for portable-demo
npx --yes github:daijx-ai/skillwitness explain portable-demo --demo

# Validate one skill
npx --yes github:daijx-ai/skillwitness validate ./my-skill --strict

# Inventory the documented roots on this machine
npx --yes github:daijx-ai/skillwitness inventory

# Explain one logical skill across runtimes
npx --yes github:daijx-ai/skillwitness explain brainstorming

# Write a self-contained local report
npx --yes github:daijx-ai/skillwitness report --html ./skillwitness-report.html
```

No npm package is published. These commands install the current GitHub source into npm's temporary execution cache.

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

v0.1 performs a static, read-only scan. It can prove `P`, `V`, and sometimes `E`. It deliberately leaves `D`, `A`, and `I` unknown because a path alone cannot prove them.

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

| Runtime | Canonical evidence in v0.1 | Important boundary |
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
      - uses: daijx-ai/skillwitness@v0.1.0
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
- follows a skill-directory symlink only when its target stays inside a registered root, then labels it as an alias;
- rewrites paths under the selected home as `~`;
- ships self-contained reports with no remote scripts, fonts, analytics, or requests.

See [the full privacy model](docs/privacy.md) and [security policy](SECURITY.md).

## What this does not prove

SkillWitness does not prove that a skill is enabled, invoked, correct, secure, behaviorally effective, or authored by a particular publisher. A digest identifies bytes observed in this run; it is not a signature.

It is also not an installer, sync manager, marketplace, LLM judge, behavior benchmark, or telemetry dashboard. See [alternatives and complementary tools](docs/alternatives.md).

## Runtime sources

The registry and evidence vocabulary are based on first-party documentation:

- [Agent Skills specification](https://agentskills.io/specification)
- [Claude Code skills](https://code.claude.com/docs/en/skills)
- [Codex skills](https://developers.openai.com/codex/skills/)
- [Cursor skills](https://cursor.com/docs/skills)
- [OpenClaw skills](https://docs.openclaw.ai/tools/skills)
- [Hermes skills](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/skills.md)

Runtime conventions can change. Please open an issue with a current first-party source when a root or precedence rule drifts.

## Development

```bash
git clone https://github.com/daijx-ai/skillwitness.git
cd skillwitness
npm install
npm run check
npm run demo
```

The runtime is dependency-free. Tests use Node's built-in test runner and synthetic files only.

## License

[MIT](LICENSE)
