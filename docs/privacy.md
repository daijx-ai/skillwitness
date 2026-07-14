# Privacy model

SkillWitness is designed for local support receipts without exposing the content that made the receipt necessary.

## Data read

The inventory command reads directory entries in documented or explicitly supplied skill roots. For each `SKILL.md`, it reads at most 512 KiB to validate the frontmatter, confirm the body is non-empty, and calculate a content hash.

The validate command reads only the paths named by the user.

## Data never read

Default operation does not read:

- agent conversations, transcripts, logs, or session databases;
- runtime config values, environment variables, tokens, cookies, or credentials;
- skill scripts, referenced assets, or arbitrary project files;
- shell history, process arguments, browser state, or network responses.

SkillWitness never launches an agent or executes a skill.

## Data emitted

Reports may include:

- logical skill name;
- runtime, root kind, and root origin;
- a path rewritten under the selected home as `~`;
- file size, body length, description length, and content hash;
- structured validation findings and evidence states.

Reports do not include the description text, body text, unknown metadata values, realpaths, or the absolute selected home.

## Traversal controls

Discovery is bounded to 50,000 directories, 10,000 skill files, depth 12, and 512 KiB per file. Each traversed path component must remain inside its registered root after realpath resolution. Escaping directory or file symlinks are skipped; in-bound symlinks can still be labeled as aliases rather than copies without allowing arbitrary traversal.

## Synthetic demo

`--demo` returns an in-memory report with fixed synthetic paths and content. It does not stat, open, create, or modify the selected home directory.

## HTML reports

Generated reports are self-contained. They escape dynamic values and include a restrictive Content Security Policy. They contain no remote fonts, scripts, images, analytics, fetches, or beacons.
