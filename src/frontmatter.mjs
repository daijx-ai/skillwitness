const PORTABLE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function finding(code, field) {
  return field ? { code, field } : { code };
}

function resultFor(findings, facts = {}) {
  const unsupported = findings.some((item) => item.code === "REQUIRED_FIELD_UNSUPPORTED");
  const invalid = findings.some((item) => item.code !== "REQUIRED_FIELD_UNSUPPORTED");
  const status = invalid ? "invalid" : unsupported ? "unsupported" : "valid";
  return {
    status,
    valid: status === "valid",
    ...facts,
    findings
  };
}

function scalarValue(raw) {
  const value = raw.trim();
  if (!value) return { value: "" };
  if (/^[>|&*!\[{]/.test(value) || value.startsWith("<<:")) {
    return { unsupported: true };
  }
  if (value.startsWith('"')) {
    try {
      return { value: JSON.parse(value) };
    } catch {
      return { unsupported: true };
    }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'")) return { unsupported: true };
    return { value: value.slice(1, -1).replaceAll("''", "'") };
  }
  const comment = value.indexOf(" #");
  const plain = (comment === -1 ? value : value.slice(0, comment)).trim();
  if (/:\s/.test(plain)) return { invalid: true };
  if (/^(?:~|null|true|false|yes|no|on|off)$/i.test(plain) ||
      /^[-+]?(?:0|[1-9][0-9_]*)(?:\.[0-9_]*)?(?:[eE][-+]?[0-9]+)?$/.test(plain) ||
      /^[-+]?\.(?:inf|nan)$/i.test(plain) ||
      /^0(?:x[0-9a-f_]+|o[0-7_]+)$/i.test(plain) ||
      /^\d{4}-\d{2}-\d{2}(?:[Tt ]|$)/.test(plain)) {
    return { nonString: true };
  }
  return { value: plain };
}

export function parseSkillDocument(source) {
  let text;
  try {
    text = Buffer.isBuffer(source)
      ? new TextDecoder("utf-8", { fatal: true }).decode(source)
      : String(source);
  } catch {
    return resultFor([finding("FILE_INVALID_UTF8")], { bodyLength: 0 });
  }
  if (text.startsWith("\uFEFF")) {
    return resultFor([finding("FRONTMATTER_BOM")], { bodyLength: 0 });
  }
  if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) {
    return resultFor([finding("FRONTMATTER_MISSING")], { bodyLength: text.trim().length });
  }

  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const close = lines.findIndex((line, index) => index > 0 && line === "---");
  if (close === -1) {
    return resultFor([finding("FRONTMATTER_UNCLOSED")], { bodyLength: 0 });
  }

  const findings = [];
  const values = new Map();
  const keys = [];
  for (const line of lines.slice(1, close)) {
    if (!line || /^\s/.test(line) || line.trimStart().startsWith("#")) continue;
    const match = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(line);
    if (!match) {
      findings.push(finding("FRONTMATTER_INVALID"));
      continue;
    }
    const [, key, raw = ""] = match;
    if (values.has(key)) {
      findings.push(finding("FRONTMATTER_DUPLICATE_KEY", key));
      continue;
    }
    keys.push(key);
    const parsed = scalarValue(raw);
    values.set(key, parsed);
    if (parsed.invalid) findings.push(finding("FRONTMATTER_INVALID", key));
  }

  for (const field of ["name", "description"]) {
    if (!values.has(field)) {
      findings.push(finding("REQUIRED_FIELD_MISSING", field));
    } else if (values.get(field).unsupported) {
      findings.push(finding("REQUIRED_FIELD_UNSUPPORTED", field));
    } else if (values.get(field).invalid) {
      // The malformed scalar was already recorded for every top-level field.
    } else if (values.get(field).nonString) {
      findings.push(finding("REQUIRED_FIELD_TYPE", field));
    } else if (!String(values.get(field).value).trim()) {
      findings.push(finding("REQUIRED_FIELD_MISSING", field));
    }
  }

  const name = values.get("name")?.value;
  if (typeof name === "string" && name) {
    if (name.length > 64 || !PORTABLE_NAME.test(name)) {
      findings.push(finding("NAME_INVALID", "name"));
    }
  }

  const description = values.get("description")?.value;
  const descriptionLength = typeof description === "string" ? [...description].length : null;
  if (descriptionLength !== null && descriptionLength > 1024) {
    findings.push(finding("DESCRIPTION_TOO_LONG", "description"));
  }

  const body = lines.slice(close + 1).join("\n").trim();
  if (!body) findings.push(finding("BODY_EMPTY"));

  const facts = {
    bodyLength: body.length,
    metadataKeys: keys.sort()
  };
  if (typeof name === "string" && name) facts.name = name;
  if (descriptionLength !== null) facts.descriptionLength = descriptionLength;
  return resultFor(findings, facts);
}
