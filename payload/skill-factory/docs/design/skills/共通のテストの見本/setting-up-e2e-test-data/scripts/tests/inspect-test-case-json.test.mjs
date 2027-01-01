#!/usr/bin/env node
// 目的: test-data.mjs の inspect が、テストケースの JSON の工程、行の ID、テストベース、元の JSON の絶対パスと場所の JSON のパスを JSON で出し、shared/まとめ.sql/テストケース.sql の形から外れた JSON と 0 件の JSON を止めることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-data.mjs の inspect
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { validCases } from './fixtures-json.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'inspect-test-'));
const { assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
const findingRow = (file, quote) => {
  const row = { 番号: 1, 種類: '矛盾', 場所: '注文の章', ファイル: file, 行: 1, 問題: '承認する人が 2 通りに読める。', 直し方の案: '承認する人を 1 つにする。', 確かめる相手: '担当者', 影響: '期待結果が決まらない。', 引用: quote, 指紋: { 'fileQuote/v1': `fileQuote/v1:${'0'.repeat(32)}` } };
  return { ...row, 識別: assignIdentities([row], '指摘')[0] };
};
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, 'inspect', ...a], { encoding: 'utf8' });
const put = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)); return p; };
try {
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  // 例 1(結合、注文の一覧と詳細。テストベース 2 件)
  const table = '| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | なし | 1. 押す。 2. 見る。 | 2. 出る。 |\n| TC-002 | だれ: 店長。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | TC-001 | なし | 1. 押す。 2. 見る。 | 2. 出る。 |\n';
  const ok = validCases(table, '結合');
  ok.テストベース = ['a.md', 'b.md'];
  const jsonPath = put('ok.json', ok);
  let r = run(jsonPath, app);
  const j = JSON.parse(r.stdout);
  check('決まった形の JSON は終了コード 0', r.status === 0);
  check('工程と行の ID を読む', j.工程 === '結合' && j['行の ID'].join(',') === 'TC-001,TC-002' && j.行の数 === 2);
  check('形の問題を「なし」にし、実行の種類の欄を出さない', j.形の問題 === 'なし' && !('実行の種類' in j));
  check('テストベースを読む', j.テストベース.join(',') === 'a.md,b.md');
  check('元の JSON の絶対パスと、場所の JSON のパスを出す', j['元の JSON の絶対パス'] === fs.realpathSync(jsonPath) && j.場所のファイルのパス === path.join(app, 'e2e', 'cases', '結合', 'テストケースの場所.json'));
  check('写しのパスを出さない', !('写しのパス' in j) && !('写しが結果の値を持つ' in j));
  // テストケースの JSON のパスは必須なので、「なし」は呼び出しの誤りとすることを確かめるため
  check('JSON のパスが「なし」のときは終了コード 2', run('なし', app).status === 2);
  const notGit = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'inspect-notgit-'));
  r = run(jsonPath, notGit);
  fs.rmSync(notGit, { recursive: true, force: true });
  // git の外では、理由と次にすることの 2 行が出ることを確かめるため
  check('git のリポジトリでないと終了コード 2 と理由の 2 行', (r.status === 2 && /^理由: /m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr)) || r.status === 0);
  // 形の外れ(欄の抜け、空の値、決まった値の外の値)を、終了コード 1 と理由の 2 行で止める
  const gaps = JSON.parse(JSON.stringify(ok));
  delete gaps.テストケース[0].準備;
  gaps.テストケース[1].手順[0].手順 = '';
  gaps.テストケース[1].結果.結果 = '未実施';
  r = run(put('gaps.json', gaps), app);
  // 欄の抜けの違反と、形が違うという理由と、次に使うスキルの行が出ることを確かめるため
  check('欄の抜け、空の値、決まった値の外の値は終了コード 1 で、外れの件数と理由の 2 行を出す', r.status === 1 && JSON.parse(r.stdout).外れの件数 >= 3 && /準備: 必須の欄がない/.test(r.stderr) && /^理由: テストケースの JSON .*shared\/まとめ\.sql\/テストケース\.sql の決めた形と違う/m.test(r.stderr) && /^ユーザーが次にすること: designing-black-box-test-cases/m.test(r.stderr));
  const empty = JSON.parse(JSON.stringify(ok));
  empty.テストケース = [];
  r = run(put('empty.json', empty), app);
  // テストケースが 0 件のときに、理由の行が出ることを確かめるため
  check('テストケースが 0 件の JSON は終了コード 1', r.status === 1 && /^理由: /m.test(r.stderr));
  r = run(put('md.json', '# 結合のテストケース\n\n| ID |\n|---|\n'), app);
  // JSON でない文書に、理由の行が出ることを確かめるため
  check('JSON でない元の文書は終了コード 2 と理由の行', r.status === 2 && /^理由: /m.test(r.stderr));
  // 結果入りの JSON(合格の行)は、読むだけで、結果の欄が空の実行前でなくてもよい
  const done = JSON.parse(JSON.stringify(ok));
  Object.assign(done.テストケース[0].結果, { 結果: '合格', 実際の結果: ['出た'], 判定: '合格', 実施日: '2026-12-01', 実施者: '担当者', 実施した環境: '架空の環境' });
  check('結果が「合格」の行を持つ JSON も受ける', run(put('done.json', done), app).status === 0);
  // 指摘が 1 件あり、設計書が絶対パスで別のフォルダにある(../ の外でも、絶対パスは読む)
  const far = path.join(tmp, '離れた設計書', '注文.md');
  fs.mkdirSync(path.dirname(far));
  fs.writeFileSync(far, '注文は、店長が承認する。\n');
  const cited = JSON.parse(JSON.stringify(ok));
  cited.節.テストベースへの指摘 = [findingRow(far, '店長が承認する')];
  r = run(put('cited.json', cited), app);
  check('設計書が絶対パスで別のフォルダにある指摘の JSON は終了コード 0', r.status === 0);
  cited.節.テストベースへの指摘 = [findingRow(far, '店員が承認する')];
  r = run(put('cited-bad.json', cited), app);
  // 出力に、引用がないというエラーが出ることを確かめるため
  check('絶対パスの設計書でも、引用の文が違うと終了コード 1', r.status === 1 && /引用がない/.test(r.stderr));
  // 元の JSON は書き換えない
  const before = fs.readFileSync(jsonPath, 'utf8');
  run(jsonPath, app);
  check('元の JSON を書き換えない', fs.readFileSync(jsonPath, 'utf8') === before);
  r = run(path.join(tmp, 'none.json'), app);
  // ファイルがないときに、理由の行が出ることを確かめるため
  check('ない JSON は終了コード 2 と理由の行', r.status === 2 && /^理由: /m.test(r.stderr));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
