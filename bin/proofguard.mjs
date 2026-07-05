#!/usr/bin/env node
// proofguard CLI — deterministic, zero-dependency enforcement of the
// mechanizable half of proofguard's guards. No LLM, no API key, no network
// (secret + diff checks). Fail-open by construction: an internal error in any
// check skips that check with a warning and can never raise a blocking exit.
//
// Exit codes:
//   0  pass (warnings may exist)
//   1  block — at least one unwaived BLOCK-tier finding
//   2  tool/usage error (bad flag, malformed config) — distinct so CI can tell
//      "proofguard broke" apart from "proofguard found something"

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECK_RUNNERS } from '../lib/checks.mjs';
import { loadConfig, checkSettings } from '../lib/config.mjs';
import { isGitRepo } from '../lib/diff.mjs';
import {
  buildResult,
  formatHuman,
  formatJson,
  emitGithubAnnotations,
} from '../lib/output.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function version() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

const CHECK_TO_GUARD = {
  'scan-secrets': 'no-secret-leak-guard',
  'check-diff': 'clean-diff-guard',
  'check-deps': 'dep-verify-guard',
  'check-docs': 'docs-drift-guard',
  'check-migration': 'migration-safety-guard',
  'check-commit': 'commit-hygiene-guard',
};
const ALL_CHECKS = ['scan-secrets', 'check-diff', 'check-deps', 'check-docs', 'check-migration', 'check-commit'];
const DEFAULT_ON = new Set(['scan-secrets', 'check-diff']);
const VALID_COMMANDS = new Set([...ALL_CHECKS, 'check']);

function printHelp() {
  console.log(`proofguard ${version()} — deterministic guard enforcement (zero-dep, no API key)

Usage:
  proofguard <command> [source] [options]

Commands:
  scan-secrets     Block secret values / secret-shaped files in the change
  check-diff       Warn on formatter reflow, leftover debug code, oversized diffs
  check-deps       Warn on added deps that don't exist on the registry (opt-in; network)
  check-docs       Warn on removed public tokens still present in live docs (opt-in)
  check-migration  Warn on destructive/blocking DDL in added migration-file lines (opt-in)
  check-commit     Warn on commit subject length/emptiness, oversized commits (opt-in)
  check            Run all ENABLED checks and aggregate (the umbrella gate)
  install-hook     Install a git pre-commit hook that runs proofguard
  help, version

  (check-deps, check-docs, check-migration, and check-commit are off by default
   in the umbrella; they run when invoked directly, or in the 'check' umbrella
   when enabled in .proofguard.json.)

Source (default: --staged):
  --staged                 the staged diff (git diff --cached) — pre-commit surface
  --working                working tree vs HEAD
  --range <base>...<head>  a commit range (PR/CI); also --base <x> --head <y>
  --files <a> <b> ...      explicit file paths (scans full content)

Options:
  --json                 machine-readable output (secret values are redacted)
  --quiet                show blocking findings only
  --strict               treat skipped checks (e.g. no git) as errors (default: fail-open)
  --message-file <path>  check-commit: read the commit message from this file
                         (how a git commit-msg hook passes .git/COMMIT_EDITMSG)
  -h, --help             this help
`);
}

function parseArgs(argv) {
  const opts = {
    source: { mode: 'staged' },
    json: false,
    quiet: false,
    strict: process.env.PROOFGUARD_STRICT === '1',
    files: [],
    messageFile: null,
  };
  let base = null;
  let head = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--staged': opts.source = { mode: 'staged' }; break;
      case '--working': opts.source = { mode: 'working' }; break;
      case '--range': {
        const spec = argv[++i];
        if (!spec) throw usageError('--range requires <base>...<head>');
        const parts = spec.split(/\.\.\.?/);
        const src = parts.length === 2
          ? { mode: 'range', base: parts[0], head: parts[1] }
          : { mode: 'range', base: spec, head: 'HEAD' };
        assertSafeRev(src.base);
        assertSafeRev(src.head);
        opts.source = src;
        break;
      }
      case '--base': base = argv[++i]; break;
      case '--head': head = argv[++i]; break;
      case '--files':
        opts.source = { mode: 'files', files: [] };
        while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
          opts.source.files.push(argv[++i]);
        }
        break;
      case '--message-file': {
        const p = argv[++i];
        if (!p) throw usageError('--message-file requires <path>');
        opts.messageFile = p;
        break;
      }
      case '--json': opts.json = true; break;
      case '--quiet': opts.quiet = true; break;
      case '--strict': opts.strict = true; break;
      case '-h':
      case '--help': opts.help = true; break;
      default:
        if (a.startsWith('--')) throw usageError(`unknown option: ${a}`);
        // bare positional after a command → treat as a file path
        if (opts.source.mode !== 'files') opts.source = { mode: 'files', files: [] };
        opts.source.files.push(a);
    }
  }
  if (base || head) {
    assertSafeRev(base || 'HEAD');
    assertSafeRev(head || 'HEAD');
    opts.source = { mode: 'range', base: base || 'HEAD', head: head || 'HEAD' };
  }
  return opts;
}

// A git revision that begins with '-' would be interpreted by git as an option,
// not a rev — e.g. `--base "--output=x"` reaches `git log`/`git diff` as an
// option and can create/truncate a file. Refs never legitimately start with a
// dash, so reject it as a usage error (exit 2) before any git call. `--` can't
// terminate a `a..b` range spec, so validation (not a separator) is the fix.
function assertSafeRev(rev) {
  if (typeof rev === 'string' && rev.startsWith('-')) {
    throw usageError(`invalid revision '${rev}' (must not start with '-')`);
  }
}

function usageError(msg) {
  const e = new Error(msg);
  e.isUsage = true;
  return e;
}

function installHook(opts) {
  const cwd = process.cwd();
  if (!isGitRepo(cwd)) {
    console.error('proofguard install-hook: not inside a git repository');
    return 2;
  }
  const hookDir = path.join(cwd, '.git', 'hooks');
  const hookPath = path.join(hookDir, 'pre-commit');
  const binAbs = __filename.split(path.sep).join('/');
  const cmd = opts.source.mode === 'files' ? 'check' : 'scan-secrets';
  const script = `#!/bin/sh
# proofguard pre-commit hook (installed by 'proofguard install-hook')
# Blocks a commit when a secret value is staged. Fail-open: a proofguard tool
# error (exit 2) never blocks your commit.
if command -v proofguard >/dev/null 2>&1; then
  proofguard ${cmd} --staged
else
  node "${binAbs}" ${cmd} --staged
fi
code=$?
[ "$code" = "2" ] && exit 0
exit $code
`;
  if (fs.existsSync(hookPath)) {
    const existing = fs.readFileSync(hookPath, 'utf8');
    if (!existing.includes('proofguard pre-commit hook')) {
      console.error(
        `proofguard install-hook: ${path.relative(cwd, hookPath)} already exists and is not a proofguard hook.\n` +
        `Refusing to overwrite. Remove or merge it manually, then re-run.`
      );
      return 2;
    }
  }
  fs.mkdirSync(hookDir, { recursive: true });
  fs.writeFileSync(hookPath, script, { mode: 0o755 });
  try { fs.chmodSync(hookPath, 0o755); } catch { /* windows */ }
  console.log(`proofguard: installed pre-commit hook at ${path.relative(cwd, hookPath)}`);
  return 0;
}

async function runChecks(command, opts) {
  const cwd = process.cwd();
  const config = loadConfig(cwd);
  // --message-file is check-commit-specific; carried on `source` (like the
  // other mode-specific fields such as files/base/head) so CHECK_RUNNERS keeps
  // a uniform (source, config, cwd) signature. Other checks ignore it.
  if (opts.messageFile) opts.source = { ...opts.source, messageFile: opts.messageFile };
  const isUmbrella = command === 'check';
  const checks = isUmbrella ? ALL_CHECKS : [command];
  const ranChecks = [];
  let findings = [];

  for (const checkName of checks) {
    const settings = checkSettings(checkName, config);
    // The `enabled` flag gates participation in the umbrella `check`. A direct
    // single-check command is an explicit request and always runs.
    if (isUmbrella && settings.enabled === false) {
      // Announce disabling a DEFAULT-ON check so "the scanner was turned off"
      // is never invisible (.proofguard.json is trusted config — branch-protect
      // it / load from a trusted ref for CI on untrusted PRs; see
      // docs/blocking-mode.md). The opt-in checks (deps/docs) are off by design.
      if (DEFAULT_ON.has(checkName)) {
        console.error(`proofguard: NOTICE — check '${checkName}' is disabled by .proofguard.json`);
      }
      continue;
    }
    if (checkName === 'scan-secrets' && settings.block === false) {
      console.error(`proofguard: NOTICE — check 'scan-secrets' is set to warn-only (block:false) in .proofguard.json`);
    }
    try {
      const out = await CHECK_RUNNERS[checkName](opts.source, config, cwd);
      findings = findings.concat(out);
      ranChecks.push(checkName);
    } catch (err) {
      // Fail-open: an internal check failure is a warning, never a block.
      const msg = `proofguard: ${checkName} skipped (${err.message})`;
      if (opts.strict) {
        console.error(msg + ' [--strict]');
        const e = new Error(msg);
        e.exitCode = 2;
        throw e;
      }
      console.error(msg);
    }
  }

  const guardsRun = [...new Set(ranChecks.map((c) => CHECK_TO_GUARD[c]))];
  const result = buildResult({ source: opts.source, guardsRun, findings });

  if (opts.json) {
    console.log(formatJson(result));
  } else {
    console.log(formatHuman(result, { quiet: opts.quiet }));
    // GitHub annotations are a human/log presentation concern — never mix them
    // into --json stdout, which must stay pure machine output.
    if (process.env.GITHUB_ACTIONS === 'true') {
      const ann = emitGithubAnnotations(result);
      if (ann) console.log(ann);
    }
  }
  return result.exit;
}

async function main() {
  const [, , command, ...rest] = process.argv;

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }
  if (command === 'version' || command === '--version' || command === '-v') {
    console.log(version());
    return 0;
  }

  let opts;
  try {
    opts = parseArgs(rest);
  } catch (err) {
    console.error(`proofguard: ${err.message}`);
    return 2;
  }
  if (opts.help) { printHelp(); return 0; }

  if (command === 'install-hook') return installHook(opts);

  if (!VALID_COMMANDS.has(command)) {
    console.error(`proofguard: unknown command '${command}'. Try 'proofguard help'.`);
    return 2;
  }

  try {
    return await runChecks(command, opts);
  } catch (err) {
    if (err.exitCode) return err.exitCode;
    if (err.isConfigError) {
      console.error(`proofguard: ${err.message}`);
      return 2;
    }
    console.error(`proofguard: unexpected error — ${err.message}`);
    return 2;
  }
}

main().then((code) => process.exit(code));
