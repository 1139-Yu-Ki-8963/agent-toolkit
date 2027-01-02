#!/usr/bin/env node
// 目的: compare-expected-values.mjs が、比べる形のケースで合否を出し、比べる形がないケースで終了コード 1 と中止の 2 行を出し、上限を超えた実行を飛ばすかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'compare-expected-values.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-expected-values-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const plan = (expect2) => [
  '## テストケースの一覧', '',
  '| 番号 | 確かめ方 | 期待する結果 | 期待の根拠 | 判定 |', '|---|---|---|---|---|',
  '| 1 | スキルを流して確かめる | 比べる{見出し:中止した step; 一致; なし} 比べる{ファイル:出力/a.md; 含む; 件数: 2} | step 3-3 | 値を比べる |',
  `| 2 | スキルを流して確かめる | ${expect2} | step 3-3 | 値を比べる |`,
  '| 3 | スキルを流して確かめる | 見出しかどうか | step 3-3 | AI が読んで判定する |', '',
  '## シナリオテストの表', '',
  '| シナリオの番号 | 含むケース | 実行の回数 |', '|---|---|---|',
  '| S1 | 1、2、3 | 1 |', '',
].join('\n');
const record = (stop) => `## 通った step\n1-1\n\n## 中止した step\n${stop}\n\n## step ごとの記述\nstep 1-1: 読んだ。\n`;
try {
  const dir = path.join(tmp, 'run');
  fs.mkdirSync(path.join(dir, 'S1', '出力'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'S1', '出力', 'a.md'), '- 件数: 2\n');
  fs.writeFileSync(path.join(dir, 'S1-1-実行の記録.md'), record('なし'));
  const planFile = path.join(tmp, 'テスト計画書.md');

  fs.writeFileSync(planFile, plan('比べる{ファイル:出力/b.md; ある; }'));
  let r = run(planFile, dir);
  assert.equal(r.status, 0, '比べる形のケースだけのときは 0');
  const out = JSON.parse(r.stdout);
  assert.equal(out.length, 2, 'AI が読んで判定するケースは出さない');
  assert.equal(out.find((x) => x.ケース === '1').合否, '合格', '見出しとファイルの両方が成り立てば合格');
  assert.equal(out.find((x) => x.ケース === '2').合否, '不合格', 'ないファイルに「ある」なら不合格');

  // スキルがチャットに出した文書の見出し「## 」で区切ると、その後ろの完了の報告を読めない
  fs.writeFileSync(planFile, plan('比べる{見出し:チャットへの表示; 含む; 要約 が完了しました} 比べる{見出し:チャットへの表示; 含まない; a.md を書いた}'));
  fs.writeFileSync(path.join(dir, 'S1-1-実行の記録.md'), '## 通った step\n1-1\n\n## チャットへの表示\n# 要約\n\n## 決定事項\n- 白にする\n\n**要約 が完了しました**\n\n## 書いたファイル\na.md を書いた\n\n## 中止した step\nなし\n');
  r = run(planFile, dir);
  assert.equal(JSON.parse(r.stdout).find((x) => x.ケース === '2').合否, '合格', '表示の中の見出しで区切らず、次の書式の見出しで区切る');
  fs.writeFileSync(path.join(dir, 'S1-1-実行の記録.md'), record('なし'));

  fs.writeFileSync(planFile, plan('件数が 2 件'));
  r = run(planFile, dir);
  assert.equal(r.status, 1, '比べる形がないケースがあれば 1');
  assert.match(r.stderr, /ケース 2/, '決まらないケースの番号を出す');
  assert.match(r.stderr, /^理由: 判定が「値を比べる」のケースの合否が決まらない\(/m, '中止の理由の行を出す');
  assert.match(r.stderr, /^ユーザーが次にすること: /m, 'ユーザーが次にすることの行を出す');

  fs.writeFileSync(path.join(dir, 'S1-1-実行の記録.md'), record('上限を超えた(step 3-2)'));
  r = run(planFile, dir);
  assert.equal(r.status, 0, '上限を超えた実行は判定しないので 0');
  assert.deepEqual(JSON.parse(r.stdout), [], '上限を超えた実行の組は出さない');

  assert.equal(run(planFile).status, 2, '引数の数が違うときは 2');
  console.log('compare-expected-values.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
