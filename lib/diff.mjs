// proofguard: git + unified-diff helpers.
//
// All git calls go through execFileSync with an argv array and shell:false, so
// quoting/escaping behaves identically on Windows and Linux (no shell involved).
// Every failure is surfaced as a thrown GitError; callers decide whether to
// fail-open (the CLI does).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export class GitError extends Error {}

/** Run `git <args>` in cwd; return trimmed stdout, or throw GitError. */
export function runGit(args, cwd = process.cwd()) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    throw new GitError(
      `git ${args.join(' ')} failed: ${err.stderr?.toString?.() || err.message}`
    );
  }
}

export function isGitRepo(cwd = process.cwd()) {
  try {
    return runGit(['rev-parse', '--is-inside-work-tree'], cwd).trim() === 'true';
  } catch {
    return false;
  }
}

/**
 * Build the `git diff` argv (minus the trailing `-- <file>`) for a source
 * selector. Uses -U0 so only changed lines appear (no context noise).
 */
function diffArgsFor(source, extra = []) {
  const base = ['diff', '--no-color', ...extra];
  switch (source.mode) {
    case 'staged':
      return [...base, '--cached'];
    case 'working':
      return [...base, 'HEAD'];
    case 'range':
      // base...head → symmetric-difference from the merge-base (PR semantics).
      return [...base, `${source.base}...${source.head}`];
    default:
      throw new GitError(`unsupported diff source mode: ${source.mode}`);
  }
}

/** Full unified diff text for the source (used to parse added lines). */
export function getDiffText(source, cwd = process.cwd()) {
  return runGit([...diffArgsFor(source, ['-U0'])], cwd);
}

/**
 * Parse a unified diff into added lines: [{ file, line, content }].
 * `content` has the leading '+' stripped. Deleted/context lines are tracked
 * only to keep the new-file line counter accurate.
 */
export function parseAddedLines(diffText) {
  const added = [];
  let file = null;
  let newLine = 0;
  const lines = diffText.split(/\r?\n/);
  for (const raw of lines) {
    if (raw.startsWith('+++ ')) {
      const p = raw.slice(4).trim();
      file = p === '/dev/null' ? null : p.replace(/^b\//, '');
      continue;
    }
    if (raw.startsWith('--- ')) continue;
    if (raw.startsWith('diff --git') || raw.startsWith('index ')) {
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      newLine = parseInt(hunk[1], 10);
      continue;
    }
    if (raw.startsWith('+')) {
      if (file) added.push({ file, line: newLine, content: raw.slice(1) });
      newLine += 1;
    } else if (raw.startsWith('-')) {
      // removed line — does not advance the new-file counter
    } else if (raw.startsWith(' ')) {
      newLine += 1;
    }
  }
  return added;
}

/** Parse removed lines the same way (for docs-drift-style checks later). */
export function parseRemovedLines(diffText) {
  const removed = [];
  let file = null;
  for (const raw of diffText.split(/\r?\n/)) {
    if (raw.startsWith('--- ')) {
      const p = raw.slice(4).trim();
      file = p === '/dev/null' ? null : p.replace(/^a\//, '');
      continue;
    }
    if (raw.startsWith('+++ ')) continue;
    if (raw.startsWith('-') && !raw.startsWith('---')) {
      if (file) removed.push({ file, content: raw.slice(1) });
    }
  }
  return removed;
}

/** Files added in this change (status A). */
export function getAddedFiles(source, cwd = process.cwd()) {
  const out = runGit([...diffArgsFor(source, ['--name-only', '--diff-filter=A'])], cwd);
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** All files touched in this change. */
export function getChangedFiles(source, cwd = process.cwd()) {
  const out = runGit([...diffArgsFor(source, ['--name-only'])], cwd);
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** { added, deleted } line counts for one file; ignoreWhitespace uses -w. */
export function numstat(source, file, ignoreWhitespace, cwd = process.cwd()) {
  const extra = ['--numstat'];
  if (ignoreWhitespace) extra.push('-w');
  const out = runGit([...diffArgsFor(source, extra), '--', file], cwd);
  const firstLine = out.split(/\r?\n/).find((l) => l.trim().length > 0);
  if (!firstLine) return { added: 0, deleted: 0, binary: false };
  const [a, d] = firstLine.split(/\t/);
  if (a === '-' || d === '-') return { added: 0, deleted: 0, binary: true };
  return { added: parseInt(a, 10) || 0, deleted: parseInt(d, 10) || 0, binary: false };
}

/**
 * For --files mode (and non-git fallback): read the given paths from disk and
 * present their full contents as "added" lines, so the same scanners apply.
 */
export function readFilesAsAdded(files, cwd = process.cwd()) {
  const added = [];
  for (const f of files) {
    const abs = path.isAbsolute(f) ? f : path.join(cwd, f);
    let text;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const rel = path.relative(cwd, abs).split(path.sep).join('/');
    text.split(/\r?\n/).forEach((content, i) => {
      added.push({ file: rel || f, line: i + 1, content });
    });
  }
  return added;
}
