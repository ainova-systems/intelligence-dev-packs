// Runs commit.mjs against throwaway repositories: an ordinary commit of named paths, and the
// commits git refuses to make partially - a merge and a cherry-pick after their conflicts resolve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromRoot, parseArgs } from './commit.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'commit.mjs');

function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'commit-push-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_EDITOR: 'true' } });
    return { code: res.status, out: `${res.stdout}${res.stderr}`.trim() };
  };
  const write = (file, text) => writeFileSync(join(dir, file), `${text}\n`);
  const commit = (...args) => {
    const cwd = args[0]?.cwd ? join(dir, args.shift().cwd) : dir;
    const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', env: { ...process.env, GIT_EDITOR: 'true' } });
    return { code: res.status, out: `${res.stdout}${res.stderr}` };
  };
  git('init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git('config', k, v);
  write('f', 'base');
  git('add', 'f');
  git('commit', '-q', '-m', 'Base');
  return { dir, git, write, commit };
}

// A merge of `side` into `main` that conflicts on f; main also adds g.
function conflictedMerge(t) {
  const r = repo(t);
  r.git('switch', '-q', '-c', 'side');
  r.write('f', 'side');
  r.write('h', 'side only');
  r.git('add', 'f', 'h');
  r.git('commit', '-q', '-m', 'Side');
  r.git('switch', '-q', 'main');
  r.write('f', 'main');
  r.write('g', 'main only');
  r.git('add', 'f', 'g');
  r.git('commit', '-q', '-m', 'Main');
  assert.notEqual(r.git('merge', 'side').code, 0, 'the merge must conflict');
  return r;
}

test('an ordinary commit carries the named paths and leaves another staged path out', (t) => {
  const r = repo(t);
  r.write('f', 'changed');
  r.write('other', 'staged elsewhere');
  r.git('add', 'other');
  const res = r.commit('-m', 'Changed f', '--', 'f');
  assert.equal(res.code, 0, res.out);
  assert.equal(r.git('show', '--name-only', '--format=', 'HEAD').out, 'f');
  assert.match(r.git('status', '--porcelain').out, /^A {2}other$/m);
});

test('a resolved merge commits as a merge with both parents, its paths checked against the first parent', (t) => {
  const r = conflictedMerge(t);
  r.write('f', 'resolved');
  const res = r.commit('-m', 'Merged side into main', '--', 'f');
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /as the merge commit/);
  assert.equal(r.git('rev-list', '--parents', '-n', '1', 'HEAD').out.split(' ').length, 3);
  assert.equal(r.git('log', '-1', '--format=%s').out, 'Merged side into main');
  assert.deepEqual(r.git('diff', '--name-only', 'HEAD^1', 'HEAD').out.split('\n'), ['f', 'h']);
  assert.equal(r.git('status', '--porcelain').out, '');
});

test('a resolved merge without a message keeps the message git prepared', (t) => {
  const r = conflictedMerge(t);
  r.write('f', 'resolved');
  const res = r.commit('--', 'f');
  assert.equal(res.code, 0, res.out);
  assert.equal(r.git('log', '-1', '--format=%s').out, "Merge branch 'side'");
});

test('a merge with a path still in conflict stops before committing', (t) => {
  const r = conflictedMerge(t);
  const head = r.git('rev-parse', 'HEAD').out;
  const res = r.commit('-m', 'Merged side into main');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /STOP: a merge is in progress with paths still in conflict: f/);
  assert.equal(r.git('rev-parse', 'HEAD').out, head);
});

test('a named path still holding conflict markers stops before it is staged', (t) => {
  const r = conflictedMerge(t);
  const res = r.commit('-m', 'Merged side into main', '--', 'f');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /STOP: conflict markers left in f/);
  assert.match(r.git('status', '--porcelain').out, /^UU f$/m, 'f must stay unmerged');
});

test('a resolved cherry-pick commits the whole index', (t) => {
  const r = repo(t);
  r.git('switch', '-q', '-c', 'pick');
  r.write('f', 'picked');
  r.git('commit', '-q', '-am', 'Picked change');
  r.git('switch', '-q', 'main');
  r.write('f', 'main');
  r.git('commit', '-q', '-am', 'Main');
  assert.notEqual(r.git('cherry-pick', 'pick').code, 0, 'the cherry-pick must conflict');
  r.write('f', 'resolved');
  const res = r.commit('-m', 'Picked change', '--', 'f');
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /as the cherry-pick commit/);
  assert.equal(r.git('show', '--name-only', '--format=', 'HEAD').out, 'f');
});

test('parseArgs takes one message and the paths, with or without --', () => {
  assert.deepEqual(parseArgs(['-m', 'Msg', '--', 'a', '-b']), { message: ['-m', 'Msg'], paths: ['a', '-b'] });
  assert.deepEqual(parseArgs(['-F', 'msg.txt', 'a']), { message: ['-F', 'msg.txt'], paths: ['a'] });
  assert.throws(() => parseArgs(['-m', 'a', '-m', 'b']), /one message/);
  assert.throws(() => parseArgs(['-m']), /needs a value/);
});

test('a path named from a subdirectory is committed under its path from the root', (t) => {
  const r = repo(t);
  mkdirSync(join(r.dir, 'sub'));
  r.write('sub/a', 'new');
  r.git('add', 'sub/a');
  const res = r.commit({ cwd: 'sub' }, '-m', 'Added a', '--', 'a');
  assert.equal(res.code, 0, res.out);
  assert.equal(r.git('show', '--name-only', '--format=', 'HEAD').out, 'sub/a');
});

test('fromRoot joins git\'s prefix and normalizes either separator', () => {
  assert.equal(fromRoot('/repo', '', 'f'), 'f');
  assert.equal(fromRoot('/repo', 'sub/', '..\\g'), 'g');
  assert.equal(fromRoot('/repo', 'sub/', './x/y'), 'sub/x/y');
});

test('a message file named from a subdirectory is read from there', (t) => {
  const r = repo(t);
  mkdirSync(join(r.dir, 'sub'));
  r.write('sub/a', 'new');
  r.write('sub/msg.txt', 'Added a with `quotes` "here"');
  r.git('add', 'sub/a');
  const res = r.commit({ cwd: 'sub' }, '-F', 'msg.txt', '--', 'a');
  assert.equal(res.code, 0, res.out);
  assert.equal(r.git('log', '-1', '--format=%s').out, 'Added a with `quotes` "here"');
});

test('a rebase in progress stops without committing and names git rebase --continue', (t) => {
  const r = repo(t);
  r.git('switch', '-q', '-c', 'topic');
  r.write('f', 'topic');
  r.git('commit', '-q', '-am', 'Topic');
  r.git('switch', '-q', 'main');
  r.write('f', 'main');
  r.git('commit', '-q', '-am', 'Main');
  r.git('switch', '-q', 'topic');
  assert.notEqual(r.git('rebase', 'main').code, 0, 'the rebase must conflict');
  r.write('f', 'resolved');
  const head = r.git('rev-parse', 'HEAD').out;
  const res = r.commit('-m', 'Topic', '--', 'f');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /STOP: a rebase is in progress - it finishes with git rebase --continue/);
  assert.equal(r.git('rev-parse', 'HEAD').out, head);
});

test('a merge whose staged file still holds markers stops, even when that file is not named', (t) => {
  const r = conflictedMerge(t);
  r.git('add', 'f');
  const head = r.git('rev-parse', 'HEAD').out;
  const res = r.commit('-m', 'Merged side into main');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /STOP: conflict markers staged in f/);
  assert.equal(r.git('rev-parse', 'HEAD').out, head);
});

test('a path with non-ASCII letters and a space passes the check after an ordinary commit', (t) => {
  const r = repo(t);
  r.write('café menu.txt', 'new');
  r.git('add', 'café menu.txt');
  const res = r.commit('-m', 'Added the menu', '--', 'café menu.txt');
  assert.equal(res.code, 0, res.out);
});

test('a cherry-pick of several commits stopped on the first exits 1 after committing it and names --continue', (t) => {
  const r = repo(t);
  r.git('switch', '-q', '-c', 'pick');
  r.write('f', 'picked');
  r.git('commit', '-q', '-am', 'First pick');
  r.write('g', 'second');
  r.git('add', 'g');
  r.git('commit', '-q', '-m', 'Second pick');
  r.git('switch', '-q', 'main');
  r.write('f', 'main');
  r.git('commit', '-q', '-am', 'Main');
  assert.notEqual(r.git('cherry-pick', 'pick~1', 'pick').code, 0, 'the first pick must conflict');
  r.write('f', 'resolved');
  const res = r.commit('-m', 'First pick', '--', 'f');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /the cherry-pick has more commits to apply: git cherry-pick --continue/);
  assert.equal(r.git('log', '-1', '--format=%s').out, 'First pick');
});

test('a merge that brings in a file over a megabyte commits', (t) => {
  const r = repo(t);
  r.git('switch', '-q', '-c', 'side');
  r.write('f', 'side');
  r.write('big', 'x'.repeat(2 * 1024 * 1024));
  r.git('add', 'f', 'big');
  r.git('commit', '-q', '-m', 'Side');
  r.git('switch', '-q', 'main');
  r.write('f', 'main');
  r.git('commit', '-q', '-am', 'Main');
  assert.notEqual(r.git('merge', 'side').code, 0, 'the merge must conflict');
  r.write('f', 'resolved');
  const res = r.commit('-m', 'Merged side into main', '--', 'f');
  assert.equal(res.code, 0, res.out);
  assert.deepEqual(r.git('diff', '--name-only', 'HEAD^1', 'HEAD').out.split('\n'), ['big', 'f']);
});

test('staged markers in a file .gitattributes marks binary still stop the merge', (t) => {
  const r = repo(t);
  r.write('.gitattributes', 'f binary');
  r.git('add', '.gitattributes');
  r.git('commit', '-q', '-m', 'Attributes');
  r.git('switch', '-q', '-c', 'side');
  r.write('f', 'side');
  r.git('commit', '-q', '-am', 'Side');
  r.git('switch', '-q', 'main');
  r.write('f', 'main');
  r.git('commit', '-q', '-am', 'Main');
  r.git('merge', 'side');
  r.write('f', '<<<<<<< HEAD\nmain\n=======\nside\n>>>>>>> side');
  r.git('add', 'f');
  const res = r.commit('-m', 'Merged side into main');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /STOP: conflict markers staged in f/);
});

test('a marker search that fails stops the merge instead of reading as no markers', (t) => {
  const r = conflictedMerge(t);
  r.write('f', 'resolved');
  r.git('config', 'grep.threads', 'abc');
  const head = r.git('rev-parse', 'HEAD').out;
  const res = r.commit('-m', 'Merged side into main', '--', 'f');
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /STOP: git grep failed/);
  assert.equal(r.git('rev-parse', 'HEAD').out, head);
});
