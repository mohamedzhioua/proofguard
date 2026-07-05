// proofguard: deterministic checks.
//
// scan-secrets  → guard no-secret-leak-guard (the mechanical VALUE-in-diff half;
//                 the prompt-injection half stays with the skill).
// check-diff    → guard clean-diff-guard (whitespace-reflow, leftover debug code,
//                 diff-size tripwire; scope-vs-task stays with the skill).
//
// Every finding is shaped:
//   { guard, check, rule, severity, file, line, message, match, waived, waiverReason }
// severity is 'block' or 'warn'. A pattern's block tier is downgraded to warn
// when the check's config sets block:false.

import {
  scanLine,
  matchHighEntropyAssignment,
  matchSecretFilename,
  redactFull,
  redactSecretsInText,
} from './secret-patterns.mjs';
import {
  getDiffText,
  parseAddedLines,
  parseRemovedLines,
  getAddedFiles,
  getChangedFiles,
  numstat,
  readFilesAsAdded,
  gitGrepFiles,
  runGit,
} from './diff.mjs';
import { extractNewDeps, checkDepsBatch, MAX_DEPS_PER_RUN } from './deps.mjs';
import { checkSettings, isPathIgnored, findWaiver } from './config.mjs';
import path from 'node:path';
import fs from 'node:fs';

const INLINE_WAIVER =
  /proofguard-disable-next-line\s+([A-Za-z0-9_*-]+)\s+reason:\s*(.+)$/;

function buildAddedMap(added) {
  const map = new Map();
  for (const a of added) {
    if (!map.has(a.file)) map.set(a.file, new Map());
    map.get(a.file).set(a.line, a.content);
  }
  return map;
}

/** Inline waiver on the line directly above (file, line) for this rule. */
function inlineWaiver(file, line, rule, addedMap) {
  const prev = addedMap.get(file)?.get(line - 1);
  if (!prev) return null;
  const m = INLINE_WAIVER.exec(prev);
  if (!m) return null;
  const [, waiveRule, reason] = m;
  if (reason.trim() === '') return null;
  if (waiveRule !== '*' && waiveRule !== rule) return null;
  return reason.trim();
}

function effectiveSeverity(tier, blockEnabled) {
  return tier === 'block' && blockEnabled ? 'block' : 'warn';
}

function applyWaivers(finding, config, addedMap) {
  const inline = inlineWaiver(finding.file, finding.line, finding.rule, addedMap);
  if (inline) return { ...finding, severity: 'warn', waived: true, waiverReason: inline };
  const w = findWaiver(finding, config);
  if (w) return { ...finding, severity: 'warn', waived: true, waiverReason: w.reason };
  return finding;
}

/** Collect added lines for the source (diff-based, or from disk for files mode). */
function collectAdded(source, cwd) {
  if (source.mode === 'files') return readFilesAsAdded(source.files, cwd);
  return parseAddedLines(getDiffText(source, cwd));
}

export function scanSecrets(source, config, cwd = process.cwd()) {
  const settings = checkSettings('scan-secrets', config);
  const blockEnabled = settings.block !== false;
  const added = collectAdded(source, cwd);
  const addedMap = buildAddedMap(added);
  let findings = [];

  for (const { file, line, content } of added) {
    if (isPathIgnored(file, config)) continue;

    for (const hit of scanLine(content)) {
      findings.push({
        guard: 'no-secret-leak-guard',
        check: 'scan-secrets',
        rule: hit.patternId,
        severity: effectiveSeverity(hit.tier, blockEnabled),
        file,
        line,
        message: `${hit.label} detected in an added line`,
        match: hit.redacted,
        rawMatch: hit.match,
        waived: false,
      });
    }

    const entropy = matchHighEntropyAssignment(content);
    if (entropy) {
      findings.push({
        guard: 'no-secret-leak-guard',
        check: 'scan-secrets',
        rule: 'generic-high-entropy',
        severity: 'warn', // heuristic → never blocks by default
        file,
        line,
        message: `High-entropy value assigned to secret-named variable '${entropy.name}'`,
        match: redactFull(entropy.value),
        rawMatch: entropy.value,
        waived: false,
      });
    }
  }

  // Newly-added secret-shaped files.
  let addedFiles = [];
  if (source.mode === 'files') {
    addedFiles = source.files;
  } else {
    try {
      addedFiles = getAddedFiles(source, cwd);
    } catch {
      addedFiles = [];
    }
  }
  for (const file of addedFiles) {
    if (isPathIgnored(file, config)) continue;
    const hit = matchSecretFilename(path.basename(file));
    if (hit) {
      findings.push({
        guard: 'no-secret-leak-guard',
        check: 'scan-secrets',
        rule: 'secret-shaped-file',
        severity: effectiveSeverity('block', blockEnabled),
        file,
        line: 0,
        message: `${hit.label} added to the change — move it out of the commit and gitignore it`,
        match: file,
        waived: false,
      });
    }
  }

  // rawMatch is used only for waiver matching; strip it before returning so a
  // real secret value never escapes into --json output.
  return findings.map((f) => {
    const matched = applyWaivers({ ...f, match: f.rawMatch ?? f.match }, config, addedMap);
    return {
      ...matched,
      match: f.match, // restore the redacted display value
      rawMatch: undefined,
    };
  });
}

const DEBUG_PATTERNS = [
  { rule: 'debug-statement', re: /(^|[^\w.])(debugger|breakpoint\(\)|pdb\.set_trace\(\))/ },
  { rule: 'console-log', re: /\bconsole\.(log|debug|dir)\s*\(/ },
];

export function checkDiff(source, config, cwd = process.cwd()) {
  const settings = checkSettings('check-diff', config);
  const blockEnabled = settings.block === true; // check-diff defaults to warn-only
  const maxChangedLines = settings.maxChangedLines ?? 400;
  const findings = [];

  let changed = [];
  try {
    changed = source.mode === 'files' ? source.files : getChangedFiles(source, cwd);
  } catch {
    changed = [];
  }

  // Whitespace-reflow-only files: churn under normal diff, ~0 under -w.
  if (source.mode !== 'files') {
    for (const file of changed) {
      if (isPathIgnored(file, config)) continue;
      let normal, ignoreWs;
      try {
        normal = numstat(source, file, false, cwd);
        ignoreWs = numstat(source, file, true, cwd);
      } catch {
        continue;
      }
      if (normal.binary) continue;
      const normalChurn = normal.added + normal.deleted;
      const wsChurn = ignoreWs.added + ignoreWs.deleted;
      if (normalChurn > 0 && wsChurn === 0) {
        findings.push({
          guard: 'clean-diff-guard',
          check: 'check-diff',
          rule: 'reflow-only',
          severity: blockEnabled ? 'block' : 'warn',
          file,
          line: 0,
          message: `${file} changed only in whitespace/formatting (${normalChurn} lines reflowed, 0 real changes) — likely a formatter sweep`,
          match: `${normalChurn} reflowed lines`,
          waived: false,
        });
      }
    }
  }

  // Leftover debug/dead code on added lines.
  const added = collectAdded(source, cwd);
  const addedMap = buildAddedMap(added);
  for (const { file, line, content } of added) {
    if (isPathIgnored(file, config)) continue;
    for (const { rule, re } of DEBUG_PATTERNS) {
      if (re.test(content)) {
        findings.push({
          guard: 'clean-diff-guard',
          check: 'check-diff',
          rule,
          severity: blockEnabled ? 'block' : 'warn',
          file,
          line,
          message:
            rule === 'debug-statement'
              ? `Leftover debug statement in an added line`
              : `Added console logging — confirm it is intentional, not leftover debug output`,
          // Redact any secret-shaped token in the echoed snippet so a WARN-tier
          // check can't leak a value the secret scanner would have redacted.
          match: redactSecretsInText(content.trim().slice(0, 80)),
          waived: false,
        });
        break;
      }
    }
  }

  // Diff-size tripwire (blunt; warn/configurable).
  if (source.mode !== 'files') {
    let total = 0;
    for (const file of changed) {
      if (isPathIgnored(file, config)) continue;
      try {
        const n = numstat(source, file, false, cwd);
        if (!n.binary) total += n.added + n.deleted;
      } catch {
        /* ignore */
      }
    }
    if (total > maxChangedLines) {
      findings.push({
        guard: 'clean-diff-guard',
        check: 'check-diff',
        rule: 'diff-size',
        severity: blockEnabled ? 'block' : 'warn',
        file: '(diff)',
        line: 0,
        message: `Diff touches ${total} lines (threshold ${maxChangedLines}) — confirm this is one logical change, not scope creep`,
        match: `${total} lines`,
        waived: false,
      });
    }
  }

  return findings.map((f) => applyWaivers(f, config, addedMap));
}

// ── check-deps (guard: dep-verify-guard) ─────────────────────────────────────
// Deterministic existence check: does each ADDED dependency actually exist on
// its registry? Network is optional and NEVER a raw API key; any failure
// degrades to skip (fail-open). The typosquat/necessity judgment stays with the
// dep-verify-guard skill. WARN tier by default (a network flake must not block).

export async function scanDeps(source, config, cwd = process.cwd()) {
  const settings = checkSettings('check-deps', config);
  const blockEnabled = settings.block === true; // default warn-only
  const added = collectAdded(source, cwd).filter((a) => !isPathIgnored(a.file, config));
  const addedMap = buildAddedMap(added);
  const deps = extractNewDeps(added);
  if (deps.length === 0) return [];

  const { results, skippedForCap } = await checkDepsBatch(deps);
  if (skippedForCap > 0) {
    // Never silently bound coverage — say what was dropped.
    console.error(
      `proofguard: NOTICE — check-deps checked the first ${MAX_DEPS_PER_RUN} of ${deps.length} added dependencies; ${skippedForCap} skipped (cap)`
    );
  }

  const findings = [];
  for (const { d, status } of results) {
    if (status !== 'missing') continue; // 'exists' passes; 'skip' is fail-open silence
    findings.push({
      guard: 'dep-verify-guard',
      check: 'check-deps',
      rule: 'dep-nonexistent',
      severity: blockEnabled ? 'block' : 'warn',
      file: d.file,
      line: d.line,
      message: `Dependency '${d.name}' was not found on the ${d.ecosystem} registry — possible hallucinated/typosquatted package`,
      match: d.name,
      waived: false,
    });
  }
  return findings.map((f) => applyWaivers(f, config, addedMap));
}

// ── check-docs (guard: docs-drift-guard) ─────────────────────────────────────
// Deterministic drift signal: a public token REMOVED in this change that still
// appears in a live doc. High-signal token shapes only (CLI flags, UNDERSCORED
// consts/env-vars) to keep false positives down; changed files and historical
// records (CHANGELOG, ADRs) are excluded. WARN tier. The "is this doc describing
// the live surface vs a historical record" judgment stays with the skill.

const DOC_PATHSPECS = [
  'README*',
  '*.md',
  'docs/',
  'examples/',
  ':(exclude)CHANGELOG*',
  ':(exclude)docs/adr/**',
  ':(exclude)**/RUN-*.md',
];
const REMOVED_TOKEN_PATTERNS = [
  /--[a-z][a-z0-9-]{2,}/g, // CLI flags: --out, --dry-run
  /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, // UNDERSCORED consts/env: MAX_RETRIES, DB_URL
];

export function checkDocs(source, config, cwd = process.cwd()) {
  if (source.mode === 'files') return []; // needs a diff to know what was removed
  let diffText;
  try {
    diffText = getDiffText(source, cwd);
  } catch {
    return []; // fail-open
  }
  const removed = parseRemovedLines(diffText);
  const addedText = parseAddedLines(diffText).map((a) => a.content).join('\n');

  const candidates = new Set();
  for (const { content } of removed) {
    for (const re of REMOVED_TOKEN_PATTERNS) {
      for (const m of content.matchAll(re)) candidates.add(m[0]);
    }
  }
  if (candidates.size === 0) return [];

  const changed = new Set(getChangedFilesSafe(source, cwd).map((f) => f.split('\\').join('/')));
  const findings = [];
  for (const token of candidates) {
    if (addedText.includes(token)) continue; // still present (renamed in place, not removed)
    let hits;
    try {
      hits = gitGrepFiles(token, DOC_PATHSPECS, cwd);
    } catch {
      continue;
    }
    const liveHits = hits.map((h) => h.split('\\').join('/')).filter((h) => !changed.has(h));
    if (liveHits.length === 0) continue;
    findings.push({
      guard: 'docs-drift-guard',
      check: 'check-docs',
      rule: 'stale-doc-token',
      severity: settingsBlock(config) ? 'block' : 'warn',
      file: liveHits[0],
      line: 0,
      message: `Removed token '${token}' still appears in ${liveHits.length} doc file(s): ${liveHits.slice(0, 5).join(', ')}`,
      match: token,
      waived: false,
    });
  }
  const addedMap = buildAddedMap(parseAddedLines(diffText));
  return findings.map((f) => applyWaivers(f, config, addedMap));
}

function settingsBlock(config) {
  return checkSettings('check-docs', config).block === true;
}
function getChangedFilesSafe(source, cwd) {
  try {
    return getChangedFiles(source, cwd);
  } catch {
    return [];
  }
}

// ── check-migration (guard: migration-safety-guard) ─────────────────────────
// Deterministic scan of ADDED lines in migration files ONLY (low-FP: path must
// look like a migration — path contains 'migrat', or the file ends in .sql).
// Flags destructive DDL and blocking (non-CONCURRENT) index creation. Missing
// RLS / missing down-migration need judgment and stay with the skill.

const MIGRATION_PATH_RE = /migrat/i;
function isMigrationFile(file) {
  return MIGRATION_PATH_RE.test(file) || /\.sql$/i.test(file);
}

const DESTRUCTIVE_DDL_RE = /\bDROP\s+(COLUMN|TABLE|CONSTRAINT)\b/i;
const KNEX_DROP_RE = /\.(dropColumn|dropTableIfExists|dropTable)\s*\(/;
const CREATE_INDEX_RE = /\bCREATE\s+(UNIQUE\s+)?INDEX\b/i;
const CREATE_INDEX_CONCURRENTLY_RE = /\bCREATE\s+(UNIQUE\s+)?INDEX\s+CONCURRENTLY\b/i;
// Knex's `.index(` can't emit CONCURRENTLY either, but flagging every `.index(`
// call would be high-FP (schema-builder chains, non-migration query builders).
// Scoped to raw SQL CREATE INDEX only, per the skill's judgment half.

// No blanket try/catch: an unexpected internal error propagates to runChecks,
// which owns fail-open (skip with a warning) vs. --strict (escalate to exit 2)
// uniformly for every check. Swallowing here would let a block:true gate pass
// silently on an internal error (e.g. a diff over runGit's maxBuffer) and would
// make --strict a no-op for this check.
export function checkMigration(source, config, cwd = process.cwd()) {
  const settings = checkSettings('check-migration', config);
  const blockEnabled = settings.block === true; // default warn-only
  const added = collectAdded(source, cwd).filter(
    (a) => !isPathIgnored(a.file, config) && isMigrationFile(a.file)
  );
  const addedMap = buildAddedMap(added);
  const findings = [];
  for (const { file, line, content } of added) {
    const destructive = DESTRUCTIVE_DDL_RE.exec(content) || KNEX_DROP_RE.exec(content);
    if (destructive) {
      findings.push({
        guard: 'migration-safety-guard',
        check: 'check-migration',
        rule: 'destructive-ddl',
        severity: blockEnabled ? 'block' : 'warn',
        file,
        line,
        message: `Destructive DDL ('${destructive[0].trim()}') drops data that a down-migration cannot restore`,
        match: content.trim().slice(0, 80),
        waived: false,
      });
    }
    if (CREATE_INDEX_RE.test(content) && !CREATE_INDEX_CONCURRENTLY_RE.test(content)) {
      findings.push({
        guard: 'migration-safety-guard',
        check: 'check-migration',
        rule: 'blocking-index',
        severity: blockEnabled ? 'block' : 'warn',
        file,
        line,
        message: 'CREATE INDEX without CONCURRENTLY locks writes on the table for the build duration — use CREATE INDEX CONCURRENTLY instead',
        match: content.trim().slice(0, 80),
        waived: false,
      });
    }
  }
  return findings.map((f) => applyWaivers(f, config, addedMap));
}

// ── check-commit (guard: commit-hygiene-guard) ───────────────────────────────
// Deterministic commit-message + commit-size hygiene. Message source: an
// explicit --message-file (commit-msg hook surface), a --range (checks each
// commit in the range), or HEAD (default). Findings use the '(commit)'
// sentinel for file since there is no diff line to point at.

function totalChangedLines(source, cwd) {
  let total = 0;
  const changed = getChangedFiles(source, cwd);
  for (const file of changed) {
    try {
      const n = numstat(source, file, false, cwd);
      if (!n.binary) total += n.added + n.deleted;
    } catch {
      /* ignore */
    }
  }
  return total;
}

function numstatForCommit(sha, cwd) {
  const out = runGit(['show', '--numstat', '--format=', sha], cwd);
  let total = 0;
  for (const line of out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [a, d] = line.split(/\t/);
    if (a === '-' || d === '-') continue; // binary
    total += (parseInt(a, 10) || 0) + (parseInt(d, 10) || 0);
  }
  return total;
}

function commitsInRange(base, head, cwd) {
  const out = runGit(['log', '--format=%H', `${base}..${head}`], cwd);
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).reverse();
}

function resolveCommits(source, cwd) {
  if (source.messageFile) {
    const message = fs.readFileSync(source.messageFile, 'utf8');
    const size = source.mode === 'files' ? 0 : totalChangedLines(source, cwd);
    return [{ message, size, sha: null }];
  }
  if (source.mode === 'range') {
    const shas = commitsInRange(source.base, source.head, cwd);
    return shas.map((sha) => ({
      message: runGit(['log', '-1', '--format=%B', sha], cwd),
      size: numstatForCommit(sha, cwd),
      sha,
    }));
  }
  if (source.mode === 'files') return []; // no commit context to check
  const message = runGit(['log', '-1', '--pretty=%B'], cwd);
  const size = totalChangedLines(source, cwd);
  return [{ message, size, sha: null }];
}

function commitFinding(rule, blockEnabled, message, match) {
  return {
    guard: 'commit-hygiene-guard',
    check: 'check-commit',
    rule,
    severity: blockEnabled ? 'block' : 'warn',
    file: '(commit)',
    line: 0,
    message,
    match,
    waived: false,
  };
}

const TICKET_RE = /(#\d+|\b[A-Z][A-Z0-9]+-\d+\b)/;
const CONVENTIONAL_RE = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(.+\))?!?: .+/;

function evaluateCommit({ message, size }, cfg) {
  const findings = [];
  const subject = (message.split(/\r?\n/)[0] || '').trim();

  if (subject === '') {
    findings.push(commitFinding('commit-subject-empty', cfg.blockEnabled, 'Commit subject is empty or whitespace-only', '(empty)'));
  } else if (subject.length > cfg.maxSubjectLength) {
    findings.push(commitFinding(
      'commit-subject-length',
      cfg.blockEnabled,
      `Commit subject is ${subject.length} characters (limit ${cfg.maxSubjectLength})`,
      subject.slice(0, 80)
    ));
  }

  if (size > cfg.maxCommitLines) {
    findings.push(commitFinding(
      'commit-size',
      cfg.blockEnabled,
      `Commit changes ${size} lines (threshold ${cfg.maxCommitLines}) — consider splitting into logical commits`,
      `${size} lines`
    ));
  }

  if (cfg.requireTicket && subject !== '' && !TICKET_RE.test(message)) {
    findings.push(commitFinding(
      'commit-ticket',
      cfg.blockEnabled,
      'Commit message has no ticket reference (e.g. #123 or ABC-123)',
      subject.slice(0, 80)
    ));
  }

  if (cfg.requireConventional && subject !== '' && !CONVENTIONAL_RE.test(subject)) {
    findings.push(commitFinding(
      'commit-conventional',
      cfg.blockEnabled,
      "Commit subject does not follow Conventional Commits format ('type: description')",
      subject.slice(0, 80)
    ));
  }

  return findings;
}

export function checkCommit(source, config, cwd = process.cwd()) {
  const settings = checkSettings('check-commit', config);
  const cfg = {
    blockEnabled: settings.block === true, // default warn-only
    maxSubjectLength: settings.maxSubjectLength ?? 72,
    maxCommitLines: settings.maxCommitLines ?? 400,
    requireTicket: settings.requireTicket === true,
    requireConventional: settings.requireConventional === true,
  };
  // No blanket try/catch — see checkMigration: runChecks owns fail-open vs. --strict.
  const commits = resolveCommits(source, cwd);
  const findings = commits.flatMap((c) => evaluateCommit(c, cfg));
  return findings.map((f) => applyWaivers(f, config, new Map()));
}

export const CHECK_RUNNERS = {
  'scan-secrets': scanSecrets,
  'check-diff': checkDiff,
  'check-deps': scanDeps,
  'check-docs': checkDocs,
  'check-migration': checkMigration,
  'check-commit': checkCommit,
};
