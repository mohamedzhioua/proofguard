// proofguard: output formatting.
//
// Emits the SAME footer the advisory skills emit, so a human or agent reads one
// vocabulary regardless of whether a finding came from the skill or the CLI:
//   proofguard:<guard> — <PASS|FIX-REQUIRED|WAIVED(reason)> · Triggered · Fixed · Verified · Remaining gap
//
// Secret values are already redacted by lib/checks.mjs before they reach here,
// so --json is safe to persist in CI logs.

const GUARD_META = {
  'no-secret-leak-guard': {
    verifiedNoun: 'added lines/files scanned for secret values',
    remainingGap:
      'prompt-injection (Comment-and-Control) and read-then-expose intent are not deterministically checkable — the no-secret-leak-guard skill covers those',
  },
  'clean-diff-guard': {
    verifiedNoun: 'diff scanned for reflow, debug code, and size',
    remainingGap:
      'scope-vs-task and over-engineering need the request text — the clean-diff-guard skill covers those',
  },
  'dep-verify-guard': {
    verifiedNoun: 'added dependencies checked for registry existence',
    remainingGap:
      'typosquat/conflation naming and necessity need judgment — the dep-verify-guard skill covers those',
  },
  'docs-drift-guard': {
    verifiedNoun: 'removed public tokens grepped across live docs',
    remainingGap:
      'whether a doc hit describes the live surface vs a historical record needs judgment — the docs-drift-guard skill covers that',
  },
  'migration-safety-guard': {
    verifiedNoun: 'added lines in migration files scanned for destructive/blocking DDL',
    remainingGap:
      'missing-RLS and missing-down-migration need judgment — the migration-safety-guard skill covers those',
  },
  'commit-hygiene-guard': {
    verifiedNoun: 'commit message(s) and diff size checked',
    remainingGap:
      'whether the message actually explains the why, and whether the commit is one logical change, needs judgment — the commit-hygiene-guard skill covers that',
  },
};

/** Aggregate a guard's findings into a footer status + line. */
export function guardFooter(guard, findings) {
  const mine = findings.filter((f) => f.guard === guard);
  const blocking = mine.filter((f) => f.severity === 'block' && !f.waived);
  const warnings = mine.filter((f) => f.severity === 'warn' && !f.waived);
  const waived = mine.filter((f) => f.waived);
  const meta = GUARD_META[guard] || { verifiedNoun: 'change scanned', remainingGap: 'none' };

  let status;
  if (blocking.length > 0) {
    status = 'FIX-REQUIRED';
  } else if (waived.length > 0 && warnings.length === 0) {
    const reasons = [...new Set(waived.map((w) => w.waiverReason))].join('; ');
    status = `WAIVED(${reasons})`;
  } else {
    status = 'PASS';
  }

  const triggered =
    mine.length === 0
      ? 'nothing matched'
      : `${blocking.length} blocking, ${warnings.length} warning, ${waived.length} waived`;
  const remaining =
    blocking.length > 0
      ? `${blocking.length} finding(s) must be resolved; also: ${meta.remainingGap}`
      : meta.remainingGap;

  return {
    guard,
    status,
    blocking: blocking.length,
    warnings: warnings.length,
    waived: waived.length,
    line: `proofguard:${guard} — ${status} · Triggered: ${triggered} · Fixed: 0 (report-only) · Verified: ${meta.verifiedNoun} · Remaining gap: ${remaining}`,
  };
}

export function buildResult({ source, guardsRun, findings }) {
  const footers = guardsRun.map((g) => guardFooter(g, findings));
  const blocked = footers.some((f) => f.status === 'FIX-REQUIRED');
  return {
    version: 2,
    source,
    findings,
    guards: footers.map((f) => ({
      name: f.guard,
      status: f.status,
      blocking: f.blocking,
      warnings: f.warnings,
      waived: f.waived,
    })),
    footers,
    exit: blocked ? 1 : 0,
  };
}

function severityMark(sev) {
  return sev === 'block' ? '✖' : '⚠';
}

export function formatHuman(result, { quiet = false } = {}) {
  const lines = [];
  const shown = result.findings.filter((f) => !(quiet && f.severity === 'warn'));
  for (const f of shown) {
    const loc = f.line > 0 ? `${f.file}:${f.line}` : f.file;
    const waivedTag = f.waived ? ` [WAIVED: ${f.waiverReason}]` : '';
    lines.push(`  ${severityMark(f.severity)} ${loc}  ${f.rule} — ${f.message} (${f.match})${waivedTag}`);
  }
  if (shown.length === 0) lines.push('  (no findings)');
  lines.push('');
  for (const footer of result.footers) lines.push(footer.line);
  return lines.join('\n');
}

export function formatJson(result) {
  return JSON.stringify(
    {
      version: result.version,
      source: result.source,
      exit: result.exit,
      guards: result.guards,
      findings: result.findings.map((f) => ({
        guard: f.guard,
        check: f.check,
        rule: f.rule,
        severity: f.severity,
        file: f.file,
        line: f.line,
        message: f.message,
        match: f.match,
        waived: f.waived,
        waiverReason: f.waiverReason,
      })),
      footers: result.footers.map((f) => f.line),
    },
    null,
    2
  );
}

/** GitHub Actions workflow-command annotations (zero-dep). */
export function emitGithubAnnotations(result) {
  const out = [];
  for (const f of result.findings) {
    if (f.waived) continue;
    const level = f.severity === 'block' ? 'error' : 'warning';
    const loc = f.line > 0 ? `file=${f.file},line=${f.line}` : `file=${f.file}`;
    out.push(`::${level} ${loc},title=proofguard ${f.rule}::${f.message} (${f.match})`);
  }
  return out.join('\n');
}
