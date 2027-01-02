#!/usr/bin/env node
// 目的: read-source.mjs が、3 つの種類の出どころの文書を見分けて終了コード 0 か 3 で出どころの内容.json を書き、判定の記録から直す対象のケースと実行の記録と前の判定の記録を取り出し、スキルのフォルダが違うときとどの種類でもないときに中止の 2 行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-source.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-source.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-source-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd: tmp });
const write = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const json = (dir) => JSON.parse(fs.readFileSync(path.join(dir, '出どころの内容.json'), 'utf8'));
const work = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d); return d; };

write('skills/memo/SKILL.md', '# メモ\n');
const record = (target, rows) => ['# 判定の記録', '', '## 対象', '', '- テスト計画書のパス: skills/memo/tests/テスト計画書.md', `- テスト対象のスキルのフォルダ: ${target}`, '', '## ケースごとの判定', '', '| ケースの番号 | 判定の仕方 | 実施したか | 実行ごとの合否 | 1 回目 | 2 回目 | 合否 | 根拠か未実施の理由 |', '|---|---|---|---|---|---|---|---|', ...rows, '', '## 合計', '', '| 合格 | 不合格 | 判定できない | 未実施 |', '|---|---|---|---|', '| 1 | 1 | 1 | 0 |', ''].join('\n');
write('skills/memo/tests/テスト計画書.md', ['# テスト計画書', '', '## テストケースの一覧', '', '| 番号 | phase | 対象の番号 | 期待する結果 |', '|---|---|---|---|', '| 1 | 2 | UC-2-1-1 | 表示する |', '| 2 | 3 | P3-1 | 中止する |', '| 3 | 3 | P3-2 | 書く |', '', '## 合否と中断の基準', '', '- 最初に流すケース: 1', '- 回帰の選び方: 直した step を通るケースと、ケース 3', '', '## シナリオテストの表', '', '| シナリオの番号 | 含むケース | 実行の回数 |', '|---|---|---|', '| S1 | 1、2 | 1 |', '| S2 | 3 | 2 |', ''].join('\n'));
const rows = ['| 1 | AI が読んで判定する | 実施した | S1-1: 合格 | | | 合格 | ok |', '| 2 | AI が読んで判定する | 実施した | S1-1: 不合格 | | | 不合格 | step 3-1 で止まらない |', '| 3 | AI が読んで判定する | 実施した | S2-1: 不合格 | 合格 | 不合格 | 判定できない | 割れた |'];
write('skills/memo/tests/2026-01-02-0000/判定の記録.md', record('skills/memo', rows));
write('skills/memo/tests/2026-01-02-0000/S1-1-実行の記録.md', '## 通った step\n');
write('skills/memo/tests/2026-01-02-0000/S2-1-実行の記録.md', '## 通った step\n');
write('skills/memo/tests/2026-01-02-0000/S2-2-実行の記録.md', '## 通った step\n');
write('skills/memo/tests/2026-01-01-0000/判定の記録.md', record('skills/memo', ['| 2 | AI | 実施した | | | | 不合格 | step 3-1 で止まらない |']));

test('判定の記録は終了コード 3 で、直す対象のケースと実行の記録と前の判定の記録を取り出す', () => {
  const d = work('w1');
  const r = run('skills/memo/tests/2026-01-02-0000/判定の記録.md', 'skills/memo', d);
  assert.equal(r.status, 3, r.stderr);
  const j = json(d);
  assert.equal(j.出どころの種類, '判定の記録');
  assert.deepEqual(j.直す対象のケース.map((c) => c.ケースの番号), ['2', '3']);
  assert.equal(j.直す対象のケース[1].実行の記録のパス.length, 2);
  assert.deepEqual(j.直す対象のケース[0].前の判定の記録の同じケース, { 合否: '不合格', 根拠か未実施の理由: 'step 3-1 で止まらない' });
  assert.equal(j.直す対象のケース[1].前の判定の記録の同じケース, 'なし');
  assert.equal(j.テストの材料.最初に流すケース, '1');
  assert.equal(j.判定の記録.合計.不合格, '1');
});

test('判定の記録のスキルのフォルダが依頼と違うときは、中止の 2 行で終わる', () => {
  write('skills/other/SKILL.md', '# 別\n');
  const r = run('skills/memo/tests/2026-01-02-0000/判定の記録.md', 'skills/other', work('w2'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 判定の記録のテスト対象のスキルのフォルダ skills\/memo が、依頼の skills\/other と違う。\nユーザーが次にすること: /);
});

test('ユーザーの依頼の一覧と、2 つの形の突き合わせの指摘の一覧は終了コード 0', () => {
  const d1 = work('w3');
  write('依頼の一覧.md', '# ユーザーの依頼の一覧\n\n| ファイルのパス | 前の文 | 後の文 | 直す理由 |\n|---|---|---|---|\n| SKILL.md | `# メモ` | `# メモの要約` | 題名 |\n');
  assert.equal(run('依頼の一覧.md', 'skills/memo', d1).status, 0);
  assert.equal(json(d1).指摘[0].値['前の文'], '`# メモ`');
  const d2 = work('w4');
  write('指摘1.md', '# 指摘の一覧\n\n## 雛形の突き合わせ\n| 項目 | 雛形の該当行 | 対象の箇所 | 違い |\n|---|---|---|---|\n| a | b | skills/memo/SKILL.md:1 | c |\n\n## 規約の突き合わせ\n| 規則 | ファイル:行 | 違反の内容 | 直し方の案 |\n|---|---|---|---|\n\n比べたファイル: 1 件\n');
  assert.equal(run('指摘1.md', 'skills/memo', d2).status, 0);
  assert.deepEqual(json(d2).指摘.map((f) => f.表), ['雛形の突き合わせ']);
  const d3 = work('w5');
  write('指摘2.md', '### 指摘の一覧\n\n指摘なし\n');
  assert.equal(run('指摘2.md', 'skills/memo', d3).status, 0);
  assert.equal(json(d3).指摘.length, 0);
});

test('どの種類でもない文書と、読めない文書は中止する', () => {
  write('ただの文書.md', '# 何か\n');
  const r = run('ただの文書.md', 'skills/memo', work('w6'), '会話の中の指摘の一覧');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 会話の中の指摘の一覧 が、判定の記録でも突き合わせの指摘の一覧でもユーザーの依頼の一覧でもない。/);
  assert.equal(run('ない.md', 'skills/memo', work('w7')).status, 1);
  assert.equal(run('ない.md').status, 2);
});
