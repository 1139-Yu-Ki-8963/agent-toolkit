#!/usr/bin/env node
// 目的: check-required-lines.mjs が、決まった行をそろえる SKILL.md で 0 を、目的の行、できないことの 2 行、依頼の文の例と最終出力の例の行、表か「なし」の行、質問に回答する文、中止の段落、前提ツールの表の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空の SKILL.md を一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-required-lines.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-required-lines-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
const OK = [
  '# 架空', '', '## 全体像', '', '- 目的: ログを要約する。', '', '### 最終出力', '',
  '| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |', '|---|---|---|---|',
  '| 要約の表 | ファイル | `<出力先>/要約.md` | いいえ |',
  '| ツールのフォルダ | フォルダ | `<ツールのフォルダのパス>/.tools/` | いいえ |',
  '| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |', '',
  '### 流れ', '', '| phase | 名前 | step |', '|---|---|---|', '| 1 | 読み込み | 1-1 |', '',
  '## できないこと', '', '- 扱わない依頼: ログを消すこと', '- 扱えない入力: なし', '',
  '## 使い方の例', '', '依頼の文の例:', '', '```text', 'ログを要約して。', '要約の表の例:', '```', '', '要約の表の例:', '', '```text', '| 行 | 要約 |', '```', '',
  '## 前提ツール', '', 'なし', '',
  '## phase 1 読み込み', '', '実行の途中のどの時点でも、ユーザーからの質問に回答する。', '', '読めないときは、中止する。', '理由: 読めない。', 'ユーザーが次にすること: 置き直す。', '中止までの成果物: なし', '',
].join('\n');
const put = (name, text) => { const p = path.join(tmp, name, 'SKILL.md'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
try {
  const r0 = run(put('ok', OK));
  assert.equal(r0.status, 0, `決まった行をそろえれば 0: ${r0.stdout}`);
  assert.equal(run(put("quoted", OK.replace("- 扱えない入力: なし", "- 扱えない入力: 「node scripts/<名前>」の形でない行"))).status, 0, "かぎ括弧の中の山かっこは欄でない");
  const cases = [
    ['no-purpose', OK.replace('- 目的: ログを要約する。', '- 狙い: ログを要約する。'), '「目的:」か「- 目的:」で始まる行がない'],
    ['no-cant', OK.replace('- 扱えない入力: なし\n', ''), '「- 扱えない入力:」の行がない'],
    ['todo', OK.replace('- 扱わない依頼: ログを消すこと', '- 扱わない依頼: TODO'), '「- 扱わない依頼:」の値が'],
    ['hole', OK.replace('- 扱えない入力: なし', '- 扱えない入力: <入力の一覧>'), '「- 扱えない入力:」の値が'],
    ['no-request', OK.replace('依頼の文の例:', '依頼の例:'), '「依頼の文の例:」で始まる行がない'],
    ['no-output-example', OK.replace('\n要約の表の例:\n\n```text\n| 行 | 要約 |\n```\n', '\n'), '「要約の表の例:」で始まる行がない'],
    ['ask', OK.replace('実行の途中のどの時点でも、ユーザーからの質問に回答する。', '質問に答える。'), '文「実行の途中のどの時点でも'],
    ['stop', OK.replace('理由: 読めない。\n', ''), '次の 3 行が'],
    ['final-table', OK.replace('### 最終出力\n\n|', '### 最終出力\n\n表は次のとおり。\n\n|'), '見出し「### 最終出力」の下に、表か「なし」の 1 行がない'],
    ['pre-kind', OK.replace('## 前提ツール\n\nなし', '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル |\n|---|---|---|---|\n| node | 必須 | なし | なし |\n\nインストールの方法:\n\nOS の見分け方:\n\nOS ごとのインストールのコマンド:'), '区分「必須」が'],
    ['pre-tools', OK.replace('## 前提ツール\n\nなし', '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル |\n|---|---|---|---|\n| node | 前提 | なし | なし |\n| example-pkg | スキルごとのツール | 1.2.3 | index.js |\n\nインストールの方法:\n\nOS の見分け方:\n\nOS ごとのインストールのコマンド:'), '前提」の node と npm の行がない'],
    ['pre-install', OK.replace('## 前提ツール\n\nなし', '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル |\n|---|---|---|---|\n| node | 前提 | なし | なし |\n\nインストールの方法:\n\nOS の見分け方:'), '「OS ごとのインストールのコマンド:」の行がない'],
  ];
  for (const [name, text, want] of cases) {
    const r = run(put(name, text));
    assert.equal(r.status, 1, `${name} は 1`);
    assert.ok(r.stdout.includes(want), `${name} は「${want}」を出す: ${r.stdout}`);
    assert.equal(rows(r).length, 1, `${name} は 1 行: ${r.stdout}`);
  }
  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-required-lines.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-required-lines.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
