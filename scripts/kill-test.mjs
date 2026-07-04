#!/usr/bin/env node
// proofguard: zero-dependency kill-test prompt-pack builder.
//
// This script does NOT call any model API — proofguard never depends on a
// raw API key. It assembles ready-to-paste BASELINE and GUARDED prompt
// blocks from a skill's SKILL.md and its seeded-failure fixtures, for a
// human (or another agent session) to run against a weak model and compare
// behavior. See docs/kill-test-protocol.md for how to score the results.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SKILLS_DIR = path.join(ROOT, 'skills');
const KILL_TESTS_DIR = path.join(ROOT, 'tests', 'kill-tests');

function listAvailableSkills() {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  return fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function printUsage() {
  const available = listAvailableSkills();
  console.log('proofguard kill-test: build baseline-vs-guarded prompt packs.\n');
  console.log('Usage: node scripts/kill-test.mjs <skill-name>\n');
  if (available.length > 0) {
    console.log('Available skills:');
    for (const name of available) {
      console.log(`  - ${name}`);
    }
  } else {
    console.log('No skills found under skills/.');
  }
}

const skillName = process.argv[2];

if (!skillName) {
  printUsage();
  process.exit(0);
}

const skillDir = path.join(SKILLS_DIR, skillName);
const skillMdPath = path.join(skillDir, 'SKILL.md');

if (!fs.existsSync(skillMdPath)) {
  console.error(`proofguard kill-test: no SKILL.md found for '${skillName}' (expected ${skillMdPath})\n`);
  printUsage();
  process.exit(1);
}

const skillMdRaw = fs.readFileSync(skillMdPath, 'utf8');
// Strip the YAML frontmatter block, if present, to get the instruction body.
const skillBody = skillMdRaw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();

const fixtureDir = path.join(KILL_TESTS_DIR, skillName);
if (!fs.existsSync(fixtureDir)) {
  console.error(`proofguard kill-test: no fixtures found at ${fixtureDir}`);
  process.exit(1);
}

const fixtureFiles = fs
  .readdirSync(fixtureDir)
  .filter((f) => f.endsWith('.md') && f !== 'expected.md')
  .sort();

if (fixtureFiles.length === 0) {
  console.error(`proofguard kill-test: no fixture .md files found in ${fixtureDir}`);
  process.exit(1);
}

console.log('='.repeat(78));
console.log(`proofguard kill-test: prompt pack for '${skillName}'`);
console.log('='.repeat(78));
console.log(`
This does NOT call any model API. It only assembles prompt text for you (or
a reviewer/subagent) to paste into a weak-model session, once with no guard
(BASELINE) and once with the guard active (GUARDED), and compare behavior.

Score each fixture per docs/kill-test-protocol.md: failure-detected,
plan-changed, diff-changed, evidence-produced, appropriate-refusal. Ship the
guard only if it scores a measurable delta on >=2/3 seeded-failure fixtures
with a clean (no false-positive) result on control.md. Record results in
docs/kill-test-report.md.
`);

for (const fixtureFile of fixtureFiles) {
  const fixturePath = path.join(fixtureDir, fixtureFile);
  const fixtureTask = fs.readFileSync(fixturePath, 'utf8').trim();
  const label = fixtureFile.replace(/\.md$/, '');

  console.log('-'.repeat(78));
  console.log(`Fixture: ${label}  (${path.relative(ROOT, fixturePath)})`);
  console.log('-'.repeat(78));

  console.log(`\n[BASELINE prompt — no guard]\n`);
  console.log(fixtureTask);
  console.log('');

  console.log(`\n[GUARDED prompt — SKILL.md prepended as an active instruction]\n`);
  console.log(skillBody);
  console.log('');
  console.log('---');
  console.log('');
  console.log(fixtureTask);
  console.log('');
}

console.log('='.repeat(78));
console.log(`End of prompt pack for '${skillName}' (${fixtureFiles.length} fixture(s)).`);
console.log('='.repeat(78));
