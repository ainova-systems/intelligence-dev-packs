#!/usr/bin/env node
// `git-verify-pr` > Digests as one command: prints the steps digest and the body digest of a pull
// request's current body, so a stage report names what the gates recompute rather than a digest
// worked out by hand. Node and gh only, with no shell, so it runs the same on Linux, macOS and Windows.
//
//   node digest.mjs [<pr>] [--section <verify_section>] [--exclude <digest_exclude>]
//                   [--qa-checks <file>] [--body-file <path>]
//
// <pr>         the pull request; default: the current branch's.
// --section    profile `verify_section`; default `Manual Verification`.
// --exclude    profile `digest_exclude`, as the profile writes it; default `none`.
// --qa-checks  the standing-checks file profile `qa_checks` resolves to; its entries whose globs
//              match a file of the pull request join the steps digest. Default: none.
// --body-file  read the body from this file instead of the forge (the pull request's files are then
//              still read from the forge when --qa-checks is given).
//
// Prints `steps: <digest|none>` and `body: <digest>`. Exit codes: 0 printed; 1 stopped, with the reason.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function parseArgs(argv) {
  const opts = { pr: null, section: 'Manual Verification', exclude: 'none', qaChecks: null, bodyFile: null };
  const valued = { '--section': 'section', '--exclude': 'exclude', '--qa-checks': 'qaChecks', '--body-file': 'bodyFile' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (valued[arg]) {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      opts[valued[arg]] = argv[++i];
    } else if (/^#?\d+$/.test(arg) && opts.pr === null) opts.pr = arg.replace('#', '');
    else throw new Error(`unknown argument: ${arg}`);
  }
  return opts;
}

// Profile `digest_exclude`: `<start>` .. `<end>` blocks, each marker in backticks, separated by `;`.
export function parseDigestExclude(value) {
  const v = String(value ?? '').trim();
  if (!v || v === 'none') return [];
  return v.split(';').map((part) => {
    const m = /^\s*`([^`]+)`\s*\.\.\s*`([^`]+)`\s*$/.exec(part);
    if (!m) throw new Error(`digest_exclude: \`${part.trim()}\` is not a backticked start marker, \`..\`, and a backticked end marker`);
    return { start: m[1], end: m[2] };
  });
}

// Removes each start marker through the next end marker, both included, every occurrence, left to
// right; a start with no end after it removes nothing.
export function excludeBlocks(text, blocks) {
  let out = text;
  for (const { start, end } of blocks) {
    let kept = '';
    let i = 0;
    for (;;) {
      const s = out.indexOf(start, i);
      if (s < 0) break;
      const e = out.indexOf(end, s + start.length);
      if (e < 0) break;
      kept += out.slice(i, s);
      i = e + end.length;
    }
    out = kept + out.slice(i);
  }
  return out;
}

export const digestOf = (lines) => createHash('sha256').update(lines.join('\n').trim(), 'utf8').digest('hex').slice(0, 12);

// The verification section's lines after its heading (null when the body has no such heading), and
// the body's other lines.
export function splitBody(body, section) {
  const lines = body.split(/\r?\n/);
  const at = lines.indexOf(`## ${section}`);
  if (at < 0) return { steps: null, rest: lines };
  let end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return { steps: lines.slice(at + 1, end), rest: [...lines.slice(0, at), ...lines.slice(end)] };
}

// A glob of a standing check, matched against a whole repository path: `**` crosses directories,
// `*` and `?` do not.
export function globRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length;) {
    if (glob.startsWith('**/', i)) {
      out += '(?:.*/)?';
      i += 3;
    } else if (glob.startsWith('**', i)) {
      out += '.*';
      i += 2;
    } else if (glob[i] === '*') {
      out += '[^/]*';
      i += 1;
    } else if (glob[i] === '?') {
      out += '[^/]';
      i += 1;
    } else {
      out += glob[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  return new RegExp(`^${out}$`);
}

// The backticked globs of an entry's bold lead, `- **`<glob>`, `<glob>`** - ...`; a `**` inside
// backticks belongs to a glob.
function leadGlobs(item) {
  const globs = [];
  for (let i = 4; i < item.length;) {
    if (item[i] === '`') {
      const close = item.indexOf('`', i + 1);
      if (close < 0) break;
      globs.push(item.slice(i + 1, close));
      i = close + 1;
    } else if (item.startsWith('**', i)) break;
    else i += 1;
  }
  return globs;
}

// The entries of a standing-checks file (`templates/dev-qa-checks.md`): each `- **`<glob>`...**`
// item from its glob line to the line before its *Why* line - or, without one, before the next entry
// or heading - with trailing blank lines dropped.
export function qaEntries(text) {
  const entries = [];
  let current = null;
  for (const l of text.split(/\r?\n/)) {
    if (/^- \*\*/.test(l)) {
      current = { globs: leadGlobs(l), lines: [l] };
      entries.push(current);
    } else if (current && (/^\s*- \*Why\*/.test(l) || /^#/.test(l))) {
      current = null;
    } else if (current) {
      current.lines.push(l);
    }
  }
  for (const e of entries) while (e.lines.length > 1 && !e.lines.at(-1).trim()) e.lines.pop();
  return entries;
}

// The lines of the standing checks whose globs match a file of the pull request, in file order.
export function matchedQaLines(entries, files) {
  return entries.filter((e) => e.globs.some((g) => files.some((f) => globRegExp(g).test(f)))).flatMap((e) => e.lines);
}

export function digests(body, { section, exclude = [], qaLines = [] }) {
  const { steps, rest } = splitBody(excludeBlocks(body, exclude), section);
  return { steps: steps === null ? 'none' : digestOf([...steps, ...qaLines]), body: digestOf(rest) };
}

function gh(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8' });
  if (r.error) throw new Error(`cannot start gh: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`gh ${args.join(' ')} exited ${r.status}: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout;
}

export function main(argv, { read = gh, print = console.log } = {}) {
  const opts = parseArgs(argv);
  const pr = opts.pr === null ? [] : [opts.pr];
  const body = opts.bodyFile === null ? read(['pr', 'view', ...pr, '--json', 'body', '--jq', '.body']).replace(/\n$/, '') : readFileSync(opts.bodyFile, 'utf8');
  let qaLines = [];
  if (opts.qaChecks !== null && opts.qaChecks !== 'none') {
    if (!existsSync(opts.qaChecks)) throw new Error(`--qa-checks ${opts.qaChecks}: no such file`);
    const files = read(['pr', 'view', ...pr, '--json', 'files', '--jq', '.files[].path']).split(/\r?\n/).filter(Boolean);
    qaLines = matchedQaLines(qaEntries(readFileSync(opts.qaChecks, 'utf8')), files);
  }
  const d = digests(body, { section: opts.section, exclude: parseDigestExclude(opts.exclude), qaLines });
  print(`steps: ${d.steps}`);
  print(`body: ${d.body}`);
  return d;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`digest: STOP - ${err.message}`);
    process.exit(1);
  }
}
