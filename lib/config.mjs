// proofguard: .proofguard.json loader + waiver engine.
//
// Mirrors the skills' PASS / FIX-REQUIRED / WAIVED model:
//   - opt a check DOWN     → checks.<name>.block = false  (warn instead of block)
//   - turn a check OFF     → checks.<name>.enabled = false
//   - waive a finding      → an `allow` entry keyed by rule (+ optional path/match)
//                            with a REQUIRED, non-empty reason
// A waiver with an empty/missing reason is ignored — you cannot silently
// blanket-disable a finding, matching docs/guard-noise-policy.md.

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_CONFIG = {
  checks: {
    'scan-secrets': { enabled: true, block: true },
    'check-diff': { enabled: true, block: false, maxChangedLines: 400 },
    // Opt-in (off by default): check-deps makes network calls; check-docs is
    // grep-based and higher-FP. They run when invoked directly, and in the
    // umbrella `check` only when enabled here.
    'check-deps': { enabled: false, block: false },
    'check-docs': { enabled: false, block: false },
    // check-migration: greppable destructive/blocking DDL on migration files
    // only. check-commit: message hygiene + commit-size. Both opt-in — off in
    // the umbrella by default, run when invoked directly.
    'check-migration': { enabled: false, block: false },
    'check-commit': {
      enabled: false,
      block: false,
      maxSubjectLength: 72,
      maxCommitLines: 400,
      requireTicket: false,
      requireConventional: false,
    },
  },
  allow: [],
  ignorePaths: [],
};

export function loadConfig(cwd = process.cwd()) {
  const p = path.join(cwd, '.proofguard.json');
  if (!fs.existsSync(p)) return structuredClone(DEFAULT_CONFIG);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    const e = new Error(`.proofguard.json is not valid JSON: ${err.message}`);
    e.isConfigError = true;
    throw e;
  }
  return mergeConfig(structuredClone(DEFAULT_CONFIG), parsed);
}

function mergeConfig(base, override) {
  const merged = { ...base, ...override };
  merged.checks = { ...base.checks };
  for (const [name, cfg] of Object.entries(override.checks || {})) {
    merged.checks[name] = { ...(base.checks[name] || {}), ...cfg };
  }
  merged.allow = Array.isArray(override.allow) ? override.allow : base.allow;
  merged.ignorePaths = Array.isArray(override.ignorePaths)
    ? override.ignorePaths
    : base.ignorePaths;
  return merged;
}

export function checkSettings(name, config) {
  return config.checks?.[name] || { enabled: false, block: false };
}

/** Minimal glob → RegExp: supports **, *, ? and literal path separators. */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        // ** matches across directory separators
        re += '.*';
        i++;
        if (glob[i + 1] === '/') i++; // consume trailing slash of **/
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
  }
  return new RegExp('^' + re + '$');
}

export function isPathIgnored(file, config) {
  const normalized = file.split(path.sep).join('/');
  return (config.ignorePaths || []).some((g) => globToRegExp(g).test(normalized));
}

/**
 * Return the matching waiver for a finding, or null. A finding is
 * { rule, file, match }. A waiver matches when rule matches (or '*'), the
 * optional path glob matches the file, the optional match string equals the
 * finding value — and the waiver carries a non-empty reason.
 */
export function findWaiver(finding, config) {
  const normalized = (finding.file || '').split(path.sep).join('/');
  for (const w of config.allow || []) {
    if (!w || typeof w.reason !== 'string' || w.reason.trim() === '') continue;
    const ruleOk = w.rule === '*' || w.rule === finding.rule;
    if (!ruleOk) continue;
    if (w.path && !globToRegExp(w.path).test(normalized)) continue;
    if (w.match && w.match !== finding.match) continue;
    return w;
  }
  return null;
}
