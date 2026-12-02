#!/usr/bin/env node
// `git-commit-push` step 6: makes the commit and checks it carries exactly what was meant. Node and
// git only, with no shell, so it runs the same on Linux, macOS and Windows.
//
//   node commit.mjs (-m <message> | -F <file>) [--] <path>...
//
// Ordinary commit: `git commit --only` of the named paths, so anything else staged stays out.
// A merge, cherry-pick or revert in progress: git refuses a partial commit there, so the
// named paths are staged and the whole index is committed as the operation's commit - the merge
// message git prepared when neither -m nor -F is given. A named path still holding a conflict
// marker, any path still unmerged, or a staged file holding a marker stops it before it commits.
// A cherry-pick or revert of several commits exits 1 after the commit, naming its `--continue`. A rebase in
// progress stops it: a rebase finishes with `git rebase --continue`. A -F file is read from where
// the script was started.
//
// Afterwards the commit's files against its first parent must equal the named paths (ordinary) or
// the index it committed (operation); a difference is printed and exits 1, the commit kept.
//
// Exit codes: 0 committed and checked; 1 stopped or the check failed, with the reason.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, posix, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const OPERATIONS = [
  ['MERGE_HEAD', 'merge'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'],
  ['REVERT_HEAD', 'revert'],
];
const REBASE = ['rebase-merge', 'rebase-apply'];
const MARKER = /^(<{7}|>{7})( |$)/m;
const MARKER_GREP = '^(<{7}|>{7})( |$)';

function git(args, { allowFail = false } = {}) {
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (res.error) throw res.error;
  if (res.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(' ')} failed: ${(res.stderr || res.stdout).trim()}`);
  }
  return res;
}

// Paths from a `-z` listing: NUL-separated and unquoted, so a name with spaces or non-ASCII
// letters reads as written.
const names = (out) => out.split('\0').filter(Boolean);

export function parseArgs(argv) {
  const out = { message: [], paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      out.paths.push(...argv.slice(i + 1));
      break;
    }
    if (a === '-m' || a === '-F') {
      if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`);
      if (out.message.length) throw new Error('give one message: -m or -F, once');
      out.message = [a, argv[++i]];
    } else if (a.startsWith('-')) {
      throw new Error(`unknown option ${a}`);
    } else {
      out.paths.push(a);
    }
  }
  return out;
}

const gitPathExists = (marker) => existsSync(git(['rev-parse', '--path-format=absolute', '--git-path', marker]).stdout.trim());

// The operation in progress in this checkout, or null.
export function operation() {
  if (REBASE.some(gitPathExists)) return 'rebase';
  for (const [marker, name] of OPERATIONS) if (gitPathExists(marker)) return name;
  return null;
}

// Paths the commit at HEAD carries against its first parent (all of its tree for a root commit).
export function carried() {
  const parent = git(['rev-parse', '--verify', '--quiet', 'HEAD^1'], { allowFail: true }).status === 0;
  const args = parent
    ? ['diff-tree', '-r', '-z', '--name-only', '--no-renames', 'HEAD^1', 'HEAD']
    : ['diff-tree', '-r', '-z', '--root', '--no-commit-id', '--name-only', '--no-renames', 'HEAD'];
  return names(git(args).stdout).sort();
}

// A path as git names it from the repository root. A relative path joins git's own prefix for the
// working directory, so a short (8.3) Windows name in the directory cannot misplace it.
export function fromRoot(root, prefix, path) {
  const p = path.split('\\').join('/');
  if (isAbsolute(path)) return relative(root, path).split('\\').join('/');
  return posix.normalize(`${prefix}${p}`).replace(/^\.\//, '');
}

function main(argv) {
  const { message, paths } = parseArgs(argv);
  if (message[0] === '-F') message[1] = resolve(message[1]);
  const root = git(['rev-parse', '--show-toplevel']).stdout.trim();
  const prefix = git(['rev-parse', '--show-prefix']).stdout.trim();
  const named = [...new Set(paths.map((p) => fromRoot(root, prefix, p)))].sort();
  process.chdir(root);
  const op = operation();
  if (op === 'rebase') throw new Error('a rebase is in progress - it finishes with git rebase --continue (git-resolve-conflicts), not a commit');

  let expected;
  if (op) {
    const marked = named.filter((p) => existsSync(p) && statSync(p).isFile() && MARKER.test(readFileSync(p, 'utf8')));
    if (marked.length) throw new Error(`conflict markers left in ${marked.join(', ')} - resolve them first (git-resolve-conflicts)`);
    if (named.length) git(['add', '--', ...named]);
    const conflicted = names(git(['diff', '-z', '--name-only', '--diff-filter=U']).stdout);
    if (conflicted.length) throw new Error(`a ${op} is in progress with paths still in conflict: ${conflicted.join(', ')} - resolve them first (git-resolve-conflicts)`);
    expected = names(git(['diff', '--cached', '-z', '--name-only', '--no-renames', 'HEAD']).stdout).sort();
    const staged = names(git(['diff', '--cached', '-z', '--name-only', '--no-renames', '--diff-filter=d', 'HEAD']).stdout);
    // One search of the index, never a file read into memory; a match outside what is staged is
    // someone's text about markers, not a conflict.
    // `-a` searches a file .gitattributes marks binary too, such as a lockfile; exit 1 is no match.
    const search = git(['grep', '--cached', '-lz', '-a', '-E', MARKER_GREP], { allowFail: true });
    if (search.status > 1) throw new Error(`git grep failed: ${search.stderr.trim()}`);
    const withMarkers = new Set(names(search.stdout));
    const stagedMarked = staged.filter((p) => withMarkers.has(p));
    if (stagedMarked.length) throw new Error(`conflict markers staged in ${stagedMarked.join(', ')} - resolve them first (git-resolve-conflicts)`);
    git(['commit', ...(message.length ? message : ['--no-edit'])]);
  } else {
    if (!named.length) throw new Error('name the paths this commit carries');
    if (!message.length) throw new Error('give the message: -m <message> or -F <file>');
    expected = named;
    git(['commit', '--only', ...message, '--', ...named]);
  }

  const sha = git(['rev-parse', '--short', 'HEAD']).stdout.trim();
  const got = carried();
  const missing = expected.filter((p) => !got.includes(p));
  const extra = got.filter((p) => !expected.includes(p));
  console.log(`committed ${sha}${op ? ` as the ${op} commit` : ''}: ${got.length} path(s)`);
  if ((op === 'cherry-pick' || op === 'revert') && gitPathExists('sequencer/todo')) {
    console.error(`the ${op} has more commits to apply: git ${op} --continue, then the gates again, before pushing`);
    return 1;
  }
  if (missing.length || extra.length) {
    if (missing.length) console.error(`not in the commit: ${missing.join(', ')}`);
    if (extra.length) console.error(`in the commit but not meant: ${extra.join(', ')}`);
    return 1;
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`STOP: ${err.message}`);
    process.exitCode = 1;
  }
}
