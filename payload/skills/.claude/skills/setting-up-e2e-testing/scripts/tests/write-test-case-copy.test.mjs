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
// 元の md は、古い名前の列「結果(合格、不合格、未実施)」を持つ 15 列の形と、新しい名前の 15 列の形の 2 つ。14 列の形は写さずに止める。
const H15OLD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const H15 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const H14 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const tail = '\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n';
// 例 1(15 列、古い名前の列「結果」、結合、注文の一覧と詳細): 前提条件の 1 行目は形に合わず、2 行目は「A か B」の呼び名と、つながる前の行 TC-001 を持つ。
const rows1 = '| TC-001 | 画面 | 観点 | こと | 技法 | 注文が 1 件ある | なし | なし | 1. 押す | 2. 出る | | | | | |\n| TC-002 | 画面 | 観点 | こと | 技法 | だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | TC-001 | 値 | 1. 押す | 2. 出る | | | | | |\n';
const src1 = `# 結合のテストケース\n\n- テストベース: a.md\n- テスト環境:\n\n${H15OLD}\n${rows1}${tail}`;
const good1 = `${H15}\n${rows1}`;
// 例 2(15 列、新しい名前の列「結果」、単体、図書の貸し出しと返却、冒頭の行「- テスト環境:」なし): 元の列「つながる前の行」が形に合わない。
const row2 = '| BK-01 | 画面 | 観点 | こと | 技法 | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 2 冊ある。 | 前の行 | 値 | 1. 押す | 2. 出る | | | | | |';
const src2 = `# 単体のテストケース\n\n- テストベース: b.md\n\n${H15}\n${row2}\n${tail}`;
const parts = (table, add) => {
  const d = fs.mkdtempSync(path.join(tmp, 'parts-'));
  fs.writeFileSync(path.join(d, 'テストケースの表.md'), table);
  fs.writeFileSync(path.join(d, '仮に決めた点の足し.md'), add);
  return d;
};
try {
  const srcPath = path.join(tmp, '元.md');
  fs.writeFileSync(srcPath, src1);
  const copyPath = path.join(tmp, 'e2e', 'テストケース', 'テストケース-結合.md');
  let d = parts(good1, '');
  let r = run(srcPath, copyPath, d);
  const copy = fs.readFileSync(copyPath, 'utf8');
  check('元の文のままの部品は終了コード 0', r.status === 0);
  check('写しの元の行を足す', copy.includes(`- テスト環境:\n- 写しの元: ${srcPath}\n`));
  check('写しの列「結果」を新しい名前で書く', copy.includes('| 結果(合格、不合格、保留) |'));
  check('表のあとの節を元のまま写す', copy.endsWith('## 読んだ範囲\n\n本文はそのまま。\n'));
  check('形に合わない前提条件は違反にせず提案で出す', /提案: TC-001: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でない/.test(r.stdout) && !/提案: TC-002/.test(r.stdout));
  check('部品のフォルダを消す', !fs.existsSync(d));
  d = parts(good1, '| 仮-2 | 足した値 | テストを行う人 |\n');
  r = run(srcPath, copyPath, d);
  check('仮に決めた点に足す', r.status === 0 && fs.readFileSync(copyPath, 'utf8').includes('| 仮-1 | 値 | 人 |\n| 仮-2 | 足した値 | テストを行う人 |'));
  d = parts(good1.replace('だれ: 店員か店長。', 'だれ: 店員。'), '');
  r = run(srcPath, copyPath, d);
  check('前提条件を書き換えた写しは終了コード 1', r.status === 1 && /TC-002: 列「前提条件」が元の行と違う/.test(r.stdout));
  d = parts(good1.replace('| なし | なし | 1. 押す |', '| なし | 1 個 | 1. 押す |'), '');
  r = run(srcPath, copyPath, d);
  check('準備を書き換えた写しは終了コード 1', r.status === 1 && /TC-001: 列「準備」が元の行と違う/.test(r.stdout));
  d = parts(good1.replace('| TC-001 | 値 |', '| TC-009 | 値 |'), '');
  r = run(srcPath, copyPath, d);
  check('列「つながる前の行」を書き換えた写しは終了コード 1', r.status === 1 && /TC-002: 列「つながる前の行」が元の行と違う/.test(r.stdout));
  d = parts(H14 + '\n| TC-001 | 画面 | 観点 | こと | 技法 | 注文が 1 件ある | なし | 1. 押す | 2. 出る | | | | | |\n', '');
  r = run(srcPath, copyPath, d);
  check('14 列の表と足りない行は終了コード 1', r.status === 1 && /列の並びが違う/.test(r.stdout) && /TC-002: 行が 0 行/.test(r.stdout));
  const src2Path = path.join(tmp, '元2.md');
  fs.writeFileSync(src2Path, src2);
  const copy2Path = path.join(tmp, 'e2e', 'テストケース', 'テストケース-単体.md');
  d = parts(`${H15}\n${row2}\n`, '');
  r = run(src2Path, copy2Path, d);
  check('元の列「つながる前の行」の形は提案で出し終了コード 0', r.status === 0 && /提案: BK-01: つながる前の行が「なし」か「、」で並べた ID でない/.test(r.stdout));
  check('冒頭の行がないときは表の前に写しの元の行を置く', fs.readFileSync(copy2Path, 'utf8').includes(`- 写しの元: ${src2Path}\n\n| ID |`));
  d = parts(`${H15}\n${row2.replace('| 前の行 |', '| BK-09 |')}\n`, '');
  fs.writeFileSync(src2Path, src2.replace('| 前の行 |', '| BK-09 |'));
  r = run(src2Path, copy2Path, d);
  check('元の列「つながる前の行」が表にない ID を指すときは提案で出し終了コード 0', r.status === 0 && /提案: BK-01: つながる前の行の BK-09 が、この表の ID にない/.test(r.stdout));
  // 14 列の元は、写しを書かずに終了コード 2 で止める(例 1: 注文、例 2: 図書)。
  const old1 = path.join(tmp, '古い1.md');
  fs.writeFileSync(old1, `# 結合のテストケース\n\n- テスト環境:\n\n${H14}\n| OD-01 | 画面 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 押す | 2. 出る | | | | | |\n${tail}`);
  const oldCopy1 = path.join(tmp, 'e2e-old1', 'テストケース-結合.md');
  d = parts(good1, '');
  r = run(old1, oldCopy1, d);
  check('14 列の元の例 1 は写しを書かずに終了コード 2', r.status === 2 && /14 列の古い形/.test(r.stdout) && !fs.existsSync(oldCopy1) && !fs.existsSync(d));
  const old2 = path.join(tmp, '古い2.md');
  fs.writeFileSync(old2, `# 単体のテストケース\n\n${H14.replace('未実施', '保留')}\n| BK-01 | 貸し出し | 観点 | こと | 技法 | 本が 2 冊ある | なし | 1. 押す | 2. 出る | | | | | |\n| BK-02 | 返却 | 観点 | こと | 技法 | 本が 1 冊ある | なし | 1. 押す | 2. 出る | | | | | |\n${tail}`);
  const oldCopy2 = path.join(tmp, 'e2e-old2', 'テストケース-単体.md');
  r = run(old2, oldCopy2, parts(`${H15}\n${row2}\n`, ''));
  check('14 列の元の例 2 も写しを書かずに終了コード 2', r.status === 2 && /列「つながる前の行」を持たない/.test(r.stdout) && !fs.existsSync(oldCopy2));
  r = run(srcPath, copyPath, path.join(tmp, 'ない'));
  check('部品がないと終了コード 2', r.status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
