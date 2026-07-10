# Security policy

## Supported versions

Security fixes are provided for the latest release.

## Report a vulnerability

Please use GitHub's private vulnerability reporting for this repository. Do not include credentials, private skill bodies, conversation text, or unredacted home paths in a report.

## Local safety model

SkillWitness is read-only. It scans only documented runtime roots and paths explicitly supplied on the command line. It does not execute skill scripts, load runtime configuration, launch an agent, or make network requests.

Directory traversal is bounded. A skill-directory symlink is followed only when its target remains inside a registered root; escape targets are skipped and reported. Reports omit skill bodies and descriptions, and rewrite paths under the selected home as `~`.
