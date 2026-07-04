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
  getAddedFiles,
  getChangedFiles,
  numstat,
  readFilesAsAdded,
} from './diff.mjs';
import { checkSettings, isPathIgnored, findWaiver } from './config.mjs';
import path from 'node:path';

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

export const CHECK_RUNNERS = {
  'scan-secrets': scanSecrets,
  'check-diff': checkDiff,
};
