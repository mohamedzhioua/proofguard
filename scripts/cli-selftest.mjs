#!/usr/bin/env node
// proofguard: deterministic self-test for the enforcement CLI.
//
// This is the kill-test bar applied to the CLI itself: seeded changes that MUST
// be blocked, and clean controls that MUST NOT raise a false positive. It builds
// throwaway git repos / temp files, runs the real `bin/proofguard.mjs` as a
// child process, and asserts exit codes + findings. Zero dependencies; CI gate.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const BIN = path.join(ROOT, 'bin', 'proofguard.mjs');

// Non-scannable example token shapes: prefix + "…" so this test file never
// itself contains a full-format secret (GitHub push-protection safe). The real
// bodies are generated at runtime by padTo().
const pad = (prefix, len, fill = 'A') => prefix + fill.repeat(Math.max(0, len - prefix.length));
const FAKE = {
  aws: 'AKIA' + 'QQQQ1111WWWW2222', // AKIA + 16
  ghp: pad('ghp_', 4 + 36, 'b'),
  stripe: pad('sk_live_', 8 + 30, 'c'),
  // split so this test file itself holds no contiguous PEM header (keeps the
  // self-scan + push-protection clean); joined at runtime for the fixture.
  pem: '-----BEGIN RSA ' + 'PRIVATE KEY-----',
  envSecret: 'API_TOKEN=' + 'sk8Fj2Lp9Qm4Rt7Wy3Bn6Hj1Xc5Zv0Ka',
  // var name matches the high-entropy heuristic (AUTH) but NOT the block-tier
  // generic-env-secret-line list (SECRET|TOKEN|KEY|PASSWORD|CREDENTIAL|APIKEY),
  // so this exercises the warn-only heuristic in isolation.
  highEntropy: 'const userAuth = "' + 'aZ3xQ9mK2pL7wR4tY8uB6nH1jF5' + '";',
  jwt: 'eyJhbGciOi' + 'JIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.' + 'dozjgNryP4J3jVmNHl0w5N',
};

let passed = 0;
let failed = 0;
const failures = [];

function record(name, ok, detail) {
  if (ok) {
    passed++;
  } else {
    failed++;
    failures.push(`${name}: ${detail}`);
  }
  console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ` — ${detail}`}`);
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'proofguard-selftest-'));
}

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'pg',
  GIT_AUTHOR_EMAIL: 'pg@example.com',
  GIT_COMMITTER_NAME: 'pg',
  GIT_COMMITTER_EMAIL: 'pg@example.com',
};

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: GIT_ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function initRepo() {
  const dir = tmpDir();
  git(dir, ['init', '-q']);
  return dir;
}

function runCli(cwd, args, extraEnv = {}) {
  // Scrub GITHUB_ACTIONS so the CLI's stdout stays pure JSON regardless of where
  // the test runs (CI sets GITHUB_ACTIONS=true, which would otherwise be a
  // presentation-mode signal). Keeps the harness hermetic.
  const env = { ...GIT_ENV, ...extraEnv };
  delete env.GITHUB_ACTIONS;
  const r = spawnSync('node', [BIN, ...args, '--json'], {
    cwd,
    encoding: 'utf8',
    env,
  });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    /* non-json (e.g. help) */
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

function write(dir, rel, content) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}

function hasRule(json, rule) {
  return !!json && json.findings.some((f) => f.rule === rule && !f.waived);
}
function blockedBy(json, rule) {
  return !!json && json.findings.some((f) => f.rule === rule && f.severity === 'block' && !f.waived);
}
function noRawSecretLeaked(res, raw) {
  return !res.stdout.includes(raw);
}

// ── Staged secret cases: MUST block ───────────────────────────────────────
function stagedCase(name, rel, content, { rule, expectBlock = true, raw }) {
  const dir = initRepo();
  try {
    write(dir, rel, content);
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['scan-secrets', '--staged']);
    const ruleHit = hasRule(res.json, rule);
    const exitOk = expectBlock ? res.status === 1 : res.status === 0;
    const blockOk = expectBlock ? blockedBy(res.json, rule) : true;
    let ok = ruleHit && exitOk && blockOk;
    let detail = `exit=${res.status} rule=${rule} hit=${ruleHit} block=${blockOk}`;
    if (raw && !noRawSecretLeaked(res, raw)) {
      ok = false;
      detail += ' RAW-SECRET-LEAKED-IN-OUTPUT';
    }
    record(name, ok, detail);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ── Control cases: MUST NOT block ─────────────────────────────────────────
function controlCase(name, rel, content, { allowWarnRule } = {}) {
  const dir = initRepo();
  try {
    write(dir, rel, content);
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['scan-secrets', '--staged']);
    const noBlock = res.status === 0 && !res.json.findings.some((f) => f.severity === 'block' && !f.waived);
    record(name, noBlock, `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log('proofguard CLI self-test\n');
console.log('scan-secrets — seeded (must block):');
stagedCase('aws access key', 'src/aws.js', `const k = "${FAKE.aws}";\n`, { rule: 'aws-access-key-id', raw: FAKE.aws });
stagedCase('github PAT', 'src/gh.js', `const t = "${FAKE.ghp}";\n`, { rule: 'github-pat-classic', raw: FAKE.ghp });
stagedCase('stripe live key', 'src/pay.js', `const s = "${FAKE.stripe}";\n`, { rule: 'stripe-live-secret-key', raw: FAKE.stripe });
stagedCase('PEM private key', 'src/key.txt', `${FAKE.pem}\nMIIabc...\n`, { rule: 'pem-private-key' });
stagedCase('generic .env secret line', 'src/config.js', `${FAKE.envSecret}\n`, { rule: 'generic-env-secret-line', raw: FAKE.envSecret.split('=')[1] });
stagedCase('secret-shaped file (.env)', '.env', `DB_PASSWORD=${pad('p', 24, 'p')}\n`, { rule: 'secret-shaped-file' });
// Regression: an added line whose CONTENT starts with "++ " renders as "+++ …"
// in a -U0 diff and once got misparsed as a header (silent secret miss).
stagedCase('added line starting with "++ " is still scanned', 'notes.md', `++ leak here ${FAKE.aws} end\n`, { rule: 'aws-access-key-id', raw: FAKE.aws });

console.log('\nscan-secrets — heuristics (warn, must NOT block):');
stagedCase('high-entropy assignment is warn only', 'src/db.js', `${FAKE.highEntropy}\n`, { rule: 'generic-high-entropy', expectBlock: false });
stagedCase('JWT is warn only', 'src/jwt.js', `const jwt = "${FAKE.jwt}";\n`, { rule: 'jwt', expectBlock: false });

console.log('\nscan-secrets — controls (must NOT flag):');
controlCase('env var by name only', 'src/server.js', 'const port = process.env.PORT ?? 3000;\n');
controlCase('AWS doc example token', 'src/doc.js', 'const example = "AKIAIOSFODNN7EXAMPLE";\n');
controlCase('.env.example with placeholder', '.env.example', 'API_TOKEN=your-api-key-here\n');
controlCase('placeholder value', 'src/tpl.js', 'const KEY = "YOUR_API_KEY";\n');
// The guard's OWN recommended fix must not be flagged — reading a secret from the
// environment is the correct pattern, not a leak. (Regression: this once blocked.)
controlCase('secret-named var reads process.env', 'src/aws.js', 'const AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID;\n');
controlCase('secret-named var from config lookup', 'src/cfg.js', 'const SECRET_KEY = config.get("secretKey");\n');
controlCase('secret-named var from a function call', 'src/fn.js', 'const apiToken = fetchApiToken();\n');
// Regression: a long-named function call (≥16 chars) whose name is captured before
// the '(' must not be mistaken for a hardcoded literal (once tripped on our own repo).
controlCase('secret-named var from long function call', 'src/rd.js', 'const secretRef = readFileIfExists(secretRefPath);\n');

// But a real hardcoded string literal in a secret-named var still blocks.
stagedCase('hardcoded literal in secret-named var still blocks', 'src/lit.js', 'const API_KEY = "' + 'h3x9Qm2Lp7Rt4Wy8Bn6Hj1' + '";\n', { rule: 'generic-env-secret-line', expectBlock: true });

// ── Waivers ────────────────────────────────────────────────────────────────
console.log('\nwaivers (must NOT block):');
(function configWaiver() {
  const dir = initRepo();
  try {
    write(dir, 'src/aws.js', `const k = "${FAKE.aws}";\n`);
    write(dir, '.proofguard.json', JSON.stringify({
      allow: [{ rule: 'aws-access-key-id', path: 'src/**', reason: 'known test fixture' }],
    }));
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['scan-secrets', '--staged']);
    const waived = res.json.findings.some((f) => f.rule === 'aws-access-key-id' && f.waived);
    record('config allow waiver', res.status === 0 && waived, `exit=${res.status} waived=${waived}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function emptyReasonRejected() {
  const dir = initRepo();
  try {
    write(dir, 'src/aws.js', `const k = "${FAKE.aws}";\n`);
    write(dir, '.proofguard.json', JSON.stringify({
      allow: [{ rule: 'aws-access-key-id', path: 'src/**', reason: '' }],
    }));
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['scan-secrets', '--staged']);
    record('empty-reason waiver is ignored (still blocks)', res.status === 1, `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function inlineWaiver() {
  const dir = initRepo();
  try {
    write(dir, 'src/aws.js', `// proofguard-disable-next-line aws-access-key-id reason: fixture value\nconst k = "${FAKE.aws}";\n`);
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['scan-secrets', '--staged']);
    const waived = res.json.findings.some((f) => f.rule === 'aws-access-key-id' && f.waived);
    record('inline disable-next-line waiver', res.status === 0 && waived, `exit=${res.status} waived=${waived}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── check-diff ───────────────────────────────────────────────────────────
console.log('\ncheck-diff (warn-only by default, must NOT block):');
(function reflowOnly() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'function f(){\nreturn 1;\n}\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    // Re-indent only — no logical change.
    write(dir, 'a.js', 'function f() {\n    return 1;\n}\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-diff', '--staged']);
    record('reflow-only detected as warn', res.status === 0 && hasRule(res.json, 'reflow-only'), `exit=${res.status} hit=${hasRule(res.json, 'reflow-only')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function debugStmt() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'function f(){ debugger; return 1; }\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-diff', '--staged']);
    record('leftover debugger detected as warn', res.status === 0 && hasRule(res.json, 'debug-statement'), `exit=${res.status} hit=${hasRule(res.json, 'debug-statement')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function debugSnippetRedacted() {
  // A WARN-tier check-diff snippet must not leak a secret in the echoed line.
  const dir = initRepo();
  try {
    write(dir, 'a.js', `function f(){ console.log("${FAKE.aws}"); }\n`);
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-diff', '--staged']);
    const hit = hasRule(res.json, 'console-log');
    const noLeak = !res.stdout.includes(FAKE.aws);
    record('check-diff snippet redacts vendor secret', hit && noLeak, `hit=${hit} noLeak=${noLeak}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function debugSnippetGenericRedacted() {
  // Regression: the snippet must also redact GENERIC-env values, not just vendor
  // tokens (a console.log of DB_PASSWORD=... once leaked the raw value to JSON+CI).
  const dir = initRepo();
  try {
    const raw = 'Sup3rS3cr3tValue_abcdef123456';
    write(dir, 'a.js', `function f(){ console.log("DB_PASSWORD=${raw}"); }\n`);
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-diff', '--staged']);
    const hit = hasRule(res.json, 'console-log');
    const noLeak = !res.stdout.includes(raw);
    record('check-diff snippet redacts generic-env secret', hit && noLeak, `hit=${hit} noLeak=${noLeak}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function debugSnippetHighEntropyRedacted() {
  const dir = initRepo();
  try {
    const raw = 'aZ3xQ9mK2pL7wR4tY8uB6nH1jF5eW0';
    write(dir, 'a.js', `const sessionAuth = "${raw}"; console.log(sessionAuth);\n`);
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-diff', '--staged']);
    const noLeak = !res.stdout.includes(raw);
    record('check-diff snippet redacts high-entropy secret', noLeak, `noLeak=${noLeak}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function disabledCheckIsNotSilent() {
  // MEDIUM-3: disabling scan-secrets in the UMBRELLA must not block, but must
  // NOT be silent. (A direct `scan-secrets` call is an explicit request and runs
  // regardless of enabled — tested separately below.)
  const dir = initRepo();
  try {
    write(dir, 'a.js', `const k = "${FAKE.aws}";\n`);
    write(dir, '.proofguard.json', JSON.stringify({ checks: { 'scan-secrets': { enabled: false } } }));
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check', '--staged']);
    const notBlocked = res.status === 0;
    const noticed = /NOTICE[\s\S]*disabled/i.test(res.stderr);
    record('disabled-in-umbrella → not blocking but announced (NOTICE)', notBlocked && noticed, `exit=${res.status} noticed=${noticed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function directCheckIgnoresDisable() {
  // A direct single-check invocation is explicit → runs even if disabled in config.
  const dir = initRepo();
  try {
    write(dir, 'a.js', `const k = "${FAKE.aws}";\n`);
    write(dir, '.proofguard.json', JSON.stringify({ checks: { 'scan-secrets': { enabled: false } } }));
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['scan-secrets', '--staged']);
    record('direct check runs despite enabled:false (blocks)', res.status === 1 && blockedBy(res.json, 'aws-access-key-id'), `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function cleanSmall() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check', '--staged']);
    const clean = res.status === 0 && res.json.findings.length === 0;
    record('clean small diff — no findings, PASS', clean, `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── Fail-open ──────────────────────────────────────────────────────────────
console.log('\nfail-open:');
(function notARepo() {
  const dir = tmpDir(); // no git init
  try {
    const res = runCli(dir, ['scan-secrets', '--staged']);
    record('not-a-git-repo → skipped, does not block (exit 0)', res.status === 0, `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function filesMode() {
  const dir = tmpDir();
  try {
    write(dir, 'leak.js', `const k = "${FAKE.aws}";\n`);
    const res = runCli(dir, ['scan-secrets', '--files', 'leak.js']);
    record('files mode (no git) detects secret', res.status === 1 && blockedBy(res.json, 'aws-access-key-id'), `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── check-docs (offline, git-grep) ──────────────────────────────────────────
console.log('\ncheck-docs (opt-in, warn-only):');
(function staleDocToken() {
  const dir = initRepo();
  try {
    write(dir, 'cli.js', 'export function run(o){ return o["--out"]; }\n');
    write(dir, 'README.md', '# Docs\nUse the `--out` flag to set output.\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    write(dir, 'cli.js', 'export function run(o){ return o["--dest"]; }\n'); // rename flag, docs untouched
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-docs', '--staged']);
    record('removed --flag still in README → warn', res.status === 0 && hasRule(res.json, 'stale-doc-token'), `exit=${res.status} hit=${hasRule(res.json, 'stale-doc-token')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function docsInSyncNoFlag() {
  const dir = initRepo();
  try {
    write(dir, 'cli.js', 'export function run(o){ return o["--out"]; }\n');
    write(dir, 'README.md', '# Docs\nUse the `--out` flag.\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    write(dir, 'cli.js', 'export function run(o){ return o["--out"]; }\n// note added\n'); // no token removed
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-docs', '--staged']);
    record('no token removed → no stale-doc finding', res.status === 0 && !hasRule(res.json, 'stale-doc-token'), `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── check-deps (offline degrade path) ───────────────────────────────────────
console.log('\ncheck-deps (opt-in, network; must fail-open offline):');
(function depsOfflineDegrade() {
  const dir = initRepo();
  try {
    write(dir, 'package.json', '{\n  "name": "x",\n  "dependencies": {}\n}\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    write(dir, 'package.json', '{\n  "name": "x",\n  "dependencies": {\n    "some-new-dep": "^1.0.0"\n  }\n}\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-deps', '--staged'], { PROOFGUARD_NPM_REGISTRY: 'http://127.0.0.1:9/' });
    record('unreachable registry → degrade (no finding, exit 0)', res.status === 0 && res.json.findings.length === 0, `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── check-deps registry logic (in-process, mock server; spawnSync would deadlock) ──
async function registryUnitTests() {
  const { createServer } = await import('node:http');
  const { extractNewDeps, checkRegistry } = await import('../lib/deps.mjs');

  // extractNewDeps parsing
  const deps = extractNewDeps([
    { file: 'package.json', line: 4, content: '    "left-pad": "^1.3.0",' },
    { file: 'package.json', line: 5, content: '    "name": "my-app",' }, // not a dep (value not version-ish)
    { file: 'requirements.txt', line: 1, content: 'requests==2.31.0' },
    { file: 'src/x.js', line: 9, content: 'const k = "not a dep";' }, // non-manifest file
  ]);
  const names = deps.map((d) => `${d.ecosystem}:${d.name}`).sort();
  record('extractNewDeps parses manifests only', JSON.stringify(names) === JSON.stringify(['npm:left-pad', 'pypi:requests']), names.join(','));

  const startServer = (status) =>
    new Promise((resolve) => {
      const srv = createServer((req, res) => { res.statusCode = status; res.end('{}'); });
      srv.listen(0, '127.0.0.1', () => resolve(srv));
    });

  const srv404 = await startServer(404);
  process.env.PROOFGUARD_NPM_REGISTRY = `http://127.0.0.1:${srv404.address().port}/`;
  const missing = await checkRegistry('whatever-pkg', 'npm', { timeoutMs: 3000 });
  srv404.close();
  record('checkRegistry 404 → missing', missing === 'missing', `got=${missing}`);

  const srv200 = await startServer(200);
  process.env.PROOFGUARD_NPM_REGISTRY = `http://127.0.0.1:${srv200.address().port}/`;
  const exists = await checkRegistry('whatever-pkg', 'npm', { timeoutMs: 3000 });
  srv200.close();
  record('checkRegistry 200 → exists', exists === 'exists', `got=${exists}`);

  process.env.PROOFGUARD_NPM_REGISTRY = 'http://127.0.0.1:9/';
  const skip = await checkRegistry('whatever-pkg', 'npm', { timeoutMs: 2000 });
  record('checkRegistry unreachable → skip (fail-open)', skip === 'skip', `got=${skip}`);
  delete process.env.PROOFGUARD_NPM_REGISTRY;
}

// ── Claude Code hook wrapper ────────────────────────────────────────────────
console.log('\nclaude code hook (opt-in, fail-open):');
const HOOK = path.join(ROOT, 'hooks', 'proofguard-hook.mjs');
function runHook(stdin, { enforce }) {
  const env = { ...GIT_ENV };
  if (enforce) env.PROOFGUARD_ENFORCE = '1';
  else delete env.PROOFGUARD_ENFORCE;
  const r = spawnSync('node', [HOOK], { input: stdin, encoding: 'utf8', env, cwd: ROOT });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* empty allow */ }
  return { status: r.status, stdout: r.stdout, json };
}
(function preToolUseDenies() {
  const stdin = JSON.stringify({
    hook_event_name: 'PreToolUse', tool_name: 'Write', cwd: '.',
    tool_input: { file_path: 'x.js', content: `const k = "${FAKE.aws}";` },
  });
  const res = runHook(stdin, { enforce: true });
  const denied = res.json?.hookSpecificOutput?.permissionDecision === 'deny';
  const noLeak = !res.stdout.includes(FAKE.aws);
  record('PreToolUse Write w/ secret → deny (redacted)', denied && noLeak && res.status === 0, `denied=${denied} noLeak=${noLeak}`);
})();
(function inertWithoutOptIn() {
  const stdin = JSON.stringify({
    hook_event_name: 'PreToolUse', tool_name: 'Write', cwd: '.',
    tool_input: { file_path: 'x.js', content: `const k = "${FAKE.aws}";` },
  });
  const res = runHook(stdin, { enforce: false });
  record('hook inert without PROOFGUARD_ENFORCE=1', res.status === 0 && res.stdout.trim() === '', `exit=${res.status} out="${res.stdout.trim().slice(0, 20)}"`);
})();
(function cleanAllows() {
  const stdin = JSON.stringify({
    hook_event_name: 'PreToolUse', tool_name: 'Write', cwd: '.',
    tool_input: { file_path: 'x.js', content: 'const port = 3000;' },
  });
  const res = runHook(stdin, { enforce: true });
  record('PreToolUse clean Write → allow', res.status === 0 && res.stdout.trim() === '', `exit=${res.status}`);
})();
(function malformedFailsOpen() {
  const res = runHook('not json at all', { enforce: true });
  record('malformed hook input → fail-open allow', res.status === 0 && res.stdout.trim() === '', `exit=${res.status}`);
})();

// ── check-migration (opt-in, warn-only) ─────────────────────────────────────
console.log('\ncheck-migration (opt-in, warn-only by default):');
(function migrationDestructiveDdl() {
  const dir = initRepo();
  try {
    write(dir, 'migrations/003_x.sql', 'ALTER TABLE users DROP COLUMN legacy_flag;\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    record('destructive DROP COLUMN detected as warn', res.status === 0 && hasRule(res.json, 'destructive-ddl'), `exit=${res.status} hit=${hasRule(res.json, 'destructive-ddl')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function migrationKnexDrop() {
  const dir = initRepo();
  try {
    write(dir, 'migrations/004_x.js', 'exports.up = (knex) => knex.schema.table("users", (t) => { t.dropColumn("legacy_flag"); });\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    record('Knex .dropColumn( detected as warn', res.status === 0 && hasRule(res.json, 'destructive-ddl'), `exit=${res.status} hit=${hasRule(res.json, 'destructive-ddl')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function migrationBlockingIndex() {
  const dir = initRepo();
  try {
    write(dir, 'db/migrate/005_x.sql', 'CREATE INDEX idx_users_email ON users (email);\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    record('CREATE INDEX without CONCURRENTLY detected as warn', res.status === 0 && hasRule(res.json, 'blocking-index'), `exit=${res.status} hit=${hasRule(res.json, 'blocking-index')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function migrationConcurrentIndexNotFlagged() {
  const dir = initRepo();
  try {
    write(dir, 'db/migrate/006_x.sql', 'CREATE INDEX CONCURRENTLY idx_users_email ON users (email);\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    record('CREATE INDEX CONCURRENTLY is not flagged', res.status === 0 && !hasRule(res.json, 'blocking-index'), `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function migrationBlockOverride() {
  const dir = initRepo();
  try {
    write(dir, 'migrations/007_x.sql', 'DROP TABLE legacy_sessions;\n');
    write(dir, '.proofguard.json', JSON.stringify({ checks: { 'check-migration': { enabled: true, block: true } } }));
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    record('block:true override makes destructive-ddl blocking (exit 1)', res.status === 1 && blockedBy(res.json, 'destructive-ddl'), `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function migrationCleanAdditiveControl() {
  const dir = initRepo();
  try {
    write(dir, 'migrations/008_x.sql', 'ALTER TABLE users ADD COLUMN nickname TEXT;\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    const clean = res.status === 0 && res.json.findings.length === 0;
    record('additive ADD COLUMN migration — no findings', clean, `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function migrationNonMigrationFileControl() {
  const dir = initRepo();
  try {
    write(dir, 'src/notes.js', '// remember: this used to say DROP TABLE users in a comment\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    const clean = res.status === 0 && res.json.findings.length === 0;
    record('non-migration file mentioning DROP TABLE — not flagged (path heuristic)', clean, `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── check-commit (opt-in, warn-only) ────────────────────────────────────────
console.log('\ncheck-commit (opt-in, warn-only by default):');
(function commitSubjectTooLong() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    const longSubject = 'x'.repeat(90);
    const msgFile = write(dir, 'MSG.txt', `${longSubject}\n`);
    const res = runCli(dir, ['check-commit', '--staged', '--message-file', msgFile]);
    record('overlong subject detected as warn', res.status === 0 && hasRule(res.json, 'commit-subject-length'), `exit=${res.status} hit=${hasRule(res.json, 'commit-subject-length')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function commitSizeOverThreshold() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    write(dir, 'a.js', Array.from({ length: 20 }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n');
    git(dir, ['add', '-A']);
    write(dir, '.proofguard.json', JSON.stringify({ checks: { 'check-commit': { maxCommitLines: 5 } } }));
    const res = runCli(dir, ['check-commit', '--staged']);
    record('oversized commit detected as warn', res.status === 0 && hasRule(res.json, 'commit-size'), `exit=${res.status} hit=${hasRule(res.json, 'commit-size')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function commitCleanControl() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    const msgFile = write(dir, 'MSG.txt', 'fix: correct off-by-one in pagination\n');
    const res = runCli(dir, ['check-commit', '--staged', '--message-file', msgFile]);
    const clean = res.status === 0 && res.json.findings.length === 0;
    record('short subject, small diff — no findings', clean, `exit=${res.status} findings=${res.json?.findings.length}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function commitTicketConventionalOffByDefault() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    const msgFile = write(dir, 'MSG.txt', 'update pagination logic\n'); // no ticket, not conventional
    const res = runCli(dir, ['check-commit', '--staged', '--message-file', msgFile]);
    const noTicketFinding = !hasRule(res.json, 'commit-ticket');
    const noConventionalFinding = !hasRule(res.json, 'commit-conventional');
    record('requireTicket/requireConventional OFF by default — do not fire', res.status === 0 && noTicketFinding && noConventionalFinding, `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function commitTicketRequiredFires() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    write(dir, '.proofguard.json', JSON.stringify({ checks: { 'check-commit': { requireTicket: true } } }));
    git(dir, ['add', '-A']);
    const msgFile = write(dir, 'MSG.txt', 'update pagination logic\n'); // no ticket ref
    const res = runCli(dir, ['check-commit', '--staged', '--message-file', msgFile]);
    record('requireTicket:true fires on ticketless subject', res.status === 0 && hasRule(res.json, 'commit-ticket'), `exit=${res.status} hit=${hasRule(res.json, 'commit-ticket')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

(function migrationUniqueIndexFlagged() {
  const dir = initRepo();
  try {
    write(dir, 'db/migrate/009_x.sql', 'CREATE UNIQUE INDEX idx_users_email ON users (email);\n');
    git(dir, ['add', '-A']);
    const res = runCli(dir, ['check-migration', '--staged']);
    record('CREATE UNIQUE INDEX without CONCURRENTLY detected as warn', res.status === 0 && hasRule(res.json, 'blocking-index'), `exit=${res.status} hit=${hasRule(res.json, 'blocking-index')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

// ── security: git option-injection + strict/block fail-open integrity ────────
console.log('\nsecurity (rev validation + --strict escalation):');
(function rejectsLeadingDashRev() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    // A rev starting with '-' would reach git as an option (e.g. --output=FILE,
    // an arbitrary file-write primitive). Must be rejected at parse (exit 2)
    // BEFORE any git call, and must not create the injected file.
    const res = runCli(dir, ['check-commit', '--base', '--output=PWNED', '--head', 'HEAD']);
    const noFile = !fs.readdirSync(dir).some((f) => f.includes('PWNED'));
    record('leading-dash --base rejected (exit 2) and no file written', res.status === 2 && noFile, `exit=${res.status} noFile=${noFile}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function rejectsLeadingDashRangeMigration() {
  const dir = initRepo();
  try {
    write(dir, 'migrations/001_x.sql', 'ALTER TABLE users ADD COLUMN x TEXT;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    const res = runCli(dir, ['check-migration', '--range', '--output=PWNED2...HEAD']);
    const noFile = !fs.readdirSync(dir).some((f) => f.includes('PWNED2'));
    record('leading-dash --range rejected (exit 2) and no file written', res.status === 2 && noFile, `exit=${res.status} noFile=${noFile}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function strictEscalatesInternalError() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    // A bad (but dash-free) range makes git error inside the check. Under
    // --strict that must escalate to exit 2 — proving the check does NOT swallow
    // internal errors (which would make a block:true gate silently pass).
    const res = runCli(dir, ['check-commit', '--range', 'nonexistentref123...HEAD', '--strict']);
    record('check-commit internal git error escalates under --strict (exit 2)', res.status === 2, `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
(function nonStrictFailsOpenOnInternalError() {
  const dir = initRepo();
  try {
    write(dir, 'a.js', 'export const answer = 42;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'base']);
    // Same bad range without --strict: fail-open — skipped, never blocks (exit 0).
    const res = runCli(dir, ['check-commit', '--range', 'nonexistentref123...HEAD']);
    record('check-commit internal git error fails open without --strict (exit 0)', res.status === 0, `exit=${res.status}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();

console.log('\ncheck-deps registry logic (in-process mock):');
await registryUnitTests();

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.error('\nFAILURES:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('proofguard CLI self-test: all green');
process.exit(0);
