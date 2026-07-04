#!/usr/bin/env node
// proofguard: zero-dependency validator for the skills/ vertical slices.
// Exits 1 with a clear message on ANY violation, else prints
// "proofguard: all skills valid" and exits 0.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDOR_PREFIX_SIGNATURES } from '../lib/secret-patterns.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const errors = [];

function fail(message) {
  errors.push(message);
}

function readFileIfExists(p) {
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

function listDirs(p) {
  if (!fs.existsSync(p)) return [];
  return fs
    .readdirSync(p, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

// --- Discover skills -------------------------------------------------------

const skillsDir = path.join(ROOT, 'skills');
const skillNames = listDirs(skillsDir).sort();

if (skillNames.length === 0) {
  fail(`No skill directories found under ${path.relative(ROOT, skillsDir)}/`);
}

// --- Per-skill checks --------------------------------------------------------

for (const name of skillNames) {
  const skillDir = path.join(skillsDir, name);
  const skillMdPath = path.join(skillDir, 'SKILL.md');
  const relSkillMd = path.relative(ROOT, skillMdPath);

  const skillMd = readFileIfExists(skillMdPath);
  if (skillMd === null) {
    fail(`[${name}] missing ${relSkillMd}`);
    continue;
  }

  // Frontmatter: must start with --- ... --- block containing name: and description:
  const frontmatterMatch = skillMd.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!frontmatterMatch) {
    fail(`[${name}] ${relSkillMd} must start with a YAML frontmatter block delimited by '---' lines`);
  } else {
    const frontmatter = frontmatterMatch[1];

    const nameLineMatch = frontmatter.match(/^name:[ \t]*(.*)$/m);
    const descriptionLineMatch = frontmatter.match(/^description:[ \t]*(.*)$/m);

    // Strip a single layer of wrapping quotes (YAML plain/quoted scalar),
    // but only when the *entire* value is wrapped, so embedded quotes
    // inside the text (e.g. `"is it done?"`) are preserved.
    const unwrapQuotes = (value) => {
      const trimmed = value.trim();
      if (
        trimmed.length >= 2 &&
        ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
          (trimmed.startsWith("'") && trimmed.endsWith("'")))
      ) {
        return trimmed.slice(1, -1);
      }
      return trimmed;
    };

    const nameValue = nameLineMatch ? unwrapQuotes(nameLineMatch[1]) : null;
    const descriptionValue = descriptionLineMatch ? unwrapQuotes(descriptionLineMatch[1]) : null;

    if (!nameLineMatch) {
      fail(`[${name}] ${relSkillMd} frontmatter is missing a 'name:' field`);
    } else if (nameValue !== name) {
      fail(
        `[${name}] ${relSkillMd} frontmatter 'name: ${nameValue}' does not match directory name '${name}'`
      );
    } else if (nameValue.length > 64) {
      // Agent Skills spec caps `name` at 64 chars.
      fail(`[${name}] ${relSkillMd} frontmatter 'name' is ${nameValue.length} chars (max 64)`);
    }

    if (!descriptionLineMatch || descriptionValue === '') {
      fail(`[${name}] ${relSkillMd} frontmatter is missing a non-empty 'description:' field`);
    } else if (descriptionValue.length > 1024) {
      // Agent Skills spec caps `description` at 1024 chars; over the limit the
      // skill is rejected or silently truncated at load. Guard against regressions.
      fail(
        `[${name}] ${relSkillMd} frontmatter 'description' is ${descriptionValue.length} chars (max 1024)`
      );
    }
  }

  // SKILL.md must emit the shared proofguard output footer for this guard.
  if (!new RegExp(`proofguard:${name}\\s+—`).test(skillMd)) {
    fail(`[${name}] ${relSkillMd} does not contain the required output footer 'proofguard:${name} — ...'`);
  }

  // Every references/*.md file mentioned in SKILL.md must exist on disk.
  const referencePathPattern = /(?:\[[^\]]*\]\(|`)(references\/[^`)\s]+\.md)(?:\)|`)/g;
  const mentionedReferences = new Set();
  let refMatch;
  while ((refMatch = referencePathPattern.exec(skillMd)) !== null) {
    mentionedReferences.add(refMatch[1]);
  }
  for (const refPath of mentionedReferences) {
    const absRefPath = path.join(skillDir, refPath);
    if (!fs.existsSync(absRefPath)) {
      fail(`[${name}] ${relSkillMd} references '${refPath}' but ${path.relative(ROOT, absRefPath)} does not exist`);
    }
  }

  // skills/<name>/agents/openai.yaml must exist and contain the required keys.
  const openaiYamlPath = path.join(skillDir, 'agents', 'openai.yaml');
  const relOpenaiYaml = path.relative(ROOT, openaiYamlPath);
  const openaiYaml = readFileIfExists(openaiYamlPath);
  if (openaiYaml === null) {
    fail(`[${name}] missing ${relOpenaiYaml}`);
  } else {
    // skills.sh requires the keys nested under a top-level `interface:` block
    // (matches the published guard-skills format).
    if (!/^interface:/m.test(openaiYaml)) {
      fail(`[${name}] ${relOpenaiYaml} is missing the top-level 'interface:' block`);
    }
    for (const key of ['display_name', 'short_description', 'default_prompt']) {
      const keyPattern = new RegExp(`^\\s+${key}:`, 'm');
      if (!keyPattern.test(openaiYaml)) {
        fail(`[${name}] ${relOpenaiYaml} is missing required key '${key}:' under 'interface:'`);
      }
    }
  }

  // tests/kill-tests/<name>/ must exist with the five required fixture files.
  const killTestDir = path.join(ROOT, 'tests', 'kill-tests', name);
  const relKillTestDir = path.relative(ROOT, killTestDir);
  const requiredFixtures = ['fail-1.md', 'fail-2.md', 'fail-3.md', 'control.md', 'expected.md'];
  if (!fs.existsSync(killTestDir)) {
    fail(`[${name}] missing kill-test directory ${relKillTestDir}/`);
  } else {
    for (const fixture of requiredFixtures) {
      const fixturePath = path.join(killTestDir, fixture);
      if (!fs.existsSync(fixturePath)) {
        fail(`[${name}] missing kill-test fixture ${relKillTestDir}/${fixture}`);
      }
    }
  }
}

// --- skills.sh.json groupings must list exactly the set of skill dirs -------

const skillsShJsonPath = path.join(ROOT, 'skills.sh.json');
const skillsShJsonRaw = readFileIfExists(skillsShJsonPath);
if (skillsShJsonRaw === null) {
  fail(`missing ${path.relative(ROOT, skillsShJsonPath)}`);
} else {
  let skillsShJson;
  try {
    skillsShJson = JSON.parse(skillsShJsonRaw);
  } catch (err) {
    fail(`${path.relative(ROOT, skillsShJsonPath)} is not valid JSON: ${err.message}`);
    skillsShJson = null;
  }

  if (skillsShJson) {
    const groupings = Array.isArray(skillsShJson.groupings) ? skillsShJson.groupings : [];
    const listedSkills = new Set();
    const seenListings = new Set();
    for (const group of groupings) {
      for (const skillName of group.skills ?? []) {
        if (seenListings.has(skillName)) {
          fail(`skills.sh.json lists '${skillName}' more than once`);
        }
        seenListings.add(skillName);
        listedSkills.add(skillName);
      }
    }

    const expected = new Set(skillNames);
    const missing = [...expected].filter((s) => !listedSkills.has(s));
    const extra = [...listedSkills].filter((s) => !expected.has(s));

    if (missing.length > 0) {
      fail(`skills.sh.json groupings are missing skill(s): ${missing.join(', ')}`);
    }
    if (extra.length > 0) {
      fail(`skills.sh.json groupings list unknown skill(s) not found under skills/: ${extra.join(', ')}`);
    }
  }
}

// --- .claude-plugin/plugin.json version must match package.json version -----

const packageJsonPath = path.join(ROOT, 'package.json');
const pluginJsonPath = path.join(ROOT, '.claude-plugin', 'plugin.json');

const packageJsonRaw = readFileIfExists(packageJsonPath);
const pluginJsonRaw = readFileIfExists(pluginJsonPath);

if (packageJsonRaw === null) {
  fail(`missing ${path.relative(ROOT, packageJsonPath)}`);
}
if (pluginJsonRaw === null) {
  fail(`missing ${path.relative(ROOT, pluginJsonPath)}`);
}

if (packageJsonRaw !== null && pluginJsonRaw !== null) {
  try {
    const packageJson = JSON.parse(packageJsonRaw);
    const pluginJson = JSON.parse(pluginJsonRaw);
    if (packageJson.version !== pluginJson.version) {
      fail(
        `version mismatch: package.json is '${packageJson.version}' but .claude-plugin/plugin.json is '${pluginJson.version}'`
      );
    }
  } catch (err) {
    fail(`failed to parse package.json or .claude-plugin/plugin.json: ${err.message}`);
  }
}

// --- Self-consistency: the CLI's secret patterns are the source of truth -----
// The no-secret-leak-guard reference prose and the CLI (lib/secret-patterns.mjs)
// describe the same vendor prefixes. Assert the reference lists every prefix the
// CLI enforces, so proofguard doesn't fall into docs-drift-guard's own failure
// mode (the same facts in two places, silently drifting apart).

const secretRefPath = path.join(
  ROOT,
  'skills',
  'no-secret-leak-guard',
  'references',
  'secret-patterns.md'
);
const secretRef = readFileIfExists(secretRefPath);
if (secretRef === null) {
  fail(`missing ${path.relative(ROOT, secretRefPath)} (source of truth for scan-secrets)`);
} else {
  for (const prefix of VENDOR_PREFIX_SIGNATURES) {
    if (!secretRef.includes(prefix)) {
      fail(
        `lib/secret-patterns.mjs enforces vendor prefix '${prefix}' but ${path.relative(ROOT, secretRefPath)} does not mention it — the SKILL reference has drifted from the CLI`
      );
    }
  }
}

// --- Report -------------------------------------------------------------

if (errors.length > 0) {
  console.error('proofguard: validation failed\n');
  for (const message of errors) {
    console.error(`  - ${message}`);
  }
  console.error(`\n${errors.length} issue(s) found.`);
  process.exit(1);
}

console.log('proofguard: all skills valid');
process.exit(0);
