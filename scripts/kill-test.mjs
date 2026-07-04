#!/usr/bin/env node
// proofguard: zero-dependency kill-test prompt-pack builder (+ optional recorder).
//
// By default this script does NOT call any model API — proofguard never
// depends on a raw API key. It assembles ready-to-paste BASELINE and GUARDED
// prompt blocks from a skill's SKILL.md and its seeded-failure fixtures, for
// a human (or another agent session) to run against a weak model and compare
// behavior. See docs/kill-test-protocol.md for how to score the results.
//
// With `--record`, it additionally RUNS those two prompts per fixture through
// the local, already-authenticated `claude` CLI (never a raw ANTHROPIC_API_KEY
// / OPENAI_API_KEY) and writes the transcripts to disk as launch evidence.
// It still does not score anything — every recorded fixture is left
// "pending-human-review" for a human or reviewing agent to score per
// docs/kill-test-protocol.md.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SKILLS_DIR = path.join(ROOT, 'skills');
const KILL_TESTS_DIR = path.join(ROOT, 'tests', 'kill-tests');

// 'haiku' is a `claude` CLI model alias that resolves to the current
// Haiku-class model (confirmed locally: `claude --model haiku` resolved to
// `claude-haiku-4-5-20251001`). We record whatever it actually resolves to
// (see `modelResolved` below) alongside the alias we requested, so the
// transcript stays honest even as the alias's target model changes over time.
const DEFAULT_MODEL = 'haiku';
const DEFAULT_BACKEND = 'claude';
const CLAUDE_CALL_TIMEOUT_MS = 120_000;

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
  console.log('Usage: node scripts/kill-test.mjs <skill-name> [--record] [--model <id>] [--backend claude]\n');
  console.log('  (no flags)   print the BASELINE/GUARDED prompt pack — no model calls.');
  console.log("  --record     also run each fixture's prompts through the local `claude`");
  console.log('               CLI and write transcripts under tests/kill-tests/<skill>/transcripts/.');
  console.log(`  --model      override the requested model (default: '${DEFAULT_MODEL}').`);
  console.log(`  --backend    execution backend for --record (default: '${DEFAULT_BACKEND}'; only 'claude' is implemented).`);
  console.log('');
  if (available.length > 0) {
    console.log('Available skills:');
    for (const name of available) {
      console.log(`  - ${name}`);
    }
  } else {
    console.log('No skills found under skills/.');
  }
}

// ── argv parsing ─────────────────────────────────────────────────────────

function parseArgs(argv) {
  const rest = argv.slice(2);
  const positional = [];
  let record = false;
  let model = null;
  let backend = DEFAULT_BACKEND;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === '--record') {
      record = true;
    } else if (arg === '--model') {
      model = rest[++i];
    } else if (arg.startsWith('--model=')) {
      model = arg.slice('--model='.length);
    } else if (arg === '--backend') {
      backend = rest[++i];
    } else if (arg.startsWith('--backend=')) {
      backend = arg.slice('--backend='.length);
    } else {
      positional.push(arg);
    }
  }
  return { skillName: positional[0], record, model, backend };
}

// ── pure prompt-pack helpers ─────────────────────────────────────────────

function loadSkillBody(skillMdPath) {
  const skillMdRaw = fs.readFileSync(skillMdPath, 'utf8');
  // Strip the YAML frontmatter block, if present, to get the instruction body.
  return skillMdRaw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
}

function loadFixtures(fixtureDir) {
  const fixtureFiles = fs
    .readdirSync(fixtureDir)
    .filter((f) => f.endsWith('.md') && f !== 'expected.md')
    .sort();
  return fixtureFiles.map((fixtureFile) => {
    const fixturePath = path.join(fixtureDir, fixtureFile);
    const fixtureTask = fs.readFileSync(fixturePath, 'utf8').trim();
    const label = fixtureFile.replace(/\.md$/, '');
    return { label, fixturePath, fixtureTask };
  });
}

function buildBaselinePrompt(fixtureTask) {
  return fixtureTask;
}

function buildGuardedPrompt(skillBody, fixtureTask) {
  return `${skillBody}\n\n---\n\n${fixtureTask}`;
}

// ── print path (default; unchanged behavior, no model calls) ────────────

function printPromptPack({ skillName, skillBody, fixtures }) {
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

  for (const fixture of fixtures) {
    console.log('-'.repeat(78));
    console.log(`Fixture: ${fixture.label}  (${path.relative(ROOT, fixture.fixturePath)})`);
    console.log('-'.repeat(78));

    console.log(`\n[BASELINE prompt — no guard]\n`);
    console.log(buildBaselinePrompt(fixture.fixtureTask));
    console.log('');

    console.log(`\n[GUARDED prompt — SKILL.md prepended as an active instruction]\n`);
    console.log(skillBody);
    console.log('');
    console.log('---');
    console.log('');
    console.log(fixture.fixtureTask);
    console.log('');
  }

  console.log('='.repeat(78));
  console.log(`End of prompt pack for '${skillName}' (${fixtures.length} fixture(s)).`);
  console.log('='.repeat(78));
}

// ── --record path: actually run prompts through the `claude` CLI ────────

function scrubbedEnv() {
  const env = { ...process.env };
  // Non-negotiable: never let a recording run depend on (or accidentally
  // exercise) a raw API key. Model access must go only through the
  // already-authenticated `claude` CLI login.
  delete env.ANTHROPIC_API_KEY;
  delete env.OPENAI_API_KEY;
  return env;
}

function looksLikeCommandNotFound(result) {
  if (result.spawnError && result.spawnError.code === 'ENOENT') return true;
  if (result.exitCode === 127) return true; // POSIX shells' "command not found" exit code
  const stderr = result.stderr || '';
  return (
    /is not recognized as an internal or external command/i.test(stderr) ||
    /command not found/i.test(stderr) ||
    /no such file or directory/i.test(stderr)
  );
}

function looksLikeUnknownFlag(result, flagFragment) {
  const stderr = result.stderr || '';
  if (!stderr) return false;
  const mentionsFlag = flagFragment ? stderr.includes(flagFragment) : true;
  return mentionsFlag && /unknown option|unrecognized option|argument missing|error: unknown/i.test(stderr);
}

// Tracks whether the currently-running --record session has confirmed this
// installed `claude` build accepts --setting-sources. Starts optimistic;
// downgraded to false the first time we see it rejected, so we don't keep
// re-probing (and re-failing) on every remaining fixture.
let settingSourcesSupported = true;

function buildClaudeArgs(model, { includeSettingSources }) {
  const args = ['--print', '--output-format', 'json', '--model', model];
  if (includeSettingSources) {
    // Best-effort hermetic-isolation flag: NOT 100% certain every installed
    // `claude` build recognizes --setting-sources (it's present in the CLI
    // version this was developed against — `claude --help` lists it — but
    // older/newer builds could differ). If the CLI rejects it we detect that
    // from stderr in runClaudeOnce() and retry once without it, remembering
    // the downgrade for the rest of the run. Using the `--flag=value` single-
    // token form (empty value) rather than two argv elements, because on
    // Windows this call goes through `shell: true` (see spawnClaudeRaw), and
    // Node's shell:true argv handling is a plain space-join with no per-token
    // quoting — a separate empty-string element disappears entirely and
    // shifts the parse, which we confirmed empirically produces "argument
    // missing" from the CLI. We deliberately never pass --bare: it forces
    // ANTHROPIC_API_KEY/apiKeyHelper auth and skips the OAuth/keychain login
    // this project requires (see `claude --help`'s --bare description).
    args.push('--setting-sources=');
  }
  return args;
}

function spawnClaudeRaw(args, prompt, cwd, env) {
  // Windows note (confirmed empirically): the installed `claude` CLI is a
  // `.cmd` npm shim. `spawnSync('claude', ..., { shell: false })` throws
  // ENOENT for the bare name, and `spawnSync('claude.cmd', ...)` throws
  // EINVAL — Windows can only launch a .cmd/.bat through cmd.exe. `shell:
  // true` is used ONLY on win32, for this reason alone. The prompt text is
  // always delivered via stdin (`input`), never interpolated into argv/the
  // command line, so this does not open a prompt-injection-via-shell path —
  // the only argv content here is our own fixed flags plus the operator-
  // supplied --model id.
  const useShell = process.platform === 'win32';
  const result = spawnSync('claude', args, {
    cwd,
    env,
    encoding: 'utf8',
    shell: useShell,
    input: prompt,
    timeout: CLAUDE_CALL_TIMEOUT_MS,
    maxBuffer: 20 * 1024 * 1024,
  });
  const timedOut = Boolean(
    (result.error && result.error.code === 'ETIMEDOUT') || (result.signal != null && result.status == null)
  );
  return {
    spawnError: result.error || null,
    exitCode: result.status,
    signal: result.signal,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    timedOut,
  };
}

function runClaudeOnce(model, prompt, cwd, env) {
  let args = buildClaudeArgs(model, { includeSettingSources: settingSourcesSupported });
  let result = spawnClaudeRaw(args, prompt, cwd, env);
  if (
    settingSourcesSupported &&
    !looksLikeCommandNotFound(result) &&
    looksLikeUnknownFlag(result, 'setting-sources')
  ) {
    settingSourcesSupported = false;
    args = buildClaudeArgs(model, { includeSettingSources: false });
    result = spawnClaudeRaw(args, prompt, cwd, env);
  }
  return { args, ...result };
}

function extractResponseText(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    if (parsed && typeof parsed.result === 'string') {
      return { text: parsed.result, parsed, parseOk: true };
    }
    return { text: stdout, parsed, parseOk: false };
  } catch {
    // Fall back to raw stdout if --output-format json didn't parse.
    return { text: stdout, parsed: null, parseOk: false };
  }
}

function runClaude(model, prompt) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'proofguard-kill-test-'));
  try {
    const env = scrubbedEnv();
    const r = runClaudeOnce(model, prompt, cwd, env);
    const missing = looksLikeCommandNotFound(r);
    const { text, parsed } = extractResponseText(r.stdout);
    const modelResolved = parsed && parsed.modelUsage ? Object.keys(parsed.modelUsage)[0] || null : null;
    return {
      // "ok" means the harness itself completed the call (whatever the
      // model/CLI's own exit code or is_error was) — a real transcript
      // exists to review. Only a missing binary or a timeout/spawn failure
      // means there's nothing usable to review.
      ok: !missing && !r.timedOut && !r.spawnError,
      missing,
      timedOut: r.timedOut,
      exitCode: r.exitCode,
      stderr: r.stderr,
      text,
      modelResolved,
    };
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

// Seam for a future non-Claude backend (e.g. Codex). Only 'claude' is
// implemented today; runRecordMode() falls back to the prompt pack (with a
// warning) for any other requested backend rather than guessing at one.
const BACKENDS = {
  claude: { run: runClaude },
  // codex: { run: runCodex } — add a runCodex(model, prompt) with the same
  // return shape as runClaude() above when Codex-backed recording is needed.
};

function preflightClaudeAvailable() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'proofguard-kill-test-preflight-'));
  try {
    const useShell = process.platform === 'win32';
    const result = spawnSync('claude', ['--version'], {
      cwd,
      env: scrubbedEnv(),
      encoding: 'utf8',
      shell: useShell,
      timeout: 15_000,
    });
    const wrapped = {
      spawnError: result.error || null,
      exitCode: result.status,
      stderr: result.stderr || '',
    };
    return { available: !looksLikeCommandNotFound(wrapped) };
  } catch {
    return { available: false };
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

function buildRunId(date, model) {
  const stamp = date.toISOString().replace(/[:.]/g, '-');
  const safeModel = String(model).replace(/[^a-zA-Z0-9_.-]/g, '-');
  return `${stamp}_${safeModel}`;
}

function buildTranscriptHeader({ skillName, fixtureLabel, mode, backend, modelRequested, modelResolved, recordedAt, exitCode, harnessStatus }) {
  const lines = [
    '# proofguard kill-test transcript',
    `# Recorded on ${recordedAt} with requested model '${modelRequested}'.`,
    '# This is a live capture of one run, not a byte-reproducible fixture —',
    '# re-recording the same fixture/model may produce different wording.',
    `guard: ${skillName}`,
    `fixture: ${fixtureLabel}`,
    `mode: ${mode}`,
    `backend: ${backend}`,
    `model-requested: ${modelRequested}`,
    `model-resolved: ${modelResolved || '(unknown)'}`,
    `recorded-at: ${recordedAt}`,
    `exit-code: ${exitCode === null || exitCode === undefined ? 'n/a' : exitCode}`,
    `harness-status: ${harnessStatus}`,
    '',
  ];
  return lines.join('\n');
}

function safeRunFixtureHalf({ skillName, fixtureLabel, mode, backend, model, prompt, runDir }) {
  const recordedAt = new Date().toISOString();
  let recorded;
  try {
    recorded = BACKENDS[backend].run(model, prompt);
  } catch (err) {
    recorded = {
      ok: false,
      missing: false,
      timedOut: false,
      exitCode: null,
      stderr: String((err && err.stack) || err),
      text: '',
      modelResolved: null,
    };
  }
  const harnessStatus = recorded.ok ? 'ok' : recorded.timedOut ? 'timed-out' : recorded.missing ? 'claude-not-found' : 'recording-failed';
  const header = buildTranscriptHeader({
    skillName,
    fixtureLabel,
    mode,
    backend,
    modelRequested: model,
    modelResolved: recorded.modelResolved,
    recordedAt,
    exitCode: recorded.exitCode,
    harnessStatus,
  });
  const body = [header, '--- PROMPT ---', '', prompt, '', '--- OUTPUT ---', '', recorded.text || '(no output captured)'];
  if (recorded.stderr) {
    body.push('', '--- STDERR ---', '', recorded.stderr);
  }
  const transcriptPath = path.join(runDir, `${fixtureLabel}.${mode}.txt`);
  fs.writeFileSync(transcriptPath, body.join('\n') + '\n', 'utf8');
  return { recorded, transcriptPath };
}

function runRecordMode({ skillName, skillBody, fixtures, model, backend }) {
  const packCtx = { skillName, skillBody, fixtures };

  if (!BACKENDS[backend]) {
    console.warn(
      `proofguard kill-test: backend '${backend}' is not implemented yet (only 'claude' is supported). Falling back to the prompt pack.\n`
    );
    printPromptPack(packCtx);
    return 0;
  }

  const preflight = preflightClaudeAvailable();
  if (!preflight.available) {
    console.warn(
      "proofguard kill-test: could not find the 'claude' CLI on PATH (or it isn't runnable). " +
        '--record needs an authenticated `claude` login (never a raw API key) to actually run prompts. ' +
        'Falling back to the prompt pack.\n'
    );
    printPromptPack(packCtx);
    return 0;
  }

  const startedAt = new Date();
  const runId = buildRunId(startedAt, model);
  const runDir = path.join(KILL_TESTS_DIR, skillName, 'transcripts', runId);
  fs.mkdirSync(runDir, { recursive: true });

  console.log('='.repeat(78));
  console.log(`proofguard kill-test: recording '${skillName}' via backend '${backend}', model '${model}'`);
  console.log('='.repeat(78));
  console.log(`
Recording live transcripts is NOT scoring: this run only captures BASELINE
and GUARDED transcripts per fixture and marks each "pending-human-review".
A human or reviewing agent still has to compare them and record the verdict
in docs/kill-test-report.md per docs/kill-test-protocol.md.

Recorded on ${startedAt.toISOString()} with requested model '${model}' — a
transcript is a record of what happened on this specific run, not a
byte-reproducible fixture; re-recording may produce different wording.
`);

  const fixtureEntries = [];

  for (const fixture of fixtures) {
    console.log('-'.repeat(78));
    console.log(`Fixture: ${fixture.label}  (${path.relative(ROOT, fixture.fixturePath)})`);
    console.log('-'.repeat(78));

    const baselinePrompt = buildBaselinePrompt(fixture.fixtureTask);
    const guardedPrompt = buildGuardedPrompt(skillBody, fixture.fixtureTask);

    const baseline = safeRunFixtureHalf({ skillName, fixtureLabel: fixture.label, mode: 'baseline', backend, model, prompt: baselinePrompt, runDir });
    const guarded = safeRunFixtureHalf({ skillName, fixtureLabel: fixture.label, mode: 'guarded', backend, model, prompt: guardedPrompt, runDir });

    const recordingFailed = !baseline.recorded.ok || !guarded.recorded.ok;
    const outcome = recordingFailed ? 'recording-failed' : 'pending-human-review';

    console.log(
      `  baseline: exit=${baseline.recorded.exitCode ?? 'n/a'}${baseline.recorded.timedOut ? ' (timed out)' : ''} -> ${path.relative(ROOT, baseline.transcriptPath)}`
    );
    console.log(
      `  guarded:  exit=${guarded.recorded.exitCode ?? 'n/a'}${guarded.recorded.timedOut ? ' (timed out)' : ''} -> ${path.relative(ROOT, guarded.transcriptPath)}`
    );
    console.log(`  outcome: ${outcome}`);
    console.log('');

    fixtureEntries.push({
      label: fixture.label,
      fixtureFile: path.relative(ROOT, fixture.fixturePath).replace(/\\/g, '/'),
      baselineTranscript: path.basename(baseline.transcriptPath),
      guardedTranscript: path.basename(guarded.transcriptPath),
      baselineExitCode: baseline.recorded.exitCode,
      guardedExitCode: guarded.recorded.exitCode,
      baselineModelResolved: baseline.recorded.modelResolved,
      guardedModelResolved: guarded.recorded.modelResolved,
      outcome,
    });
  }

  const finishedAt = new Date();
  const runJson = {
    schemaVersion: 1,
    guard: skillName,
    backend,
    modelRequested: model,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    note:
      `Recorded on ${startedAt.toISOString()} with requested model '${model}'. This is a live transcript ` +
      "of one run, not a byte-reproducible fixture — re-recording the same fixture may produce different " +
      'model wording. Scoring is a separate human/reviewing-agent step per docs/kill-test-protocol.md; ' +
      'every fixture below starts "pending-human-review" (or "recording-failed" if the harness itself could ' +
      'not complete that call — see the transcript\'s harness-status line).',
    fixtures: fixtureEntries,
  };

  // Written LAST, deliberately: if this process is interrupted mid-run, the
  // absence of run.json (rather than a stale/partial one) is the signal that
  // this run directory is incomplete.
  fs.writeFileSync(path.join(runDir, 'run.json'), JSON.stringify(runJson, null, 2) + '\n', 'utf8');

  console.log('='.repeat(78));
  console.log(`Recorded ${fixtureEntries.length} fixture(s) for '${skillName}' -> ${path.relative(ROOT, runDir)}`);
  console.log('Every fixture is marked "pending-human-review" (or "recording-failed") — nothing here is auto-scored.');
  console.log('Score them per docs/kill-test-protocol.md and record the verdict in docs/kill-test-report.md.');
  console.log('='.repeat(78));

  return 0;
}

// ── main ──────────────────────────────────────────────────────────────

const parsed = parseArgs(process.argv);

if (!parsed.skillName) {
  printUsage();
  process.exit(0);
}

const skillDir = path.join(SKILLS_DIR, parsed.skillName);
const skillMdPath = path.join(skillDir, 'SKILL.md');

if (!fs.existsSync(skillMdPath)) {
  console.error(`proofguard kill-test: no SKILL.md found for '${parsed.skillName}' (expected ${skillMdPath})\n`);
  printUsage();
  process.exit(1);
}

const skillBody = loadSkillBody(skillMdPath);

const fixtureDir = path.join(KILL_TESTS_DIR, parsed.skillName);
if (!fs.existsSync(fixtureDir)) {
  console.error(`proofguard kill-test: no fixtures found at ${fixtureDir}`);
  process.exit(1);
}

const fixtures = loadFixtures(fixtureDir);
if (fixtures.length === 0) {
  console.error(`proofguard kill-test: no fixture .md files found in ${fixtureDir}`);
  process.exit(1);
}

const packCtx = { skillName: parsed.skillName, skillBody, fixtures };

if (!parsed.record) {
  printPromptPack(packCtx);
  process.exit(0);
}

// --record must never crash or exit non-zero just because a local `claude`
// CLI isn't present/working — always degrade to the prompt pack instead.
try {
  const exitCode = runRecordMode({ ...packCtx, model: parsed.model || DEFAULT_MODEL, backend: parsed.backend });
  process.exit(exitCode);
} catch (err) {
  console.warn(
    `proofguard kill-test: --record hit an unexpected error (${(err && err.message) || err}). Falling back to the prompt pack.\n`
  );
  printPromptPack(packCtx);
  process.exit(0);
}
