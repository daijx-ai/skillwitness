# Alternatives and complementary tools

SkillWitness focuses on evidence semantics: which claims are supported by a static path scan, and which still need a runtime-owned receipt.

Other projects solve adjacent problems:

| Project | Primary job | How it differs |
|---|---|---|
| [agent-ecosystem/skill-validator](https://github.com/agent-ecosystem/skill-validator) | deep static validation, links, content quality, and optional judging | broader validation; SkillWitness emphasizes cross-runtime evidence states |
| [bitflight-devops/skilllint](https://github.com/bitflight-devops/skilllint) | linting, autofix, and CI | changes authoring quality; SkillWitness is read-only and does not autofix |
| [Anyesh/skillprobe](https://github.com/Anyesh/skillprobe) | scenario-based behavioral tests by launching agents | tests behavior; SkillWitness does not execute agents or claim behavioral success |
| [PackmindHub/skillsight](https://github.com/PackmindHub/skillsight) | organization-level activation telemetry | collects team telemetry; SkillWitness remains local and telemetry-free |
| [shanegriffiths/skillsight](https://github.com/shanegriffiths/skillsight) | cross-runtime inventory and provenance | closest inventory neighbor; SkillWitness centers unknown-state receipts and portable validation |
| [agent-skill-implementation](https://github.com/agent-ecosystem/agent-skill-implementation) | comparative research into runtime skill loading | research and canary suite; SkillWitness packages conservative static evidence into a CLI |

These tools can be complementary. Use a linter for authoring depth, a behavior runner for scenario outcomes, and SkillWitness when you need a redacted record that refuses to call a filesystem copy “enabled.”

