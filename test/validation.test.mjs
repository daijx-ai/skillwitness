import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { parseSkillDocument } from '../src/frontmatter.mjs';
import { validateSkillPath } from '../src/validate.mjs';

const MAX_SKILL_BYTES = 512 * 1024;

function skillDocument({
  name = 'portable-skill',
  description = 'Use when a portable synthetic skill is needed for validation.',
  body = '# Portable skill\n\nFollow the synthetic procedure.',
} = {}) {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
}

function sizedSkillDocument(size) {
  const prefix = Buffer.from(skillDocument({ body: '# Portable skill\n\n' }));
  assert.ok(size >= prefix.length, 'requested fixture size must fit valid metadata');
  return Buffer.concat([prefix, Buffer.alloc(size - prefix.length, 0x78)]);
}

async function writeSyntheticSkill(t, {
  folder = 'portable-skill',
  source = skillDocument(),
} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'skillwitness-validation-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const directory = join(root, folder);
  await mkdir(directory, { recursive: true });
  const file = join(directory, 'SKILL.md');
  await writeFile(file, source);
  return file;
}

function expectFinding(result, code) {
  assert.ok(Array.isArray(result.findings), 'result exposes structured findings');
  const finding = result.findings.find((candidate) => candidate.code === code);
  assert.ok(finding, `expected finding ${code}, got ${JSON.stringify(result.findings)}`);
  return finding;
}

test('parses valid portable frontmatter into structural facts', () => {
  const description = 'Use when checking a synthetic portable skill.';
  const body = '# Portable skill\n\nRun the synthetic check.';
  const result = parseSkillDocument(skillDocument({ description, body }));

  assert.equal(result.status, 'valid');
  assert.equal(result.valid, true);
  assert.equal(result.name, 'portable-skill');
  assert.equal(result.descriptionLength, description.length);
  assert.equal(result.bodyLength, body.length);
  assert.deepEqual(result.findings, []);
});

test('rejects a document with no frontmatter', () => {
  const result = parseSkillDocument('# Portable skill\n\nNo metadata here.\n');

  assert.equal(result.status, 'invalid');
  assert.equal(result.valid, false);
  expectFinding(result, 'FRONTMATTER_MISSING');
});

test('rejects frontmatter without a closing delimiter', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\ndescription: Use when testing an unclosed header.\n',
  );

  assert.equal(result.status, 'invalid');
  expectFinding(result, 'FRONTMATTER_UNCLOSED');
});

test('rejects duplicate top-level keys instead of silently choosing one', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\nname: replacement-skill\ndescription: Use when testing duplicate keys.\n---\n\n# Body\n',
  );

  assert.equal(result.status, 'invalid');
  const finding = expectFinding(result, 'FRONTMATTER_DUPLICATE_KEY');
  assert.equal(finding.field, 'name');
});

test('rejects a UTF-8 BOM before the opening frontmatter delimiter', () => {
  const result = parseSkillDocument(`\uFEFF${skillDocument()}`);

  assert.equal(result.status, 'invalid');
  expectFinding(result, 'FRONTMATTER_BOM');
});

test('reports missing required portable fields', async (t) => {
  const fixtures = [
    {
      field: 'name',
      source: '---\ndescription: Use when the name is absent.\n---\n\n# Body\n',
    },
    {
      field: 'description',
      source: '---\nname: portable-skill\n---\n\n# Body\n',
    },
  ];

  for (const fixture of fixtures) {
    await t.test(`missing ${fixture.field}`, () => {
      const result = parseSkillDocument(fixture.source);
      assert.equal(result.status, 'invalid');
      const finding = expectFinding(result, 'REQUIRED_FIELD_MISSING');
      assert.equal(finding.field, fixture.field);
    });
  }
});

test('rejects names outside the portable lowercase hyphenated profile', async (t) => {
  const invalidNames = [
    'Uppercase-skill',
    'underscore_skill',
    'double--hyphen',
    'a'.repeat(65),
  ];

  for (const name of invalidNames) {
    await t.test(name, () => {
      const result = parseSkillDocument(skillDocument({ name }));
      assert.equal(result.status, 'invalid');
      expectFinding(result, 'NAME_INVALID');
    });
  }
});

test('rejects a valid name that does not match its parent directory', async (t) => {
  const file = await writeSyntheticSkill(t, { folder: 'different-folder' });
  const result = await validateSkillPath(file);

  assert.equal(result.status, 'invalid');
  assert.equal(result.valid, false);
  const finding = expectFinding(result, 'NAME_DIRECTORY_MISMATCH');
  assert.equal(finding.field, 'name');
});

test('rejects a SKILL.md symlink that escapes an explicitly validated directory', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'skillwitness-validation-symlink-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const namedDirectory = join(root, 'escaped-skill');
  const outsideDirectory = join(root, 'outside');
  const outsideFile = join(outsideDirectory, 'SKILL.md');
  await mkdir(namedDirectory, { recursive: true });
  await mkdir(outsideDirectory, { recursive: true });
  await writeFile(outsideFile, skillDocument({ name: 'escaped-skill' }));
  await symlink(outsideFile, join(namedDirectory, 'SKILL.md'));

  const result = await validateSkillPath(namedDirectory);

  assert.equal(result.status, 'invalid');
  assert.equal(result.valid, false);
  assert.equal(result.contentHash, null);
  assert.equal(result.symlink, true);
  expectFinding(result, 'SYMLINK_ESCAPE');
});

test('rejects an explicitly validated directory that is itself a symlink', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'skillwitness-validation-input-link-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const outsideDirectory = join(root, 'outside', 'linked-skill');
  await mkdir(outsideDirectory, { recursive: true });
  await writeFile(join(outsideDirectory, 'SKILL.md'), skillDocument({ name: 'linked-skill' }));
  const linkedDirectory = join(root, 'linked-skill');
  await symlink(outsideDirectory, linkedDirectory);

  const result = await validateSkillPath(linkedDirectory);

  assert.equal(result.status, 'invalid');
  assert.equal(result.contentHash, null);
  expectFinding(result, 'SYMLINK_ESCAPE');
});

test('rejects an explicitly validated path with a symlinked ancestor component', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'skillwitness-validation-ancestor-link-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const outsideParent = join(root, 'outside-parent');
  const outsideDirectory = join(outsideParent, 'ancestor-skill');
  await mkdir(outsideDirectory, { recursive: true });
  await writeFile(join(outsideDirectory, 'SKILL.md'), skillDocument({ name: 'ancestor-skill' }));
  const linkedParent = join(root, 'linked-parent');
  await symlink(outsideParent, linkedParent);

  const result = await validateSkillPath(join(linkedParent, 'ancestor-skill'));

  assert.equal(result.status, 'invalid');
  assert.equal(result.contentHash, null);
  expectFinding(result, 'SYMLINK_ESCAPE');
});

test('rejects a description longer than 1024 characters', () => {
  const result = parseSkillDocument(skillDocument({ description: 'd'.repeat(1025) }));

  assert.equal(result.status, 'invalid');
  const finding = expectFinding(result, 'DESCRIPTION_TOO_LONG');
  assert.equal(finding.field, 'description');
});

test('counts Unicode description characters by code point', () => {
  const description = '😀'.repeat(600);
  const result = parseSkillDocument(skillDocument({ description }));

  assert.equal(result.status, 'valid');
  assert.equal(result.descriptionLength, 600);
});

test('rejects an empty Markdown body', () => {
  const result = parseSkillDocument(skillDocument({ body: ' \n\t' }));

  assert.equal(result.status, 'invalid');
  expectFinding(result, 'BODY_EMPTY');
});

test('returns unsupported for advanced YAML in a required field', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\ndescription: >\n  Use when advanced YAML would otherwise be guessed.\n---\n\n# Body\n',
  );

  assert.equal(result.status, 'unsupported');
  assert.equal(result.valid, false);
  const finding = expectFinding(result, 'REQUIRED_FIELD_UNSUPPORTED');
  assert.equal(finding.field, 'description');
});

test('rejects YAML implicit non-string values in required fields', async (t) => {
  const fixtures = [
    { field: 'name', source: skillDocument({ name: '123' }) },
    {
      field: 'description',
      source: '---\nname: portable-skill\ndescription: true\n---\n\n# Body\n',
    },
  ];

  for (const fixture of fixtures) {
    await t.test(fixture.field, () => {
      const result = parseSkillDocument(fixture.source);
      assert.equal(result.status, 'invalid');
      const issue = expectFinding(result, 'REQUIRED_FIELD_TYPE');
      assert.equal(issue.field, fixture.field);
    });
  }
});

test('rejects an invalid mapping token inside a plain required scalar', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\ndescription: foo: bar\n---\n\n# Body\n',
  );

  assert.equal(result.status, 'invalid');
  const issue = expectFinding(result, 'FRONTMATTER_INVALID');
  assert.equal(issue.field, 'description');
});

test('rejects a top-level YAML sequence where a metadata mapping is required', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\ndescription: Use when testing malformed metadata.\n- invalid\n---\n\n# Body\n',
  );

  assert.equal(result.status, 'invalid');
  expectFinding(result, 'FRONTMATTER_INVALID');
});

test('rejects malformed YAML in an optional top-level field', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\ndescription: Use when testing optional metadata.\nlicense: foo: bar\n---\n\n# Body\n',
  );

  assert.equal(result.status, 'invalid');
  const issue = expectFinding(result, 'FRONTMATTER_INVALID');
  assert.equal(issue.field, 'license');
});

test('rejects invalid UTF-8 instead of accepting replacement characters', () => {
  const valid = Buffer.from(skillDocument());
  const result = parseSkillDocument(Buffer.concat([valid, Buffer.from([0xff])]));

  assert.equal(result.status, 'invalid');
  expectFinding(result, 'FILE_INVALID_UTF8');
});

test('deterministic invalid findings take precedence over unsupported YAML', () => {
  const result = parseSkillDocument(
    '---\nname: portable-skill\ndescription: >\n  Advanced scalar.\n---\n\n',
  );

  assert.equal(result.status, 'invalid');
  expectFinding(result, 'REQUIRED_FIELD_UNSUPPORTED');
  expectFinding(result, 'BODY_EMPTY');
});

test('accepts a valid SKILL.md exactly at the 512 KiB limit', async (t) => {
  const file = await writeSyntheticSkill(t, { source: sizedSkillDocument(MAX_SKILL_BYTES) });
  const result = await validateSkillPath(file);

  assert.equal(result.status, 'valid');
  assert.equal(result.valid, true);
  assert.deepEqual(result.findings, []);
});

test('rejects a SKILL.md one byte above the 512 KiB limit', async (t) => {
  const file = await writeSyntheticSkill(t, {
    source: sizedSkillDocument(MAX_SKILL_BYTES + 1),
  });
  const result = await validateSkillPath(file);

  assert.equal(result.status, 'invalid');
  assert.equal(result.valid, false);
  expectFinding(result, 'FILE_TOO_LARGE');
});

test('never returns original description or body text', async (t) => {
  const descriptionCanary = 'DESCRIPTION_CANARY_8f7d79af';
  const bodyCanary = 'BODY_CANARY_4b71c2e9';
  const source = skillDocument({
    description: `Use when testing redaction ${descriptionCanary}.`,
    body: `# Private body\n\n${bodyCanary}`,
  });
  const file = await writeSyntheticSkill(t, { source });

  const parsed = parseSkillDocument(source);
  const validated = await validateSkillPath(file);
  const serialized = JSON.stringify({ parsed, validated });

  assert.equal(serialized.includes(descriptionCanary), false);
  assert.equal(serialized.includes(bodyCanary), false);
  assert.equal(Object.hasOwn(parsed, 'description'), false);
  assert.equal(Object.hasOwn(parsed, 'body'), false);
  assert.equal(Object.hasOwn(validated, 'description'), false);
  assert.equal(Object.hasOwn(validated, 'body'), false);
});
