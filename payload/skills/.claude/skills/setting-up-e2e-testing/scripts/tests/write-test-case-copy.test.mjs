#!/usr/bin/env node
// write-test-case-copy.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-test-case-copy.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'copy-test-'));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const H14 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const H15 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const src = `# 結合のテストケース\n\n- テストベース: a.md\n- テスト環境:\n\n${H14}\n| TC-001 | 画面 | 観点 | こと | 技法 | 前の行の続き | なし | 1. 押す | 2. 出る | | | | | |\n| TC-002 | 画面 | 観点 | こと | 技法 | TC-001 のあと | 値 | 1. 押す | 2. 出る | | | | | |\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n`;
const good = `${H15}\n| TC-001 | 画面 | 観点 | こと | 技法 | だれ: 管理者。画面: ログイン画面(/login)。データ: 管理者が 1 人いる。 | なし | なし | 1. 押す | 2. 出る | | | | | |\n| TC-002 | 画面 | 観点 | こと | 技法 | だれ: 管理者。画面: 一覧(/list)。データ: 会員が 0 件。 | TC-001 | 値 | 1. 押す | 2. 出る | | | | | |\n`;
const parts = (table, add) => {
  const d = fs.mkdtempSync(path.join(tmp, 'parts-'));
  fs.writeFileSync(path.join(d, 'テストケースの表.md'), table);
  fs.writeFileSync(path.join(d, '仮に決めた点の足し.md'), add);
  return d;
};
try {
  const srcPath = path.join(tmp, '元.md');
  fs.writeFileSync(srcPath, src);
  const copyPath = path.join(tmp, 'e2e', 'テストケース', 'テストケース-結合.md');
  let d = parts(good, '| 仮-2 | 足した値 | テストを行う人 |\n');
  let r = run(srcPath, copyPath, d);
  const copy = fs.readFileSync(copyPath, 'utf8');
  check('正しい部品は終了コード 0', r.status === 0);
  check('写しの元の行を足す', copy.includes(`- テスト環境:\n- 写しの元: ${srcPath}\n`));
  check('仮に決めた点に足す', copy.includes('| 仮-1 | 値 | 人 |\n| 仮-2 | 足した値 | テストを行う人 |'));
  check('表のあとの節を元のまま写す', copy.endsWith('## 読んだ範囲\n\n本文はそのまま。\n'));
  check('部品のフォルダを消す', !fs.existsSync(d));
  d = parts(good.replace('データ: 会員が 0 件。', 'データ: TC-001 のあと。').replace('| TC-001 | 値 |', '| TC-009 | 値 |'), '');
  r = run(srcPath, copyPath, d);
  check('前の行を指す前提条件と、ない ID を指すつながる前の行は終了コード 1', r.status === 1 && /前の行を指している/.test(r.stdout) && /TC-009/.test(r.stdout));
  d = parts(H14 + '\n| TC-001 | 画面 | 観点 | こと | 技法 | だれ: 管理者。画面: 一覧(/list)。データ: なし。 | なし | 1. 押す | 2. 出る | | | | | |\n', '');
  r = run(srcPath, copyPath, d);
  check('14 列の表と足りない行は終了コード 1', r.status === 1 && /列の並びが違う/.test(r.stdout) && /TC-002: 行が 0 行/.test(r.stdout));
  r = run(srcPath, copyPath, path.join(tmp, 'ない'));
  check('部品がないと終了コード 2', r.status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
