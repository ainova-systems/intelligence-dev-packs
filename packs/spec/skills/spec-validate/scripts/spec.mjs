#!/usr/bin/env node
// The mechanical side of a spec (spec-discipline), so every state a skill acts on and every plan
// shape a check can decide is decided by this file, never by reading. Run from the repository root:
//
//   spec.mjs resolve <spec>            the repository-relative folder or single file, including archived specs
//   spec.mjs list [--active] [--feature <name>] [--ready]
//                                      matching folders and single files, one per line; ready filters queue
//                                      metadata only; --active keeps a record this branch moved to an archive
//   spec.mjs digest <spec>             the digest for the explicit approval footer
//   spec.mjs status <spec>             one state: requirements | blocked | stale | planned | proposed |
//                                      approved | in-progress | completed | cancelled | superseded by <key>
//   spec.mjs check <spec>              the plan's mechanical problems, one per line; exit 1 when any
//   spec.mjs open-questions <spec>     the open questions by plan number, each with the open questions it
//                                      waits on; exit 1 on a malformed line or a dependency cycle
//   spec.mjs delivered [--base <ref>]  the specs whose work steps the change ticks; the change is everything
//                                      between the merge-base with <ref> (default origin/HEAD) and the
//                                      working tree
//   spec.mjs move-question <spec> <n> --from <file>
//                                      moves open question n under "## Answered questions" as its own line
//                                      plus the `Key: value` lines of the file, `Answer:` and `Changed:` among them
//   spec.mjs replace-section <spec> <heading> --from <file>
//                                      replaces the body of the plan's one "## <heading>" with the file
//   spec.mjs promote <spec>            turns a single-file record <name>.md into the folder <name>/
//   spec.mjs body-plan --body <file> --from <plan file>
//                                      puts the plan in a pull request body file under "## Plan", its
//                                      sections one level down, replacing that section when it stands
//   spec.mjs status|check|open-questions --body <file>, and move-question|replace-section --body <file> ...
//                                      the same commands on the plan under a body file's "## Plan"
//   spec.mjs archive <spec>            moves a finished record to the first spec_archive_dirs root, under
//                                      its spec_grouping folder, and prints the new path
//
// A spec is a folder holding <key>-requirements.md and <key>-plan.md, or a single file named as that
// folder would be, plus .md, whose frontmatter reads source_format: verbatim and which holds both. A
// file's key is read from its name by profile spec_folder (nameKey).
// <spec> is a folder, one of its files, or a key or folder name looked up under profile specs_dir,
// spec_active_dirs and spec_archive_dirs. The profile is dev-project-profile.md in a rules source of
// intelligence.yaml, else in intelligence/rules/. It supplies approval, execution_mode, spec_folder,
// spec_grouping, integration_branch, tracker_item_ref and spec_checks: a project module whose default
// export, (spec) => string[], adds the stack's own problems to check. spec holds dir, key, shape
// (folder | file), path, requirements and plan; for a single file, requirements is the whole file and
// plan is the file without its source, which comes last, so a heading inside the source is never the plan's.
//
// Exit codes: 0 done; 1 problems found; 2 refused (bad arguments, no such spec, git could not answer).

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PLAN_SECTIONS = ['Requirements coverage', 'Approach', 'Work steps', 'Open questions', 'Answered questions', 'Corrections', 'Review findings'];
const FILLED = new Set(PLAN_SECTIONS.slice(0, 3));
const STEP = /^- \[([ xX])\] (\d+)\.\s+(\S.*)$/;
const CHECKBOX = /^(?:[-*+]|\d+[.)])\s+\[[^\]]?\]/;
const NUMBERED = /^(\d+)\.\s+(\S.*)$/;
const FIELD = /^\s+[-*]\s+([A-Za-z][A-Za-z ]*?):\s*(.*)$/;
const APPROVAL = /^approved: (\S.*) (\d{4}-\d{2}-\d{2}) ([0-9a-f]{40}|[0-9a-f]{64})\s*$/;
const WRITTEN = /^(cancelled|superseded by \S+|proposed|approved|in-progress|completed)\b/;
const PATH = /`([\w.@-]+\/[\w.@/-]*)(\s+\(new\))?`(\s*\(new\))?/g;

const posix = (p) => p.split(sep).join('/');
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const firstWords = (line, count = 8) => {
  const words = line.trim().split(/\s+/);
  return words.slice(0, count).join(' ') + (words.length > count ? ' ...' : '');
};

// Lines, the fenced ones, the "## " headings outside fences and frontmatter, and the footer: the
// approval line when the plan's last non-blank line starts with `approved:`. It belongs to no section.
export function layout(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const fence = [];
  let open = false;
  for (const line of lines) {
    const marker = /^\s*(```|~~~)/.test(line);
    fence.push(open || marker);
    if (marker) open = !open;
  }
  const fmEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  const headings = [];
  lines.forEach((line, i) => {
    const m = i > fmEnd && !fence[i] && line.match(/^## (.+?)\s*$/);
    if (m) headings.push({ name: m[1], at: i });
  });
  let last = lines.length - 1;
  while (last >= 0 && !lines[last].trim()) last -= 1;
  const footer = last > fmEnd && !fence[last] && /^approved:/.test(lines[last]) ? last : -1;
  return { lines, fence, headings, footer, fmEnd, eol: /\r\n/.test(text ?? '') ? '\r\n' : '\n' };
}

function bodyRange(doc, heading) {
  const i = doc.headings.findIndex((h) => h.name === heading);
  if (i < 0) return null;
  const start = doc.headings[i].at + 1;
  let end = doc.headings[i + 1]?.at ?? doc.lines.length;
  if (doc.footer >= start && doc.footer < end) end = doc.footer;
  return { start, end };
}

export function section(text, heading) {
  const doc = layout(text);
  const range = bodyRange(doc, heading);
  return range ? doc.lines.slice(range.start, range.end) : null;
}

export function frontmatter(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const out = {};
  if (lines[0] !== '---') return out;
  for (const line of lines.slice(1, lines.indexOf('---', 1))) {
    const m = line.match(/^([\w-]+):\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

// Work steps in the `- [ ] N. <step>` shape, each with its nested lines. Prose and phase headings
// between them are allowed; a checkbox in any other shape is `malformed`.
export function workSteps(plan) {
  const steps = [];
  const malformed = [];
  let current = null;
  for (const raw of section(plan, 'Work steps') ?? []) {
    const line = raw.trimEnd();
    if (!line) continue;
    const m = line.match(STEP);
    if (m) steps.push((current = { number: Number(m[2]), ticked: m[1] !== ' ', block: [line] }));
    else if (/^\s/.test(line)) current?.block.push(line);
    else {
      current = null;
      if (CHECKBOX.test(line)) malformed.push(line.trim());
    }
  }
  return { steps, malformed };
}

// Numbered questions, each with its nested lines and `- Key: value` fields (keys lower-cased). Any
// other line that is not blank or nested is `malformed`: an empty section is the only "no questions".
function questionList(lines) {
  const questions = [];
  const malformed = [];
  let current = null;
  for (const raw of lines ?? []) {
    const line = raw.trimEnd();
    if (!line) continue;
    const m = line.match(NUMBERED);
    if (m) questions.push((current = { number: Number(m[1]), text: m[2], block: [line], fields: {} }));
    else if (/^\s/.test(line) && current) {
      current.block.push(line);
      const field = line.match(FIELD);
      if (field) current.fields[field[1].toLowerCase()] = field[2].trim();
    } else {
      current = null;
      malformed.push(line.trim());
    }
  }
  return { questions, malformed };
}

// `waitsOn` is the part of a question's `Depends on:` that is still open; `circular` lists the
// questions that can never come off the wait list.
export function openQuestions(plan) {
  const { questions, malformed } = questionList(section(plan, 'Open questions'));
  const open = new Set(questions.map((q) => q.number));
  for (const q of questions) {
    q.dependsOn = (q.fields['depends on']?.match(/\d+/g) ?? []).map(Number);
    q.waitsOn = q.dependsOn.filter((n) => open.has(n));
  }
  const waiting = new Map(questions.map((q) => [q.number, q.waitsOn]));
  for (let freed = true; freed; ) {
    freed = false;
    for (const [n, on] of waiting) {
      if (on.every((d) => !waiting.has(d))) {
        waiting.delete(n);
        freed = true;
      }
    }
  }
  return { questions, malformed, circular: [...waiting.keys()] };
}

export function approvalLine(plan) {
  const doc = layout(plan);
  if (doc.footer < 0) return null;
  const line = doc.lines[doc.footer];
  const m = line.match(APPROVAL);
  return m ? { line, name: m[1], date: m[2], digest: m[3] } : { line, broken: true };
}

function written(spec) {
  const value = frontmatter(spec.plan).status ?? frontmatter(spec.requirements).status ?? '';
  return value.match(WRITTEN)?.[1] ?? null;
}

// `digest` covers the source and, for verbatim intake, the plan's requirements. It is asked only when
// the plan carries an approval line.
export function specStatus(spec, { approval = 'implicit', mode = 'supervised', digest = () => null } = {}) {
  const kind = written(spec);
  if (/^(cancelled|superseded)/.test(kind ?? '')) return kind;
  if (!spec.plan) return 'requirements';
  const line = approvalLine(spec.plan);
  const current = line?.digest && spec.requirements != null ? digest() : null;
  if (current && current !== line.digest) return 'stale';
  const open = openQuestions(spec.plan);
  if (open.questions.length || open.malformed.length || open.circular.length) return 'blocked';
  const autonomous = mode === 'autonomous';
  const explicit = !autonomous && approval === 'explicit';
  if (autonomous && !['approved', 'in-progress', 'completed'].includes(kind)) return kind === 'proposed' ? 'proposed' : 'planned';
  if (explicit && !current) return 'planned';
  const { steps } = workSteps(spec.plan);
  const done = steps.filter((s) => s.ticked).length;
  if (steps.length && done === steps.length) return 'completed';
  if (done) return 'in-progress';
  return autonomous || explicit ? 'approved' : 'planned';
}

// A tracker item reference in the form profile tracker_item_ref names: #123, PROJ-123, url, or auto
// for any of the three.
export function itemRefPattern(ref = 'auto') {
  const forms = { hash: '#\\d+', key: '[A-Z][A-Z0-9]*-\\d+', url: 'https?://\\S+' };
  const value = String(ref).trim();
  const form = value === 'url' ? forms.url : /^#\d+$/.test(value) ? forms.hash : /^[A-Za-z][A-Za-z0-9]*-\d+$/.test(value) ? forms.key : Object.values(forms).join('|');
  return new RegExp(`^(?:${form})$`);
}

export function sectionProblems(plan) {
  const problems = [];
  const { headings } = layout(plan);
  let last = null;
  for (const name of PLAN_SECTIONS) {
    const found = headings.filter((h) => h.name === name);
    if (!found.length) {
      problems.push(`no "## ${name}" section; a plan keeps ${PLAN_SECTIONS.map((s) => `"## ${s}"`).join(', ')}, in this order`);
      continue;
    }
    if (found.length > 1) problems.push(`"## ${name}" stands ${found.length} times`);
    if (last && found[0].at < last.at) problems.push(`"## ${name}" stands before "## ${last.name}"; keep the order spec-plan writes`);
    else last = { at: found[0].at, name };
    if (FILLED.has(name) && !section(plan, name).some((l) => l.trim())) problems.push(`no text under "## ${name}"`);
  }
  return problems;
}

function coverageRows(lines) {
  const rows = [];
  let column = -1;
  let header = true;
  for (const raw of lines ?? []) {
    const line = raw.trim();
    if (!line.startsWith('|')) {
      header = true;
      continue;
    }
    const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    if (header) {
      const named = cells.map((c, i) => (/deliver|cover|step|question/i.test(c) ? i : -1)).filter((i) => i > 0);
      column = named.at(-1) ?? cells.length - 1;
      header = false;
      continue;
    }
    rows.push({ requirement: cells[0], cell: cells[column] ?? '' });
  }
  return rows;
}

function coverageRefs(cell) {
  const refs = [];
  for (const m of cell.matchAll(/\b(steps?|questions?)\s+(\d+(?:\s*(?:,|and|or|-|to)\s*\d+)*)/gi)) {
    const kind = m[1].toLowerCase().startsWith('step') ? 'step' : 'question';
    for (const part of m[2].split(/\s*(?:,|and|or)\s*/)) {
      const [from, to = from] = part.split(/\s*(?:-|to)\s*/).map(Number);
      for (let n = from; n <= to && n - from < 100; n += 1) refs.push({ kind, n });
    }
  }
  return refs;
}

// `exists(path)` takes a repo-relative path; `skillExists(name)` and `agentWrites(name)` answer for
// the layer; `remotes` are the git remote names, whose refs a plan may quote.
export function checkPlan(spec, { exists, skillExists, agentWrites, remotes = ['origin'], itemRef = itemRefPattern() }) {
  const { plan } = spec;
  const problems = [];
  const single = spec.shape === 'file';
  const body = spec.shape === 'body';
  if (spec.requirements == null && !body) problems.push(`no ${spec.key}-requirements.md beside the plan`);
  if (!single && spec.dir && basename(spec.dir) !== spec.key && !basename(spec.dir).startsWith(`${spec.key}-`)) problems.push(`the folder ${spec.dir} does not start with its files' key ${spec.key}`);
  problems.push(...sectionProblems(plan));

  const doc = layout(plan);
  doc.lines.forEach((line, i) => {
    if (i > doc.fmEnd && i !== doc.footer && !doc.fence[i] && /^approved:/.test(line)) problems.push(`"${firstWords(line)}" is an approval line that is not the plan's last line`);
  });
  if (approvalLine(plan)?.broken) problems.push(`the last line "${firstWords(doc.lines[doc.footer])}" does not read "approved: <name> <yyyy-mm-dd> <requirements digest>"`);
  for (const [file, text] of single ? [['record', plan]] : [['plan', plan], ['requirements', spec.requirements]]) {
    const value = frontmatter(text).status;
    if (value && !WRITTEN.test(value)) problems.push(`the ${file}'s "status: ${value}" is not a status a spec skill writes`);
  }

  const { steps, malformed } = workSteps(plan);
  for (const line of malformed) problems.push(`"## Work steps" holds a checkbox not in the shape "- [ ] N. <step>": ${line}`);
  const created = [];
  for (const block of [section(plan, 'Approach'), ...steps.map((s) => s.block)]) {
    for (const m of (block ?? []).join('\n').matchAll(PATH)) if (m[2] || m[3]) created.push(m[1].replace(/\/$/, ''));
  }
  const resolves = (path) => path.startsWith('@') || path.startsWith('refs/') || remotes.includes(path.split('/')[0])
    || created.some((c) => path === c || path.startsWith(`${c}/`)) || exists(path);
  const cited = (lines) => [...(lines ?? []).join('\n').matchAll(PATH)].filter((m) => !m[2] && !m[3]).map((m) => m[1].replace(/\/$/, ''));
  for (const path of cited(section(plan, 'Approach'))) if (!resolves(path)) problems.push(`"## Approach" cites ${path}, which does not exist; a path the plan creates is cited \`${path}\` (new)`);
  const numbers = new Set();
  for (const step of steps) {
    const id = step.number;
    if (numbers.has(id)) problems.push(`step ${id} is numbered twice`);
    numbers.add(id);
    // A ticked step is history: what it named may have moved since, so it is not checked.
    if (step.ticked) continue;
    const text = step.block.join(' ');
    const executor = [...text.split(/\s-\s*check:/)[0].matchAll(/\bby `([^`]+)`/g)].at(-1)?.[1];
    if (!executor) problems.push(`step ${id}: names no executor, written by \`<skill or agent>\` or by \`subagent\``);
    else if (executor !== 'subagent' && !skillExists(executor) && !agentWrites(executor)) problems.push(`step ${id}: \`${executor}\` is neither a skill, an agent that can write, nor \`subagent\``);
    if (!/\bcheck:\s*\S/.test(text)) problems.push(`step ${id}: has no "check: <observable result>"`);
    for (const path of cited(step.block)) if (!resolves(path)) problems.push(`step ${id}: cites ${path}, which does not exist; a path the plan creates is cited \`${path}\` (new)`);
  }

  const open = openQuestions(plan);
  const answered = questionList(section(plan, 'Answered questions'));
  for (const line of open.malformed) problems.push(`"## Open questions" holds a line that is not a numbered question or one of its nested lines: ${line}; no questions is an empty section`);
  for (const line of answered.malformed) problems.push(`"## Answered questions" holds a line that is not a numbered question or one of its nested lines: ${line}`);
  const count = new Map();
  for (const q of [...open.questions, ...answered.questions]) count.set(q.number, (count.get(q.number) ?? 0) + 1);
  for (const [n, c] of count) if (c > 1) problems.push(`question ${n} is numbered ${c} times; a question keeps one number for the life of the plan`);
  if (open.circular.length) problems.push(`the "Depends on:" lines of questions ${open.circular.join(', ')} form a cycle`);
  for (const q of open.questions) for (const d of q.dependsOn) if (!count.has(d)) problems.push(`question ${q.number} depends on question ${d}, which the plan does not hold`);
  for (const q of answered.questions) {
    for (const key of ['Answer', 'Changed']) if (!q.fields[key.toLowerCase()]) problems.push(`answered question ${q.number} has no "${key}:" line`);
  }

  const seen = new Set();
  for (const { requirement, cell } of coverageRows(section(plan, 'Requirements coverage'))) {
    if (!requirement) {
      problems.push('a "## Requirements coverage" row names no requirement');
      continue;
    }
    if (seen.has(requirement.toLowerCase())) problems.push(`requirement ${requirement} has two coverage rows`);
    seen.add(requirement.toLowerCase());
    const refs = coverageRefs(cell);
    const moved = [...cell.matchAll(/\bmoved to\s+`?([^\s`]+)/gi)].map((m) => m[1].replace(/[.,;:)]+$/, ''));
    if (!refs.length && !moved.length) problems.push(`requirement ${requirement}: its coverage names no step, question or "moved to <item ref>"`);
    for (const { kind, n } of refs) {
      if (kind === 'step' && !numbers.has(n)) problems.push(`requirement ${requirement}: step ${n} is not under "## Work steps"`);
      if (kind === 'question' && !count.has(n)) problems.push(`requirement ${requirement}: question ${n} is under neither "## Open questions" nor "## Answered questions"`);
    }
    for (const ref of moved) if (!itemRef.test(ref)) problems.push(`requirement ${requirement}: "moved to ${ref}" is not a tracker item reference in the profile's tracker_item_ref form`);
  }
  // A plan in a pull request body is sourced from that body, so its requirements carry sources too.
  if (body || frontmatter(spec.requirements).source_format === 'verbatim') {
    // Older captures also used the source heading. Only an explicit marker changes the contract.
    const source = single ? spec.source?.split(/\r?\n/) : section(spec.requirements, 'Source as captured');
    if (!body && !source?.some((l) => l.trim())) problems.push(`no text under "## Source as captured" in the ${single ? 'record' : 'requirements file'}`);
    const headings = doc.headings.filter((h) => h.name === 'Requirements');
    if (headings.length !== 1 || doc.headings[0]?.name !== 'Requirements') problems.push('a verbatim intake needs one "## Requirements" section first in the plan');
    const { questions: requirements, malformed: stray } = questionList(section(plan, 'Requirements'));
    for (const line of stray) problems.push(`"## Requirements" holds an unnumbered requirement: ${line}`);
    if (!requirements.length) problems.push('no numbered requirements in the plan');
    const ids = new Set();
    for (const { number, fields } of requirements) {
      if (!fields.source) problems.push(`requirement ${number} has no "Source:" line`);
      if (ids.has(number)) problems.push(`requirement ${number} is numbered twice`);
      ids.add(number);
      if (!seen.has(String(number))) problems.push(`requirement ${number} has no coverage row`);
    }
    for (const id of seen) if (!ids.has(Number(id))) problems.push(`coverage row ${id} names no requirement`);
  }
  return problems;
}

// Numbered items under a heading, each with its nested lines, keyed by number.
function blocks(lines, head) {
  const out = new Map();
  let current = null;
  for (const raw of lines ?? []) {
    const line = raw.trimEnd();
    if (!line) continue;
    const n = line.match(head)?.[1];
    if (n) out.set(Number(n), (current = [line]));
    else if (/^\s/.test(line) && current) current.push(line);
    else current = null;
  }
  return out;
}

// What the plan's last commit holds as history, kept word for word: a ticked step with its nested
// lines, an answered question (its `Answer:` and `Changed:` may be corrected) and every line of
// "## Corrections". Each may only gain lines. `committed` is null when no commit holds the plan.
export function lostLines(committed, plan) {
  if (!committed) return [];
  const problems = [];
  const parts = [
    { heading: 'Work steps', head: /^- \[[ xX]\] (\d+)\./, name: 'ticked step', kept: (b) => /^- \[[xX]\]/.test(b[0]), line: () => true },
    { heading: 'Answered questions', head: /^(\d+)\.\s/, name: 'answered question', kept: () => true, line: (l) => !/^\s+[-*]\s+(Answer|Changed):/.test(l) },
  ];
  for (const { heading, head, name, kept, line } of parts) {
    const now = blocks(section(plan, heading), head);
    for (const [n, block] of blocks(section(committed, heading), head)) {
      if (!kept(block)) continue;
      const current = new Set(now.get(n) ?? []);
      const lost = current.size ? block.filter((l) => line(l) && !current.has(l)) : [block[0]];
      for (const l of lost) problems.push(`${name} ${n} lost "${firstWords(l)}" since the plan's last commit; it keeps its lines word for word and only gains lines`);
    }
  }
  const corrections = new Set((section(plan, 'Corrections') ?? []).map((l) => l.trimEnd()));
  for (const l of section(committed, 'Corrections') ?? []) {
    if (l.trim() && !corrections.has(l.trimEnd())) problems.push(`"## Corrections" lost "${firstWords(l)}" since the plan's last commit; it only gains lines`);
  }
  return problems;
}

export function delivers(before, after) {
  const ticked = (plan) => new Set(workSteps(plan).steps.filter((s) => s.ticked).map((s) => s.number));
  const was = ticked(before ?? '');
  return [...ticked(after)].some((n) => !was.has(n));
}

// Lines back to text in the file's own line ending, its final newline kept.
function edited(doc, lines) {
  const text = lines.join(doc.eol);
  return doc.lines.at(-1) === '' && !text.endsWith(doc.eol) ? text + doc.eol : text;
}

// The answer file holds `Key: value` lines (a leading "- " is allowed), `Answer:` and `Changed:` among
// them; they replace the question's nested lines.
export function moveQuestion(plan, number, answer) {
  const doc = layout(plan);
  const open = bodyRange(doc, 'Open questions');
  const done = bodyRange(doc, 'Answered questions');
  if (!open || !done) throw new Error('the plan has no "## Open questions" or no "## Answered questions"');
  const fields = String(answer).split(/\r?\n/).map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean);
  const bad = fields.find((l) => !/^[A-Za-z][A-Za-z ]*:\s*\S/.test(l));
  if (bad) throw new Error(`the answer file holds "${firstWords(bad)}", which is not a "Key: value" line`);
  for (const key of ['Answer', 'Changed']) if (!fields.some((l) => l.startsWith(`${key}:`))) throw new Error(`the answer file has no "${key}:" line`);
  if (blocks(doc.lines.slice(done.start, done.end), /^(\d+)\.\s/).has(number)) throw new Error(`question ${number} is already under "## Answered questions"`);
  let start = -1;
  let end = -1;
  for (let i = open.start; i < open.end; i += 1) {
    const line = doc.lines[i];
    if (start < 0) {
      if (line.match(NUMBERED)?.[1] === String(number)) start = i;
      continue;
    }
    if (line.trim() && !/^\s/.test(line)) break;
    if (line.trim()) end = i;
  }
  if (start < 0) throw new Error(`question ${number} is not under "## Open questions"`);
  end = Math.max(end, start);
  const indent = doc.lines.slice(start + 1, end + 1).find((l) => l.trim())?.match(/^\s+/)?.[0] ?? '   ';
  const entry = [doc.lines[start].trimEnd(), ...fields.map((f) => `${indent}- ${f}`)];
  let last = done.end - 1;
  while (last >= done.start && !doc.lines[last].trim()) last -= 1;
  // An empty section gets the entry between blank lines; otherwise it follows the last answered one.
  const insert = last >= done.start
    ? { at: last + 1, remove: 0, add: entry }
    : { at: done.start, remove: done.end - done.start, add: ['', ...entry, ''] };
  const lines = [...doc.lines];
  let cut = end - start + 1;
  if (!lines[end + 1]?.trim() && !lines[start - 1]?.trim()) cut += 1;
  for (const e of [insert, { at: start, remove: cut, add: [] }].sort((a, b) => b.at - a.at)) lines.splice(e.at, e.remove, ...e.add);
  return edited(doc, lines);
}

export function replaceSection(plan, heading, body) {
  const name = String(heading).replace(/^#+\s*/, '').trim();
  const doc = layout(plan);
  const found = doc.headings.filter((h) => h.name === name).length;
  if (found !== 1) throw new Error(found ? `"## ${name}" stands ${found} times; fix the plan first` : `the plan has no "## ${name}"`);
  const lines = String(body).split(/\r?\n/);
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  const inner = layout(lines.join('\n'));
  const bad = lines.find((l, i) => !inner.fence[i] && /^(#{1,2} |approved:)/.test(l));
  if (bad) throw new Error(`the new body holds "${firstWords(bad)}"; a section body holds no "#" or "##" heading and no approval line`);
  const { start, end } = bodyRange(doc, name);
  const tail = doc.lines.slice(end);
  const next = end < doc.lines.length && tail.some((l) => l.trim()) ? [''] : [];
  return edited(doc, [...doc.lines.slice(0, start), '', ...lines, ...(lines.length ? next : []), ...tail]);
}

// --- the repository: the layer's sources, the profile, git, the spec folder ---

export function manifestSources(text) {
  const out = { rules: [], agents: [], skills: [] };
  let inSources = false;
  let kind = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim()) continue;
    if (/^\S/.test(line)) {
      inSources = /^sources:\s*$/.test(line);
      kind = null;
      continue;
    }
    if (!inSources) continue;
    const key = line.match(/^\s+(\w+):\s*$/);
    if (key) kind = key[1] in out ? key[1] : null;
    const item = line.match(/^\s+-\s+["']?([^"']+?)["']?\s*$/);
    if (item && kind) out[kind].push(item[1]);
  }
  return out;
}

// Source directories per kind, in the engine's override order: packages first, then the manifest's
// entries, then intelligence/<kind>. A later directory overrides an artifact of the same name.
export function layerRoots(root) {
  const manifest = join(root, 'intelligence.yaml');
  const sources = existsSync(manifest) ? manifestSources(readFileSync(manifest, 'utf8')) : { rules: [], agents: [], skills: [] };
  const store = join(root, '.intelligence', 'packages');
  const packages = [];
  if (isDir(store)) {
    for (const scope of readdirSync(store)) {
      const path = join(store, scope);
      if (!isDir(path) || scope.startsWith('.')) continue;
      if (!scope.startsWith('@')) packages.push(path);
      else for (const name of readdirSync(path)) if (isDir(join(path, name))) packages.push(join(path, name));
    }
  }
  // `@scope/name/<dir>` is a store path; an `<alias>:<dir>` names one, and the store is read whole.
  const entry = (e) => (e.includes(':') ? null : /^@[^/]+\/[^/]+\//.test(e) ? join(store, ...e.split('/')) : join(root, e));
  const roots = (kind) => [...new Set([...packages.map((p) => join(p, kind)), ...sources[kind].map(entry).filter(Boolean), join(root, 'intelligence', kind)])];
  return { rules: roots('rules'), agents: roots('agents'), skills: roots('skills') };
}

export function parseProfile(text) {
  const out = {};
  for (const line of String(text).replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const m = line.match(/^- ([a-z_]+):\s*(.*?)\s*$/);
    if (m && !(m[1] in out)) out[m[1]] = m[2];
  }
  return out;
}

function readProfile(roots) {
  const path = roots.rules.map((r) => join(r, 'dev-project-profile.md')).findLast(existsSync);
  return path ? parseProfile(readFileSync(path, 'utf8')) : {};
}

function git(root, args, input) {
  const res = spawnSync('git', args, { cwd: root, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (res.status === 0) return res.stdout;
  const why = (res.stderr || res.error?.message || '').trim().split('\n')[0];
  throw new Error(`git ${args[0]} failed${why ? `: ${why}` : ''}`);
}

// The file at <rev>, or null when <rev> does not hold it. An unborn HEAD holds nothing.
function atRevision(root, rev, path) {
  if (spawnSync('git', ['rev-parse', '--verify', '-q', `${rev}^{commit}`], { cwd: root }).status !== 0) {
    git(root, ['rev-parse', '--git-dir']);
    return null;
  }
  if (spawnSync('git', ['cat-file', '-e', `${rev}:./${path}`], { cwd: root }).status !== 0) return null;
  return git(root, ['show', `${rev}:./${path}`]);
}

// The original directory remains the write target. Extra roots let projects keep earlier layouts.
function specRoots(root, profile) {
  const extra = (value) => !value || value === 'none' ? [] : value.split(',').map((p) => p.trim());
  const active = [profile.specs_dir || 'docs/specs', ...extra(profile.spec_active_dirs)];
  const archive = extra(profile.spec_archive_dirs);
  const roots = new Map();
  for (const dir of [...active, ...archive]) {
    const rel = posix(relative(root, resolve(root, dir)));
    if (!dir || isAbsolute(dir) || rel === '..' || rel.startsWith('../')) throw new Error(`invalid spec root: ${dir}`);
    roots.set(rel || '.', archive.includes(dir));
  }
  return roots;
}

// A record this branch moved into an archive stays its change's until the move merges, so a path
// there counts as archived only when the base branch already holds it. Without a base, every one does.
function archiveBase(root, profile, roots) {
  const archives = [...roots].filter(([, archived]) => archived).map(([dir]) => dir);
  if (!archives.length) return null;
  const branch = profile.integration_branch && profile.integration_branch !== 'none' ? `origin/${profile.integration_branch}` : 'origin/HEAD';
  const run = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const base = run(['merge-base', branch, 'HEAD']);
  if (base.status !== 0 || !base.stdout.trim()) return null;
  const tree = run(['ls-tree', '-r', '--name-only', '-z', base.stdout.trim(), '--', ...archives]);
  return tree.status === 0 ? new Set(tree.stdout.split('\0').filter(Boolean)) : null;
}

// Compare directory identities so case variants, junctions and symlinks share the archive boundary.
// `inside` is structural; `archived` also asks the base, when there is one, whether it holds the path.
function archiveGuard(root, roots, base = null) {
  const identity = (dir) => {
    const { dev, ino } = statSync(dir, { bigint: true });
    return `${dev}:${ino}`;
  };
  const archives = new Set();
  for (const [dir, archived] of roots) {
    const path = join(root, dir);
    if (archived && isDir(path)) archives.add(identity(path));
  }
  function under(path) {
    for (let dir = path; ; dir = dirname(dir)) {
      if (archives.has(identity(dir))) return true;
      if (dirname(dir) === dir) return false;
    }
  }
  const inside = (path) => archives.size > 0 && (under(path) || under(realpathSync.native(path)));
  const tracked = (path) => {
    const rels = [posix(relative(root, path)), posix(relative(realpathSync.native(root), realpathSync.native(path)))];
    for (const file of base) if (rels.some((rel) => file === rel || file.startsWith(`${rel}/`))) return true;
    return false;
  };
  return { inside, archived: (path) => inside(path) && (!base || tracked(path)) };
}

const PAIR = /-(requirements|plan)\.md$/;

// A single-file record is named as its folder would be, is not one of a folder's two files, and is
// marked as a verbatim intake.
function isRecordFile(path) {
  return path.endsWith('.md') && !PAIR.test(path) && frontmatter(readFileSync(path, 'utf8')).source_format === 'verbatim';
}

// The key a spec folder's or single file's name starts with, by profile spec_folder: number - its
// leading digits; date-id - <yyMMdd>, then the tracker item id when one follows (digits, or a
// PROJ-123 key in its own case); date-slug - the whole name.
export function nameKey(name, folder = 'number') {
  if (folder === 'date-slug') return name;
  const pattern = folder === 'date-id' ? /^\d{6}(?:-(?:[A-Z][A-Z0-9]*-\d+|\d+)(?=-|$))?/ : /^\d+(?=-|$)/;
  return name.match(pattern)?.[0] ?? name;
}

// Only date groups are structural: <yyyy>, <yyyy>-Q<n> and <yyyy>/Q<n>. A project may also name a
// nested archive as its own root.
function records(root, roots, { activeOnly = false, key, base = null, folder = 'number' } = {}) {
  const found = new Set();
  const guard = archiveGuard(root, roots, base);
  const skip = (path) => activeOnly && (base ? guard.archived(path) : guard.inside(path));
  function look(dir) {
    if (!isDir(dir) || (activeOnly && !base && guard.inside(dir))) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const rel = posix(relative(root, path));
      if (entry.isFile()) {
        const name = entry.name.slice(0, -3);
        if ((!key || name === key || nameKey(name, folder) === key) && isRecordFile(path) && !skip(path)) found.add(rel);
        continue;
      }
      if (!entry.isDirectory() || roots.has(rel)) continue;
      if (/^(\d{4}(-Q[1-4])?|Q[1-4])$/.test(entry.name)) look(path);
      else {
        const match = (name) => !key || entry.name === key || name === `${key}-requirements.md` || name === `${key}-plan.md`;
        if (readdirSync(path).some((name) => PAIR.test(name) && match(name)) && !skip(path)) found.add(rel);
      }
    }
  }
  for (const [dir, archived] of roots) if (!activeOnly || !archived || base) look(join(root, dir));
  return [...found].sort();
}

export function resolveSpec(root, arg, specsDir = 'docs/specs', folder = 'number') {
  const roots = specsDir instanceof Map ? specsDir : specRoots(root, { specs_dir: specsDir });
  let path = resolve(root, arg);
  if (!existsSync(path)) {
    const found = records(root, roots, { key: arg, folder });
    if (found.length !== 1) throw new Error(found.length ? `${arg} names ${found.length} specs: ${found.join(', ')}` : `no spec ${arg} under ${[...roots.keys()].join(', ')}`);
    path = join(root, found[0]);
  }
  if (!isDir(path) && !PAIR.test(path)) {
    const rel = posix(relative(root, path));
    if (!isRecordFile(path)) throw new Error(`${rel} is not a spec: a single-file record is <name>.md with "source_format: verbatim" in its frontmatter`);
    const text = readFileSync(path, 'utf8');
    const { plan, source } = recordParts(text);
    return { shape: 'file', path: rel, dir: posix(dirname(rel)), key: nameKey(basename(rel, '.md'), folder), requirements: text, plan, source, requirementsPath: rel, planPath: rel };
  }
  const dir = isDir(path) ? path : dirname(path);
  const rel = posix(relative(root, dir));
  const files = readdirSync(dir);
  const of = (suffix) => files.filter((f) => f.endsWith(suffix)).map((f) => f.slice(0, -suffix.length));
  const keys = [...of('-requirements.md'), ...of('-plan.md')];
  if (!keys.length) throw new Error(`no spec files in ${rel}`);
  if (new Set(keys).size > 1 || keys.length > 2) throw new Error(`${rel} holds spec files of more than one key: ${[...new Set(keys)].join(', ')}`);
  const key = keys[0];
  const read = (suffix) => (existsSync(join(dir, `${key}-${suffix}.md`)) ? readFileSync(join(dir, `${key}-${suffix}.md`), 'utf8') : null);
  return { shape: 'folder', path: rel, dir: rel, key, requirements: read('requirements'), plan: read('plan'), requirementsPath: `${rel}/${key}-requirements.md`, planPath: `${rel}/${key}-plan.md` };
}

// A single file binds its source and requirements sections, so ticking a step never moves the digest.
function approvalDigest(root, spec) {
  if (spec.shape === 'file') {
    return git(root, ['hash-object', '--stdin'], JSON.stringify([spec.source, section(spec.plan, 'Requirements')])).trim();
  }
  const source = git(root, ['hash-object', '--', spec.requirementsPath]).trim();
  if (frontmatter(spec.requirements).source_format !== 'verbatim') return source;
  const requirements = section(spec.plan, 'Requirements');
  return git(root, ['hash-object', '--stdin'], JSON.stringify([source, requirements])).trim();
}

// A single-file record keeps its plan above and its captured source below: from the first
// "## Source as captured" to the end, the approval line aside, every line is source, so a heading the
// captured words carry is never read as the plan's. `plan` is the record without its source, null
// before planning; `source` is the lines under that heading.
export function recordParts(text) {
  const doc = layout(text);
  const footer = doc.footer >= 0 ? doc.footer : doc.lines.length;
  const at = doc.headings.find((h) => h.name === 'Source as captured' && h.at < footer)?.at ?? footer;
  const head = doc.lines.slice(0, at);
  const planned = layout(head.join('\n')).headings.some((h) => h.name === 'Requirements' || PLAN_SECTIONS.includes(h.name));
  const source = doc.lines.slice(at + 1, footer);
  return {
    plan: planned ? [...head, ...doc.lines.slice(footer)].join(doc.eol) : null,
    source: at < footer ? source.join(doc.eol) : null,
    eol: doc.eol,
  };
}

// A record's plan written back above its unchanged source, the approval line staying last.
export function joinRecord(plan, text) {
  const { eol } = recordParts(text);
  const source = layout(text);
  const at = source.headings.find((h) => h.name === 'Source as captured' && (source.footer < 0 || h.at < source.footer))?.at;
  const end = source.footer >= 0 ? source.footer : source.lines.length;
  const doc = layout(plan);
  const trim = (lines) => {
    const out = [...lines];
    while (out.length && !out.at(-1).trim()) out.pop();
    return out;
  };
  const head = trim(doc.footer >= 0 ? doc.lines.slice(0, doc.footer) : doc.lines);
  const footer = doc.footer >= 0 ? [doc.lines[doc.footer]] : [];
  const body = at === undefined ? [] : trim(source.lines.slice(at, end));
  return [...head, ...(body.length ? ['', ...body] : []), ...(footer.length ? ['', ...footer] : [])].join(eol) + eol;
}

// A plan kept in a pull request body (spec-discipline: no record below the threshold): the body's
// one "## Plan" section, every heading in it read back one level up. Null without one.
export function bodyPlan(body) {
  const doc = layout(body);
  const found = doc.headings.filter((h) => h.name === 'Plan');
  if (found.length > 1) throw new Error(`"## Plan" stands ${found.length} times in the body; keep one`);
  if (!found.length) return null;
  const start = found[0].at + 1;
  const end = doc.headings.find((h) => h.at > found[0].at)?.at ?? doc.lines.length;
  const lines = doc.lines.slice(start, end).map((l, i) => (!doc.fence[start + i] && /^#{3,6} /.test(l) ? l.slice(1) : l));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  return lines.join(doc.eol) + doc.eol;
}

// The body with `plan` under "## Plan": its frontmatter, title and approval line dropped and its
// sections one level down. A standing "## Plan" is replaced where it stands, every other line of
// the body kept as it was; without one, the section is added at the end.
export function withBodyPlan(body, plan) {
  const doc = layout(body);
  const source = layout(plan);
  const lines = source.lines
    .map((l, i) => ({ l, i }))
    .filter(({ l, i }) => i > source.fmEnd && i !== source.footer && (source.fence[i] || !/^# \S/.test(l)))
    .map(({ l, i }) => (!source.fence[i] && /^#{2,5} /.test(l) ? `#${l}` : l));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  const block = ['## Plan', '', ...lines];
  const found = doc.headings.filter((h) => h.name === 'Plan');
  if (found.length > 1) throw new Error(`"## Plan" stands ${found.length} times in the body; keep one`);
  const out = [...doc.lines];
  if (found.length) {
    const at = found[0].at;
    const end = doc.headings.find((h) => h.at > at)?.at ?? doc.lines.length;
    out.splice(at, end - at, ...block, ...(end < doc.lines.length ? [''] : []));
  } else {
    while (out.length && !out.at(-1).trim()) out.pop();
    out.push(...(out.length ? [''] : []), ...block);
  }
  while (out.length && !out.at(-1).trim()) out.pop();
  return out.join(doc.eol) + doc.eol;
}

// A single file split into a folder's two files: the requirements file keeps the frontmatter but
// `queue` and `status`, the title and the source; the plan gets those two keys, the title, the plan
// sections and the approval line. Before planning there is no plan.
export function splitRecord(text) {
  const doc = layout(text);
  const front = { requirements: [], plan: [] };
  let owner = front.requirements;
  for (const line of doc.fmEnd > 0 ? doc.lines.slice(1, doc.fmEnd) : []) {
    const key = line.match(/^([\w-]+):/)?.[1];
    if (key) owner = ['queue', 'status'].includes(key) ? front.plan : front.requirements;
    owner.push(line);
  }
  const { plan, source } = recordParts(text);
  const body = doc.lines.slice(doc.fmEnd + 1);
  const firstSection = body.findIndex((l) => /^## /.test(l));
  const titleAt = body.findIndex((l, i) => /^# \S/.test(l) && (firstSection < 0 || i < firstSection));
  const heading = titleAt >= 0 ? [body[titleAt], ''] : [];
  const sections = plan == null ? [] : plan.split(/\r?\n/).slice(doc.fmEnd + 1).filter((l, i) => i !== titleAt);
  while (sections.length && !sections[0].trim()) sections.shift();
  const fm = (lines) => (lines.length ? ['---', ...lines, '---'] : []);
  const file = (lines) => lines.join(doc.eol).replace(/\s*$/, '') + doc.eol;
  return {
    requirements: file([...fm(front.requirements), ...heading, ...(source == null ? [] : ['## Source as captured', ...source.split(/\r?\n/)])]),
    plan: plan == null ? null : file([...fm(front.plan), ...heading, ...sections]),
  };
}

// The archive's date folder for profile spec_grouping, from the key's date when the key is dated
// (spec_folder date-id or date-slug), else from `today`.
export function groupFolder(grouping = 'flat', key = '', folder = 'number', today = new Date().toISOString().slice(0, 10)) {
  const dated = ['date-id', 'date-slug'].includes(folder) && /^\d{6}/.test(key);
  const year = dated ? `20${key.slice(0, 2)}` : today.slice(0, 4);
  const quarter = `Q${Math.ceil(Number(dated ? key.slice(2, 4) : today.slice(5, 7)) / 3)}`;
  const groups = { flat: '', none: '', yearly: year, quarterly: `${year}-${quarter}`, 'year-quarter': `${year}/${quarter}` };
  if (!(grouping in groups)) throw new Error(`spec_grouping ${grouping} is not flat, yearly, quarterly or year-quarter`);
  return groups[grouping];
}

function options(args) {
  const out = { positional: [] };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--active' || args[i] === '--ready') {
      out[args[i].slice(2)] = true;
      continue;
    }
    const flag = args[i].match(/^--(from|base|feature|body)$/)?.[1];
    if (flag) {
      if (!args[i + 1]?.trim() || args[i + 1].startsWith('--')) throw new Error(`--${flag} needs a value`);
      out[flag] = args[(i += 1)];
    } else if (args[i].startsWith('--')) throw new Error(`unknown option ${args[i]}`);
    else out.positional.push(args[i]);
  }
  return out;
}

const USAGE = 'usage: spec.mjs list [--active] [--feature <name>] [--ready] | resolve|digest|status|check|open-questions <spec> | delivered [--base <ref>] | move-question <spec> <n> --from <file> | replace-section <spec> <heading> --from <file> | promote <spec> | archive <spec> | body-plan --body <file> --from <plan file> | status|check|open-questions --body <file> | move-question --body <file> <n> --from <file> | replace-section --body <file> <heading> --from <file>';

export async function main(argv, root = process.cwd()) {
  const [command, ...rest] = argv;
  const opts = options(rest);
  const roots = layerRoots(root);
  const profile = readProfile(roots);
  const specs = specRoots(root, profile);
  if (command === 'list') {
    if (opts.positional.length || opts.base || opts.from) throw new Error(USAGE);
    for (const path of records(root, specs, { activeOnly: opts.active, base: opts.active ? archiveBase(root, profile, specs) : null, folder: profile.spec_folder })) {
      if (opts.feature || opts.ready) {
        const spec = resolveSpec(root, path, specs, profile.spec_folder);
        const plan = frontmatter(spec.plan);
        if (opts.feature && (plan.feature ?? frontmatter(spec.requirements).feature) !== opts.feature) continue;
        if (opts.ready && plan.queue !== 'ready') continue;
      }
      console.log(path);
    }
    return 0;
  }
  if (opts.active || opts.ready || opts.feature !== undefined) throw new Error(USAGE);
  if (command === 'delivered') {
    const base = opts.base ?? 'origin/HEAD';
    const mergeBase = git(root, ['merge-base', base, 'HEAD']).trim();
    if (!mergeBase) throw new Error(`no merge-base between ${base} and HEAD`);
    const changed = git(root, ['diff', '--name-status', '-z', '-M', '--relative', mergeBase, '--', ...specs.keys()]).split('\0');
    const pairs = [];
    for (let i = 0; i < changed.length - 1; ) {
      const code = changed[i];
      if (/^[RC]/.test(code)) pairs.push([changed[i + 1], changed[i + 2]]);
      else if (code !== 'D') pairs.push([changed[i + 1], changed[i + 1]]);
      i += /^[RC]/.test(code) ? 3 : 2;
    }
    for (const path of git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...specs.keys()]).split('\0').filter(Boolean)) pairs.push([null, path]);
    const keys = new Set();
    for (const [before, after] of pairs) {
      const folder = after.endsWith('-plan.md');
      if (!existsSync(join(root, after)) || !(folder || isRecordFile(join(root, after)))) continue;
      const plan = (text) => (folder || text == null ? text : recordParts(text).plan ?? '');
      if (delivers(plan(before && atRevision(root, mergeBase, before)), plan(readFileSync(join(root, after), 'utf8')))) keys.add(folder ? posix(dirname(after)) : after);
    }
    for (const key of [...keys].sort()) console.log(key);
    return 0;
  }
  let bodySpec = null;
  if (opts.body) {
    const allowed = ['body-plan', 'status', 'check', 'open-questions', 'move-question', 'replace-section'];
    if (!allowed.includes(command)) throw new Error(USAGE);
    const path = resolve(root, opts.body);
    const text = readFileSync(path, 'utf8');
    if (command === 'body-plan') {
      if (opts.positional.length || !opts.from) throw new Error(USAGE);
      const plan = readFileSync(resolve(root, opts.from), 'utf8');
      if (!layout(plan).headings.some((h) => PLAN_SECTIONS.includes(h.name) || h.name === 'Requirements')) throw new Error(`${opts.from} holds no plan section; an empty plan never replaces one`);
      writeFileSync(path, withBodyPlan(text, plan));
      console.log(`"## Plan" written in ${opts.body}`);
      return 0;
    }
    opts.positional.unshift(null);
    bodySpec = { shape: 'body', path: opts.body, planPath: opts.body, dir: null, key: 'body', requirements: null, plan: bodyPlan(text), write: (plan) => writeFileSync(path, withBodyPlan(text, plan)) };
  }
  const [arg, ...more] = opts.positional;
  if ((!arg && !opts.body) || !['resolve', 'digest', 'status', 'check', 'open-questions', 'move-question', 'replace-section', 'promote', 'archive'].includes(command)) throw new Error(USAGE);
  const spec = opts.body ? bodySpec : resolveSpec(root, arg, specs, profile.spec_folder);
  if (command === 'resolve' || command === 'digest') {
    console.log(command === 'resolve' ? spec.path : approvalDigest(root, spec));
    return 0;
  }
  // A plan in a pull request body carries no approval line and no written status: its ticks decide.
  const status = () => (opts.body ? specStatus(spec) : specStatus(spec, { approval: profile.approval, mode: profile.execution_mode, digest: () => approvalDigest(root, spec) }));
  if (command === 'status') {
    console.log(status());
    return 0;
  }
  const guard = !opts.body && ['move-question', 'replace-section', 'promote', 'archive'].includes(command) ? archiveGuard(root, specs, archiveBase(root, profile, specs)) : null;
  if (guard && (guard.archived(join(root, spec.path)) || guard.archived(join(root, spec.planPath)))) throw new Error(`archived spec ${spec.path} is read-only`);
  if (command === 'promote') {
    if (spec.shape !== 'file') throw new Error(`${spec.path} is already a folder`);
    const target = posix(join(spec.dir, basename(spec.path, '.md')));
    if (existsSync(join(root, target))) throw new Error(`${target} already exists`);
    const { requirements, plan } = splitRecord(spec.requirements);
    mkdirSync(join(root, target), { recursive: true });
    writeFileSync(join(root, target, `${spec.key}-requirements.md`), requirements);
    if (plan) writeFileSync(join(root, target, `${spec.key}-plan.md`), plan);
    unlinkSync(join(root, spec.path));
    console.log(target);
    return 0;
  }
  if (command === 'archive') {
    const archive = [...specs].find(([, archived]) => archived)?.[0];
    if (!archive) throw new Error('the profile names no spec_archive_dirs root');
    if (guard.inside(join(root, spec.path))) throw new Error(`${spec.path} is already under an archive root`);
    const state = status();
    if (!/^(completed|cancelled|superseded)/.test(state)) throw new Error(`${spec.path} reads ${state}; only a completed, cancelled or superseded spec moves to the archive`);
    const target = posix(join(archive, groupFolder(profile.spec_grouping || 'flat', spec.key, profile.spec_folder), basename(spec.path)));
    if (existsSync(join(root, target))) throw new Error(`${target} already exists`);
    mkdirSync(dirname(join(root, target)), { recursive: true });
    renameSync(join(root, spec.path), join(root, target));
    console.log(target);
    return 0;
  }
  if (!spec.plan) throw new Error(`no plan in ${spec.path}; spec-plan writes it`);
  if (command === 'open-questions') {
    const { questions, malformed, circular } = openQuestions(spec.plan);
    for (const q of questions) console.log(`${q.number}. ${q.text}${q.waitsOn.length ? ` (waits on ${q.waitsOn.join(', ')})` : ''}`);
    console.log(`${questions.length} open`);
    for (const line of malformed) console.error(`spec: not a numbered question or one of its nested lines: ${line}`);
    if (circular.length) console.error(`spec: the "Depends on:" lines of questions ${circular.join(', ')} form a cycle`);
    return malformed.length || circular.length ? 1 : 0;
  }
  if (command === 'move-question' || command === 'replace-section') {
    if (!more[0] || !opts.from) throw new Error(USAGE);
    const input = readFileSync(resolve(root, opts.from), 'utf8');
    const number = Number(more[0]);
    if (command === 'move-question' && !(Number.isInteger(number) && number > 0)) throw new Error(`${more[0]} is not a question number`);
    const plan = command === 'move-question' ? moveQuestion(spec.plan, number, input) : replaceSection(spec.plan, more.join(' '), input);
    if (spec.write) spec.write(plan);
    else writeFileSync(join(root, spec.planPath), spec.shape === 'file' ? joinRecord(plan, spec.requirements) : plan);
    console.log(command === 'move-question' ? `question ${number} moved under "## Answered questions" in ${spec.planPath}` : `"## ${more.join(' ').replace(/^#+\s*/, '')}" replaced in ${spec.planPath}`);
    return 0;
  }
  const lookup = (kind, file) => roots[kind].map((r) => join(r, file)).findLast(existsSync);
  // Outside a repository git refuses here, since the lost-line check needs the last commit.
  const remotes = ['origin', ...git(root, ['remote']).split(/\r?\n/).filter(Boolean)];
  const problems = [
    ...checkPlan(spec, {
      exists: (path) => existsSync(join(root, path)),
      skillExists: (name) => Boolean(lookup('skills', join(name, 'SKILL.md'))),
      agentWrites: (name) => {
        const path = lookup('agents', `${name}.md`);
        // readonly and runner agents do not write. full does, and so does an agent with no access,
        // which the engine renders as full.
        if (!path) return false;
        const { access } = frontmatter(readFileSync(path, 'utf8'));
        return access !== 'readonly' && access !== 'runner';
      },
      remotes,
      itemRef: itemRefPattern(profile.tracker_item_ref),
    }),
    ...(opts.body ? [] : lostLines(((text) => (spec.shape === 'file' && text != null ? recordParts(text).plan : text))(atRevision(root, 'HEAD', spec.planPath)), spec.plan)),
  ];
  if (profile.spec_checks && profile.spec_checks !== 'none') {
    const checks = (await import(pathToFileURL(resolve(root, profile.spec_checks)).href)).default;
    if (typeof checks !== 'function') throw new Error(`${profile.spec_checks} has no default export function`);
    const extra = await checks({ dir: spec.dir, key: spec.key, shape: spec.shape, path: spec.path, requirements: spec.requirements, plan: spec.plan });
    if (!Array.isArray(extra)) throw new Error(`${profile.spec_checks} returned no array of problems`);
    problems.push(...extra);
  }
  for (const p of problems) console.log(`- ${p}`);
  console.log(problems.length ? `${problems.length} problem(s)` : 'check: ok');
  return problems.length ? 1 : 0;
}

const entry = (() => {
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return null;
  }
})();
if (entry === import.meta.url) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (err) {
    console.error(`spec: ${err.message}`);
    process.exitCode = 2;
  }
}
