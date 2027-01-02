#!/usr/bin/env node
// 目的: このスキルのスクリプトのテストが使う、架空のテスト対象のスキルとテスト計画書を持つ作業フォルダを、一時フォルダの下に作る部品(単独で実行したときは何もしない)
// 引数: なし(ほかのテストが import して makeWorkspace(計画の行の差し替え) を呼ぶ)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(作業フォルダ。呼んだテストが消し、プロセスの終わりにも消す)
// 終了コード: 0
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// 計画の行の既定。テストは、名前ごとに差し替える
const DEFAULTS = {
  target: '- テスト対象のスキルのフォルダ: skills/memo',
  cases: [
    '| 1 | V-1 | スクリプトで確かめる | 保守性 | SC-1 | なし | `scripts/tests/a.test.mjs` | なし | 1 | 終了コード 0 | a | 値を比べる | なし |',
    '| 2 | V-1 | スクリプトで確かめる | 保守性 | なし | なし | node check.mjs skills/memo/SKILL.md | なし | 1 | 終了コード 0 | b | 値を比べる | なし |',
    '| 3 | V-2 | スキルを流して確かめる | 正常 | IN-1 | 置く回 | メモを作って。 | 書く、はい | 1 | 比べる{見出し:中止した step; 一致; なし} | c | 値を比べる | 2 |',
    '| 4 | V-2 | スキルを流して確かめる | 正常 | IN-1 | 置く回 | メモを作って。 | 書く、はい | 1 | 通った step が 2-1 を持つ | d | AI が読んで判定する | 2 |',
    '| 5 | V-3 | スキルを流して確かめる | 異常 | IN-2 | なし | メモ。 | なし | 1 | 中止する | e | AI が読んで判定する | 2 |',
  ],
  situations: [
    '### 置く回', '', '- 状態: ない: skills/memo/references/b.md', '- 状態: 読めない: skills/memo/references/c.md', '- 状態: ある: 空.txt',
    '- コマンド: `node 準備.mjs`', '', '- パス: 入力/a.md', '- 中身:', '', '````', '# a', '```', '中の囲み', '```', '````', '',
    '- パス: 入力/b.json', '- 元のファイル: 元/b.json', '- 変える前の文:', '', '```', '"x": 1', '```', '', '- 変えた後の文:', '', '```', '"x": 2', '```', '',
  ],
  stop: '- 中断する step の番号: 3-1、step 4-2',
  scenarios: [
    '| S1 | 1 | 流す | なし | 3、4 | 1、2 | 最終出力まで | 置く回 | メモを作って。 | 書く、はい | 1 |',
    '| S2 | 3 | 流す | なし | 5 | 1、2 | 中止 | なし | メモ。 | なし | 1 |',
    '| S3 | 2 | 流さない | 範囲の外 | 5 | 1 | 中止 | なし | メモ。 | なし | 1 |',
  ],
};

// テストが消し忘れても、プロセスの終わりに作った作業フォルダを消す
const roots = [];
process.on('exit', () => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

export function makeWorkspace(over = {}) {
  const v = { ...DEFAULTS, ...over };
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'testing-skill-test-')));
  roots.push(root);
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  put('skills/memo/SKILL.md', '# メモ\n');
  put('skills/memo/references/a.md', '# a\n');
  put('skills/memo/references/b.md', '# b\n');
  put('skills/memo/references/c.md', '# c\n');
  put('skills/memo/scripts/tests/a.test.mjs', '#!/usr/bin/env node\n');
  put('skills/memo/.hidden', 'x\n');
  put('skills/memo/構成の案.md', 'x\n');
  put('元/b.json', '{ "x": 1 }\n');
  put('skills/memo/tests/テスト計画書.md', [
    '# テスト計画書: memo', '', '## 対象と環境', '', v.target, '',
    '## テストの対象の一覧', '', '| 対象の番号 | 対象の種類 | 対象の文 | 確かめるケースの番号 | 確かめない理由 |', '|---|---|---|---|---|',
    '| SC-1 | スクリプト | a | 1 | なし |', '| IN-1 | 入力 | b | 3、4 | なし |', '| IN-2 | 入力 | c | 5 | なし |', '',
    '## テストケースの一覧', '',
    '| 番号 | 観点の番号 | 確かめ方 | 種別 | 対象の番号 | 前提の状況 | 依頼の文 | 回答 | 実行の回数 | 期待する結果 | 期待の根拠 | 判定 | phase |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|', ...v.cases, '',
    '## 前提の状況として置くファイルとコマンド', '', ...v.situations, '',
    '## 合否と中断の基準', '', v.stop, '',
    '## シナリオテストの表', '',
    '| シナリオの番号 | 流す順 | 流すか | 流さない理由 | 含むケース | 通す phase | 終わり方 | 前提の状況 | 依頼の文 | 回答 | 実行の回数 |',
    '|---|---|---|---|---|---|---|---|---|---|---|', ...v.scenarios, '',
  ].join('\n'));
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(tmp);
  return { root, tmp, plan: 'skills/memo/tests/テスト計画書.md' };
}

// スクリプトを、作業フォルダをカレントにして実行する
export const runIn = (w, name, ...args) => spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8', cwd: w.root });
export const readJson = (w, name) => JSON.parse(fs.readFileSync(path.join(w.tmp, name), 'utf8'));
// 実行の一覧.json までを作る(read-test-plan.mjs と make-run-list.mjs を流す)
export function prepare(w, stamp = '2026-12-09-1030') {
  const a = runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp);
  if (a.status !== 0) throw new Error(a.stderr);
  const b = runIn(w, 'make-run-list.mjs', w.tmp, 'テスト計画書のフォルダ', stamp);
  if (b.status !== 0) throw new Error(b.stderr);
  return b.stdout.trim();
}
