#!/usr/bin/env node
// 目的: test-data.mjs の place が、元のテストケースの JSON の形を shared/まとめ.sql/テストケース.sql で確かめ、外れがないときだけ場所の JSON を書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-data.mjs の place
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validCases } from './fixtures-json.mjs';
import { judgeSync, valueErrors } from '../../../共通/scripts/shared/確かめる.mjs';
const validatePlace = (o) => [
  ...valueErrors(fileURLToPath(new URL(`../../references/${encodeURIComponent('テストケースの場所')}.schema.json`, import.meta.url)), o),
  ...judgeSync({ rules: fileURLToPath(new URL('../../references/まとめ.sql/準備の3つのJSON.sql', import.meta.url)), inputs: { 中身: { 中身: o } } }).問題.map((p) => `${p.場所}: ${p.理由}`),
];

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'place-test-')));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, 'place', ...a], { encoding: 'utf8' });
const write = (p, obj) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)); return p; };
// 例 1(結合、注文の一覧と詳細。元の JSON は docs/ の下でアプリの外): TC-001 の前提条件は前の行の ID を指し、TC-002 は「A か B」の呼び名と先に行うテストケース TC-001 を持つ
const table1 = '| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n'
  + '| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: TC-009 で作った注文が 1 件ある。 | なし | なし | 1. 押す。 2. 見る。 | 2. 出る。 |\n'
  // 前提条件の画面が /orders/:id の形で、前の行につながる表の行を作るため
  + '| TC-002 | だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | TC-001 | なし | 1. 押す。 2. 見る。 | 2. 出る。 |\n';
const src1 = validCases(table1, '結合');
// 例 2(単体、図書の貸し出しと返却。元の JSON はアプリのリポジトリの中)
const src2 = validCases('| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-001 | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 2 冊ある。 | 値 | 1. 押す。 2. 見る。 | 2. 出る。 |\n', '単体');
try {
  const srcPath = write(path.join(tmp, 'docs', 'テスト', 'テストケース-結合.json'), src1);
  const srcText = fs.readFileSync(srcPath, 'utf8');
  const e2e1 = path.join(tmp, 'my-web-app', 'e2e');
  const place1 = path.join(e2e1, 'cases', '結合', 'テストケースの場所.json');
  // --compare が、場所の JSON を書かずに、比べた結果と提案の行を出すことを確かめるため
  let r = run('--compare', srcPath, e2e1);
  // 出力に TC-001 の提案の行が出て、場所の JSON ができないことを確かめるため
  check('--compare は、書く前に「ない」を出し、提案の行も出し、場所の JSON を書かない', r.status === 0 && r.stdout.includes(`ない: ${place1}`) && /提案: TC-001/.test(r.stdout) && !fs.existsSync(place1));
  r = run(srcPath, e2e1);
  check('書いたあとの --compare は「同じ」を出す', run('--compare', srcPath, e2e1).stdout.includes(`同じ: ${place1}`));
  fs.writeFileSync(place1, '{}\n');
  check('中身の違う場所の JSON は、--compare で「違う」を出し、書き換えない', run('--compare', srcPath, e2e1).stdout.includes(`違う: ${place1}`) && fs.readFileSync(place1, 'utf8') === '{}\n');
  r = run('--ask', srcPath, e2e1);
  check('--ask は、中身の違う場所の JSON を書かずに終了コード 4 と上書きするファイルの行を出す', r.status === 4 && r.stdout.includes(`上書きするファイル: ${place1}`) && fs.readFileSync(place1, 'utf8') === '{}\n');
  r = run(srcPath, e2e1);
  check('決まった形の JSON は終了コード 0', r.status === 0);
  // 場所の JSON は、元の JSON の絶対パスを欄「テストケースの JSON」に持つ 1 欄だけの JSON
  const placed = JSON.parse(fs.readFileSync(place1, 'utf8'));
  check('場所の JSON に、元の JSON の絶対パスを欄「テストケースの JSON」で書く', placed['テストケースの JSON'] === srcPath && Object.keys(placed).length === 1 && validatePlace(placed).length === 0 && r.stdout.includes(`場所の JSON: ${place1}`));
  r = run('--ask', srcPath, e2e1);
  check('--ask は、中身が同じなら書かずに終了コード 0', r.status === 0 && r.stdout.includes(`同じ: ${place1}`) && !r.stdout.includes('書いた: '));
  const e2eAsk = path.join(tmp, 'e2e-ask');
  r = run('--ask', srcPath, e2eAsk);
  // 出力に「書いた」の行が出ることを確かめるため
  check('--ask は、ない場所の JSON を書いて終了コード 0', r.status === 0 && /^書いた: /m.test(r.stdout) && fs.existsSync(path.join(e2eAsk, 'cases', '結合', 'テストケースの場所.json')));
  check('元の JSON を書き換えない', fs.readFileSync(srcPath, 'utf8') === srcText);
  check('写しを作らない', !fs.existsSync(path.join(e2e1, 'テストケース')));
  // 前提条件が前の行を指す行だけを、提案で出すことを確かめるため
  check('前提条件が前の行を指す行は違反にせず提案で出す', /提案: TC-001: 前提条件が前の行を指している/.test(r.stdout + run(srcPath, e2e1).stdout) && !/提案: TC-002/.test(run(srcPath, e2e1).stdout));
  // 相対のパスで渡しても、場所の JSON は絶対パスを持つ。
  r = spawnSync(process.execPath, [script, 'place', path.join('docs', 'テスト', 'テストケース-結合.json'), path.join('my-web-app', 'e2e')], { encoding: 'utf8', cwd: tmp });
  check('相対のパスで渡しても、絶対パスを書く', r.status === 0 && JSON.parse(fs.readFileSync(place1, 'utf8'))['テストケースの JSON'] === srcPath);
  const app2 = path.join(tmp, 'library-app');
  const src2Path = write(path.join(app2, 'テスト', 'テストケース-単体.json'), src2);
  r = run(src2Path, path.join(app2, 'e2e'));
  check('例 2 の場所の JSON も書く', r.status === 0 && JSON.parse(fs.readFileSync(path.join(app2, 'e2e', 'cases', '単体', 'テストケースの場所.json'), 'utf8'))['テストケースの JSON'] === src2Path);
  // 形の外れは、元の JSON を作り直すほかに消せないので、場所の JSON を書かずに終了コード 1 で出す。
  const dup = JSON.parse(JSON.stringify(src1));
  dup.テストケース.push(JSON.parse(JSON.stringify(dup.テストケース[0])));
  const dupPath = write(path.join(tmp, '重なり.json'), dup);
  r = run(dupPath, path.join(tmp, 'e2e-dup'));
  // 出力に重複と直し方が出ることを確かめるため
  check('ID の重なりは終了コード 1 で、場所の JSON を書かない', r.status === 1 && /重複/.test(r.stderr) && /問題あり: .+。直し方: /.test(r.stderr) && !fs.existsSync(path.join(tmp, 'e2e-dup')));
  // JSON の形の外れ(欄の抜け、空の値、決まった値の外の値)を、終了コード 1 で出す
  const gaps = JSON.parse(JSON.stringify(src1));
  delete gaps.テストケース[0].準備;
  gaps.テストケース[1].前提条件.開始する画面.名前 = '';
  gaps.テストケース[1].結果.結果 = '未実施';
  const gapsPath = write(path.join(tmp, '外れ.json'), gaps);
  r = run(gapsPath, path.join(tmp, 'e2e-gaps'));
  // 出力に、欄の抜け、短すぎる名前、結果の欄の違反が出ることを確かめるため
  check('欄の抜けと空の値と決まった値の外の値は終了コード 1 で、場所の JSON を書かない', r.status === 1 && /準備: 必須の欄がない/.test(r.stderr) && /名前: 文字列が 1 文字未満/.test(r.stderr) && /テストケース\/1\/結果/.test(r.stderr) && !fs.existsSync(path.join(tmp, 'e2e-gaps')));
  const noStage = JSON.parse(JSON.stringify(src1));
  noStage.工程 = '設計';
  const noStagePath = write(path.join(tmp, '工程外.json'), noStage);
  check('欄「工程」が単体、結合、総合のどれでもないと終了コード 1 で、場所の JSON を書かない', run(noStagePath, path.join(tmp, 'e2e-stage')).status === 1 && !fs.existsSync(path.join(tmp, 'e2e-stage')));
  const mdLike = write(path.join(tmp, '古い形.json'), '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n');
  r = run(mdLike, path.join(tmp, 'e2e-md'));
  check('JSON でない元の文書は場所の JSON を書かずに終了コード 2', r.status === 2 && !fs.existsSync(path.join(tmp, 'e2e-md')));
  check('ない JSON は終了コード 2', run(path.join(tmp, 'ない.json'), e2e1).status === 2);
  r = run('--ask', path.join(tmp, 'ない.json'), e2e1);
  // 理由と次にすることの 2 行が出ることを確かめるため
  check('--ask で読めない JSON は終了コード 2 と理由の 2 行', r.status === 2 && /^理由: 元のテストケースの JSON /m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr));
  r = run('--ask', dupPath, path.join(tmp, 'e2e-dup'));
  // 形が違うという理由の行を確かめるため
  check('--ask で形が違うと終了コード 1 と理由の 2 行', r.status === 1 && /^理由: 元のテストケースの JSON .*の形が違う/m.test(r.stderr));
  check('引数が足りないと終了コード 2', run(srcPath).status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
