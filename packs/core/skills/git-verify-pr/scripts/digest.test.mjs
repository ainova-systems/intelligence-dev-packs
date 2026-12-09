import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digestOf, digests, globRegExp, main, matchedQaLines, parseArgs, parseDigestExclude, qaEntries } from './digest.mjs';

const BODY = ['## Why', '', 'Because.', '', '## Manual Verification', '', '1. Run it.', '', '## Deployment notes', '', 'None'].join('\n');
const SECTION = 'Manual Verification';

test('the body digest leaves the verification section out, heading included, and the steps digest is only that section', () => {
  const d = digests(BODY, { section: SECTION });
  assert.equal(d.steps, digestOf(['', '1. Run it.', '']));
  assert.equal(d.body, digestOf(['## Why', '', 'Because.', '', '## Deployment notes', '', 'None']));
  // The mistake this script exists to prevent: digesting the whole body as the body digest.
  assert.notEqual(d.body, digestOf(BODY.split('\n')));
});

test('editing the steps leaves the body digest alone, and a CRLF body digests like its LF form', () => {
  const edited = BODY.replace('1. Run it.', '1. Run it twice.');
  assert.equal(digests(edited, { section: SECTION }).body, digests(BODY, { section: SECTION }).body);
  assert.notEqual(digests(edited, { section: SECTION }).steps, digests(BODY, { section: SECTION }).steps);
  assert.deepEqual(digests(BODY.replace(/\n/g, '\r\n'), { section: SECTION }), digests(BODY, { section: SECTION }));
});

test('without the verification heading the steps digest is none and the body digest covers everything', () => {
  assert.deepEqual(digests(BODY, { section: 'Testing' }), { steps: 'none', body: digestOf(BODY.split('\n')) });
});

test('digest_exclude blocks are removed before either digest, and a start without an end removes nothing', () => {
  const blocks = parseDigestExclude('`<!-- ci:start -->` .. `<!-- ci:end -->`');
  const withBlock = BODY.replace('Because.', 'Because.<!-- ci:start -->run 41<!-- ci:end -->');
  assert.deepEqual(digests(withBlock, { section: SECTION, exclude: blocks }), digests(BODY, { section: SECTION }));
  const unclosed = BODY.replace('Because.', 'Because.<!-- ci:start -->');
  assert.notEqual(digests(unclosed, { section: SECTION, exclude: blocks }).body, digests(BODY, { section: SECTION }).body);
  assert.deepEqual(parseDigestExclude('none'), []);
  assert.throws(() => parseDigestExclude('<!-- a --> .. <!-- b -->'), /backticked/);
});

test('standing checks whose globs match a file join the steps digest, without their Why line', () => {
  const qa = ['# Standing checks', '', '- **`src/api/**`** - call the endpoint', '  and read the log', '  - *Why*: it broke once', '- **`docs/*.md`** - render it'].join('\n');
  const lines = matchedQaLines(qaEntries(qa), ['src/api/v1/orders.ts']);
  assert.deepEqual(lines, ['- **`src/api/**`** - call the endpoint', '  and read the log']);
  assert.equal(digests(BODY, { section: SECTION, qaLines: lines }).steps, digestOf(['', '1. Run it.', '', ...lines]));
  assert.ok(globRegExp('docs/*.md').test('docs/a.md'));
  assert.ok(!globRegExp('docs/*.md').test('docs/sub/a.md'));
});

test('a standing check written in two paragraphs is read to its Why line, and one without a Why line to the next entry', () => {
  const qa = ['- **`api/**`** - first paragraph', '', '  second paragraph', '  - *Why*: reason', '- **`web/**`** - no reason given', '', '## Other'].join('\n');
  const [api, web] = qaEntries(qa);
  assert.deepEqual(api.lines, ['- **`api/**`** - first paragraph', '', '  second paragraph']);
  assert.deepEqual(web.lines, ['- **`web/**`** - no reason given']);
});

test('main reads the body from the forge, prints both digests, and passes the profile values through', () => {
  const calls = [];
  const out = [];
  const read = (args) => {
    calls.push(args);
    return `${BODY}\n`;
  };
  const d = main(['#27', '--section', SECTION, '--exclude', 'none'], { read, print: (l) => out.push(l) });
  assert.deepEqual(calls, [['pr', 'view', '27', '--json', 'body', '--jq', '.body']]);
  assert.deepEqual(out, [`steps: ${d.steps}`, `body: ${d.body}`]);
  assert.deepEqual(d, digests(BODY, { section: SECTION }));
});

test('arguments: defaults, a missing value and an unknown argument', () => {
  assert.deepEqual(parseArgs([]), { pr: null, section: 'Manual Verification', exclude: 'none', qaChecks: null, bodyFile: null });
  assert.throws(() => parseArgs(['--section']), /needs a value/);
  assert.throws(() => parseArgs(['--steps']), /unknown argument/);
});
