# Security policy

## Supported versions

Security fixes are provided for the latest release.

## Report a vulnerability

Please use GitHub's private vulnerability reporting for this repository. Do not include credentials, private skill bodies, conversation text, or unredacted home paths in a report.

## Local safety model

SkillWitness is read-only. It scans only documented runtime roots and paths explicitly supplied on the command line. The CLI does not execute skill scripts, load runtime configuration, launch an agent, or make network requests.

Maintainers can explicitly run `npm run check:sources` to verify public documentation URLs. That development-only command makes network requests, is excluded from the published package, and is not called by the CLI or default test suite.

Directory traversal is bounded. Every traversed path component must remain inside the registered root after realpath resolution. Escaping directory or file symlinks are skipped and reported; in-bound aliases remain visible as aliases. Reports omit skill bodies and descriptions, and rewrite paths under the selected home as `~`.
