#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/検査の一覧.sql が、検査する md の一覧とレポートのパスを決め、対象も md もないときと、出力先がフォルダでないときに、決めた終了コードで終わるかを確かめる。出力先を渡さずに、検査対象だけを確かめられるかも見る。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-targets-'));
const run = (target, out) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/検査の一覧.sql', `対象:=${target}`, `出力先:=${out}`], { encoding: 'utf8' });
const put = (rel) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); return p; };
try {
  const docs = path.join(tmp, 'docs'); const out = path.join(tmp, 'out');
  const b = put('docs/b.md'); const a = put('docs/sub/a.md'); put('docs/node_modules/c.md'); put('docs/sub/node_modules/d.md'); const txt = put('docs/e.txt'); fs.mkdirSync(path.join(tmp, 'empty'));
  const folder = run(docs, out);
  assert.equal(folder.status, 0, folder.stderr);
  const got = JSON.parse(folder.stdout);
  assert.deepEqual(got['md の一覧'], [b, a], '全階層の md だけを挙げ、node_modules を除く');
  assert.match(got['レポートのパス'].slice(out.length + 1), /^docs-textlint-\d{8}-\d{4}\.html$/, 'フォルダは末尾の名前を対象名にする');
  assert.equal(fs.existsSync(out), false, 'フォルダを作らない');
  const file = JSON.parse(run(b, out).stdout);
  assert.deepEqual(file['md の一覧'], [b], 'md 1 つ');
  assert.match(path.basename(file['レポートのパス']), /^b-textlint-\d{8}-\d{4}\.html$/, 'ファイルは拡張子を外す');
  // 分の境目をまたいでも当たるように、今の分と次の分の両方の名前を置く
  fs.mkdirSync(out);
  const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString();
  const names = [Date.now(), Date.now() + 60000].map((ms) => local(ms).slice(0, 16).replace(/[-:]/g, '').replace('T', '-'));
  names.forEach((name) => fs.writeFileSync(path.join(out, `b-textlint-${name}.html`), 'x'));
  assert.match(path.basename(JSON.parse(run(b, out).stdout)['レポートのパス']), /^b-textlint-\d{8}-\d{6}\.html$/, '同じ分に同名があれば秒まで付ける');
  for (const [target, title] of [[path.join(tmp, 'ない'), 'ない検査対象'], [path.join(tmp, 'empty'), 'md のないフォルダ'], [txt, 'md でないファイル']]) assert.equal(run(target, out).status, 3, title);
  assert.equal(run(b, txt).status, 4, 'フォルダでない出力先');
  assert.equal(run('', out).status, 2, '空の引数');
  assert.equal(run(b, '').status, 2, '空の出力先');
  // 出力先を聞く前は、対象だけを渡す(step 2-2)
  const only = (target) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/検査の一覧.sql', `対象:=${target}`], { encoding: 'utf8' });
  const first = only(docs); assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout), { 'md の一覧': [b, a] }, '出力先がないときは、md の一覧だけを出す');
  for (const [target, title] of [[path.join(tmp, 'ない'), 'ない検査対象'], [path.join(tmp, 'empty'), 'md のないフォルダ'], [txt, 'md でないファイル']]) { const r = only(target); assert.equal(r.status, 3, `出力先なし: ${title}`); assert.match(r.stderr, /検査対象/, `出力先なし: ${title} の理由`); }
  console.log('合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
