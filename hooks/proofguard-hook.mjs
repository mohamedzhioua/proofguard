#!/usr/bin/env node
// proofguard: Claude Code hook wrapper (PreToolUse + Stop).
//
// OPT-IN BY DESIGN. Even though a plugin's hooks/hooks.json auto-registers this
// on install, it is INERT until the user sets PROOFGUARD_ENFORCE=1. That keeps
// installing the proofguard plugin from ever surprise-blocking a commit or turn.
//
// FAIL-OPEN BY DESIGN. Any parse/exec error → exit 0 (allow). A guard that
// breaks the user's workflow gets disabled; proofguard must never be that guard.
//
// Wiring (PreToolUse → deny before the dangerous thing; Stop → block the
// turn-end backstop):
//   PreToolUse Write/Edit/MultiEdit → scan the content about to be written
//   PreToolUse Bash `git commit`     → scan-secrets on the staged diff
//   Stop                             → proofguard check on the working tree
//
// Zero dependencies: Node stdlib + the local lib/ + bin/.

import { spawnSync } from 'node:child_process';
import { writeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanLine, matchSecretFilename } from '../lib/secret-patterns.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(__dirname, '..', 'bin', 'proofguard.mjs');

function allow() {
  process.exit(0);
}

// Write the decision SYNCHRONOUSLY to fd 1 before exiting. process.stdout.write
// + process.exit can truncate un-drained pipe output (notably on Windows); a
// truncated deny JSON would make Claude Code fail open and silently allow the
// action. writeSync guarantees the bytes are out first.
function emitAndExit(obj) {
  try {
    writeSync(1, JSON.stringify(obj));
  } catch {
    /* nothing we can safely do; fall through to exit */
  }
  process.exit(0);
}

function denyPreToolUse(reason) {
  emitAndExit({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  });
}

function blockStop(reason) {
  emitAndExit({ decision: 'block', reason });
}

async function readAllStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function blockTierSecretsIn(text) {
  const hits = [];
  for (const line of String(text).split(/\r?\n/)) {
    for (const f of scanLine(line)) {
      if (f.tier === 'block') hits.push(f);
    }
  }
  return hits;
}

function runCliScan(args, cwd) {
  // 32MB so a large staged diff's JSON isn't truncated (which would make the
  // scan return status=null and the hook fail open on a big multi-secret diff).
  const r = spawnSync('node', [BIN, ...args, '--json'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    /* ignore */
  }
  return { status: r.status, json };
}

function firstBlockingFinding(json) {
  if (!json) return null;
  return json.findings.find((f) => f.severity === 'block' && !f.waived) || null;
}

async function main() {
  // Opt-in gate: inert unless explicitly enabled.
  if (process.env.PROOFGUARD_ENFORCE !== '1') allow();

  let input;
  try {
    input = JSON.parse(await readAllStdin());
  } catch {
    allow();
  }

  const event = input.hook_event_name;
  const cwd = input.cwd || process.cwd();

  if (event === 'PreToolUse') {
    const tool = input.tool_name;
    const ti = input.tool_input || {};

    if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') {
      // Content about to be written.
      let content = '';
      if (tool === 'Write') content = ti.content || '';
      else if (tool === 'Edit') content = ti.new_string || '';
      else if (tool === 'MultiEdit') content = (ti.edits || []).map((e) => e.new_string || '').join('\n');

      const hits = blockTierSecretsIn(content);
      if (hits.length > 0) {
        denyPreToolUse(
          `proofguard:no-secret-leak-guard — blocked: ${hits[0].label} in the content being written to ${ti.file_path || 'a file'} (${hits[0].redacted}). Move the value to an environment variable or secret manager. Set PROOFGUARD_ENFORCE=0 to disable this hook.`
        );
      }
      // Secret-shaped new file (by name).
      if (ti.file_path) {
        const named = matchSecretFilename(path.basename(ti.file_path));
        if (named) {
          denyPreToolUse(
            `proofguard:no-secret-leak-guard — blocked: writing a ${named.label} (${path.basename(ti.file_path)}). Add it to .gitignore instead of committing it.`
          );
        }
      }
      allow();
    }

    if (tool === 'Bash') {
      const cmd = ti.command || '';
      if (/\bgit\s+commit\b/.test(cmd)) {
        const { status, json } = runCliScan(['scan-secrets', '--staged'], cwd);
        if (status === 1) {
          const f = firstBlockingFinding(json);
          denyPreToolUse(
            `proofguard:no-secret-leak-guard — blocked commit: ${f ? `${f.message} at ${f.file}:${f.line} (${f.match})` : 'a secret is staged'}. Unstage/redact it first. Set PROOFGUARD_ENFORCE=0 to disable.`
          );
        }
      }
      allow();
    }

    allow();
  }

  if (event === 'Stop') {
    const { status, json } = runCliScan(['check', '--working'], cwd);
    if (status === 1) {
      const f = firstBlockingFinding(json);
      blockStop(
        `proofguard — a deterministic check is unresolved: ${f ? `${f.guard} · ${f.message} at ${f.file}:${f.line} (${f.match})` : 'see proofguard check'}. Resolve or waive it before finishing. Set PROOFGUARD_ENFORCE=0 to disable.`
      );
    }
    allow();
  }

  allow();
}

main().catch(() => allow());
