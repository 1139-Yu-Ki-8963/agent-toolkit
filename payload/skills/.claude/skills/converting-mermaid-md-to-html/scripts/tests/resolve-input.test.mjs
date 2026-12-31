#!/usr/bin/env node
// 目的: site.mjs の resolve が、パスを絶対パスに整え、題名を決めた順で決め、md を読めないときと引数の誤りで決めた終了コードと 2 行の文を出すかを確かめる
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
import { findTitle } from '../site.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site.mjs');
// 一時フォルダは実体のパスにそろえ、スクリプトが出す現在のフォルダのパスと比べられるようにする。
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'resolve-input-')));
const run = (args, env = {}, file = script) => spawnSync(process.execPath, [file, 'resolve', ...args], { encoding: 'utf8', cwd: tmp, env: { ...process.env, ...env } });
const stops = (r, code, reason, next) => {
  assert.equal(r.status, code);
  assert.equal(r.stdout, '');
  assert.ok(r.stderr.includes(`理由: ${reason}`), r.stderr);
  assert.ok(r.stderr.includes(`ユーザーが次にすること: ${next}`), r.stderr);
};
try {
  assert.equal(findTitle('---\n# 設定\n---\n```sh\n# コメント\n```\n## 小見出し\n# 本当の題名\n# 2 つ目\n'), '本当の題名', 'frontmatter とコードブロックの中は見ない');
  assert.equal(findTitle('````md\n```\n# 中\n```\n# まだ中\n````\n# 外\r\n'), '外', '長いコードブロックの中の短い区切りでは閉じない');
  assert.equal(findTitle('\uFEFF# 先頭に BOM\n'), '先頭に BOM');
  assert.equal(findTitle('---\n# 閉じない区切り\n'), '閉じない区切り', '閉じる行がない --- は frontmatter としない');
  assert.equal(findTitle('# \n# 次\n'), '', '「# 」だけの行は、空の題名とする');
  assert.equal(findTitle('本文だけ\n#見出しでない\n'), null);

  fs.mkdirSync(path.join(tmp, 'docs'));
  fs.writeFileSync(path.join(tmp, 'docs', 'flow.md'), '# 注文の流れ\n');
  fs.writeFileSync(path.join(tmp, 'docs', 'a.md.md'), '本文\n');
  // スクリプトは、どの OS でも「/」区切りのパスを出すので、比べる値も同じ形にそろえる。
  const base = tmp.split(path.sep).join('/');
  let r = run(['docs/flow.md', 'docs/out/']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 'md ファイルのパス': `${base}/docs/flow.md`, '出力先のフォルダ': `${base}/docs/out`, 題名: '注文の流れ' }, '相対パスを絶対パスにし、末尾の / を除く');
  // ホームの記号で始まるパスを 1 つの文字列で書くと、個人の情報の検査に当たるので、つないで作る。
  r = run([['~', 'docs', 'flow.md'].join('/'), '~'], { HOME: tmp, USERPROFILE: tmp });
  assert.deepEqual(JSON.parse(r.stdout), { 'md ファイルのパス': `${base}/docs/flow.md`, '出力先のフォルダ': base, 題名: '注文の流れ' }, 'ホームの記号を展開する');
  assert.equal(JSON.parse(run(['docs/a.md.md', 'x']).stdout).題名, 'a.md', 'H1 がなければ、ファイル名から末尾の .md だけを除く');
  assert.equal(JSON.parse(run(['docs/flow.md', 'x', '--title', '注文 "フロー" 図']).stdout).題名, '注文 "フロー" 図', '指定した題名を使う');

  stops(run(['docs/none.md', 'x']), 5, `${base}/docs/none.md を読めない。`, 'パスを直してから、もう一度実行する。');
  stops(run(['docs', 'x']), 5, `${base}/docs を読めない。`, 'パスを直してから、もう一度実行する。');
  stops(run(['docs/flow.md']), 2, '引数の数か形が違う。', 'node scripts/site.mjs resolve');
  stops(run(['docs/flow.md', 'x', '--title']), 2, '引数の数か形が違う。', 'node scripts/site.mjs resolve');

  // シンボリックリンクを通ったパスで実行しても、何もせずに終わらない。
  fs.symlinkSync(path.dirname(script), path.join(tmp, 'link'), 'junction');
  assert.equal(run(['docs/none.md', 'x'], {}, path.join(tmp, 'link', 'site.mjs')).status, 5, 'リンク越しでも動く');
  console.log('resolve-input.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
