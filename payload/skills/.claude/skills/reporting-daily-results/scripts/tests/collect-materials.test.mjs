#!/usr/bin/env node
// 目的: collect-materials.mjs が、当日のファイル、当日のコミットのファイル、ほかのセッションの当日の文だけを集め、フォルダを読めないときと引数の誤りに 2、書けない先に 5 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../collect-materials.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { collect, recordDirs } from '../collect-materials.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'collect-materials.mjs');
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'collect-materials-')));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 1);
const yesterday = new Date(today.getTime() - 2000);
let n = 0;
const place = () => { const d = path.join(TMP, `w${n += 1}`); fs.mkdirSync(d); return d; };
const put = (file, body, at) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); if (at) fs.utimesSync(file, at, at); };
const row = (type, content, at = today) => JSON.stringify({ type, timestamp: at.toISOString(), message: { content } });

test('当日に更新されたファイルだけを、.git、.tools、node_modules とリンクを除いて、フォルダからの相対パスで集める', () => {
  const d = place();
  put(path.join(d, '調査/差し戻し.md'), 'a');
  put(path.join(d, '前の日.md'), 'b', yesterday);
  for (const f of ['.git/HEAD', 'スキル/.tools/a.js', 'node_modules/b/index.js']) put(path.join(d, f), 'c');
  fs.symlinkSync(path.join(d, '調査/差し戻し.md'), path.join(d, 'リンク.md'));
  assert.deepEqual(collect(d, { home: TMP }).材料.更新されたファイル, ['調査/差し戻し.md']);
});

test('当日のコミットのファイルは、更新日が前の日でも、リポジトリの根からのパスで集め、消えたファイルは除き、ほかの人だけのコミットを分ける', () => {
  const root = place();
  put(path.join(root, 'docs/決定.md'), 'a', yesterday);
  put(path.join(root, 'docs/人の.md'), 'a', yesterday);
  put(path.join(root, 'sub/前.md'), 'b', yesterday);
  const bin = path.join(TMP, 'bin');
  // 本物のコミットを作らずに確かめるため、決まった出力を返す git を PATH の先頭に置く
  put(path.join(bin, 'git'), `#!/usr/bin/env node\nconst has = (w) => process.argv.includes(w);\nconsole.log(has('rev-parse') ? ${JSON.stringify(root)} : has('config') ? 'me' : '\\x01me\\ndocs/決定.md\\n\\n\\x01you\\ndocs/決定.md\\ndocs/人の.md\\ndocs/消えた.md\\n');\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${before}`;
  let got;
  try { got = collect(path.join(root, 'sub'), { home: TMP }).材料; } finally { process.env.PATH = before; }
  assert.deepEqual(got.更新されたファイル, [`${root}/docs/人の.md`, `${root}/docs/決定.md`]);
  assert.deepEqual(got.ほかの人だけがコミットしたファイル, [`${root}/docs/人の.md`]);
});

test('ほかのセッションの、当日のユーザーと AI の文だけを集める', () => {
  const d = place();
  const rec = recordDirs([d], TMP)[0];
  put(path.join(rec, 'a.jsonl'), [
    row('user', '前の日の文', yesterday),
    row('user', '順序は A、B にします'),
    row('assistant', [{ type: 'text', text: '原因は欄の説明でした\n\n説明を足します' }, { type: 'tool_use', name: 'x', input: {} }]),
    row('user', [{ type: 'tool_result', content: '道具の結果' }]),
    row('system', '仕組みの文'),
    '{"書きかけ',
  ].join('\n'));
  put(path.join(rec, 'now.jsonl'), row('user', '実行中の会話'));
  put(path.join(rec, 'old.jsonl'), row('user', '更新日が前の日'), yesterday);
  put(path.join(rec, 'sub/agent.jsonl'), row('user', '下のフォルダ'));
  const warned = [];
  const got = collect(d, { home: TMP, currentId: 'now', warn: (m) => warned.push(m) }).発言.発言;
  assert.deepEqual(got, [
    { セッション: 1, 話した人: 'ユーザー', 文: ['順序は A、B にします'] },
    { セッション: 1, 話した人: 'AI', 文: ['原因は欄の説明でした', '説明を足します'] },
  ]);
  assert.equal(warned.length, 1);
});

test('会話の記録のフォルダの名前は、英数字でない文字を - に変えた名前と、/ と . だけを変えた名前の両方を探す', () => {
  const names = recordDirs(['/w/個人_a.b'], '/h').map((p) => path.basename(p));
  assert.deepEqual(names, ['-w----a-b', '-w-個人_a-b']);
});

test('材料がないフォルダでは、0 件の一覧を返す', () => {
  const got = collect(place(), { home: TMP });
  assert.deepEqual([got.材料.更新されたファイル, got.発言], [[], { 発言: [] }]);
});

test('ないフォルダと引数の誤りは 2、書けない先は 5 で、理由と次にすることを出す', () => {
  for (const [args, code] of [[[path.join(TMP, 'ない'), path.join(TMP, 'o.json'), path.join(TMP, 'o.txt')], 2], [[TMP], 2], [[place(), path.join(TMP, 'ない/o.json'), path.join(TMP, 'o.txt')], 5]]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, HOME: TMP } });
    assert.equal(r.status, code);
    assert.match(r.stderr, /理由: .+\nユーザーが次にすること: .+/);
  }
});

test('リンクを通ったパスで実行しても、形に合う 2 つの JSON を書く', { skip: AJV_SKIP }, () => {
  const d = place();
  put(path.join(d, 'a.md'), 'a');
  const link = path.join(TMP, 'link.mjs');
  fs.symlinkSync(SCRIPT, link);
  const out = path.join(TMP, 'out.json');
  const r = spawnSync(process.execPath, [link, d, out, `${out}.texts.json`], { encoding: 'utf8', env: { ...process.env, HOME: TMP } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(`${out}.texts.json`, 'utf8')), { 発言: [] });
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')).更新されたファイル, ['a.md']);
});
