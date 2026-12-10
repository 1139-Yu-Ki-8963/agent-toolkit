#!/usr/bin/env node
// 目的: inspect-test-case-md.mjs が、テストケースの md の工程、形の問題、足りない列と節を JSON で出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の inspect-test-case-md.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'inspect-test-case-md.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'inspect-test-'));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
try {
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  // 15 列の形は列「つながる前の行」を持つ。列「結果」は古い名前のまま受ける。
  const head = '| ID | 対象 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n';
  const row = '| TC-001 | 画面 | ログインしていない | なし | なし | 1. 押す | 2. 出る | | | | | |\n';
  const kari = '\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n';
  const md = path.join(tmp, 'ok.md');
  fs.writeFileSync(md, `# 結合のテストケース\n\n- テストベース: a.md、b.md\n- テスト環境:\n\n${head}${row}${kari}`);
  let r = run(md, app);
  const j = JSON.parse(r.stdout);
  check('正しい md は終了コード 0', r.status === 0);
  check('工程を読む', j.工程 === '結合');
  check('md ありの実行の種類を出す', j.実行の種類 === 'md ありの実行');
  // md のパスが「なし」の依頼は、土台の実行の JSON を出すことを確かめるため
  r = run('なし', app);
  check('md のパスが「なし」のときは終了コード 0 で土台の実行', r.status === 0 && JSON.parse(r.stdout).実行の種類 === '土台の実行' && JSON.parse(r.stdout).工程 === '土台');
  const notGit = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'inspect-notgit-'));
  r = run('なし', notGit);
  fs.rmSync(notGit, { recursive: true, force: true });
  check('土台の実行で git のリポジトリでないと終了コード 1 と理由の 2 行', (r.status === 1 && /^理由: /m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr)) || r.status === 0);
  check('15 列の形は形の問題を「なし」にする', j.形の問題 === 'なし');
  check('テストベースを読む', j.テストベース.join(',') === 'a.md,b.md');
  check('元の md の絶対パスと、場所のファイルのパスを出す', j['元の md の絶対パス'] === fs.realpathSync(md) && j.場所のファイルのパス === path.join(app, 'e2e', 'cases', '結合', 'テストケースの場所.txt'));
  check('写しのパスを出さない', !('写しのパス' in j) && !('写しが結果の値を持つ' in j));
  // 14 列の例 1(注文の一覧と詳細、結合、古い名前の列「結果」、テストベースあり)。
  const old1 = path.join(tmp, 'old1.md');
  fs.writeFileSync(old1, `# 結合のテストケース\n\n- テストベース: 注文.md\n- テスト環境:\n\n| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n| OD-01 | 注文の一覧→注文の詳細 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 押す | 2. 出る | | | | | |\n${kari}`);
  r = run(old1, app);
  check('14 列の例 1 は終了コード 1 で形の問題を返し、標準エラーに直す箇所と直し方と理由の 2 行を出す', r.status === 1 && /14 列の古い形である。直し方: /.test(r.stderr) && /^理由: テストケースの md .*「古い方法」の章が中止とする形である/m.test(r.stderr) && /^ユーザーが次にすること: designing-black-box-test-cases/m.test(r.stderr) && JSON.parse(r.stdout).形の問題 === '列「つながる前の行」を持たない 14 列の古い形である' && JSON.parse(r.stdout).足りない列と節.length === 0);
  // 14 列の例 2(図書の貸し出し、単体、新しい名前の列「結果」、テストベースなし、2 行)。
  const old2 = path.join(tmp, 'old2.md');
  fs.writeFileSync(old2, `# 単体のテストケース\n\n- テスト環境:\n\n| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n| BK-01 | 貸し出し | 観点 | こと | 技法 | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 2 冊ある。 | なし | 1. 押す | 2. 出る | | | | | |\n| BK-02 | 返却 | 観点 | こと | 技法 | だれ: 利用者。画面: 返却(/returns)。データ: 貸し出し中の本が 1 冊ある。 | なし | 1. 押す | 2. 出る | | | | | |\n${kari}`);
  r = run(old2, app);
  // 14 列の古い形を、形の問題の文で知らせることを確かめるため
  check('14 列の例 2 も終了コード 1 で形の問題を返す', r.status === 1 && /14 列の古い形/.test(JSON.parse(r.stdout).形の問題) && JSON.parse(r.stdout).行の数 === 2);
  const md2 = path.join(tmp, 'new.md');
  // 列「結果」の古い名前を新しい名前に置き換えた md を作るため
  fs.writeFileSync(md2, `# 単体のテストケース\n\n- テスト環境:\n\n${head.replace('結果(合格、不合格、未実施)', '結果(合格、不合格、保留)')}${row}${kari}`);
  r = run(md2, app);
  check('新しい名前の列「結果」も受ける', r.status === 0 && JSON.parse(r.stdout).足りない列と節.length === 0);
  const nores = path.join(tmp, 'nores.md');
  // 列「結果」の見出しと区切りとセルを 1 つずつ除いた md を作るため
  fs.writeFileSync(nores, `# 単体のテストケース\n\n${head.replace('| 結果(合格、不合格、未実施) ', '').replace('|---|\n', '\n')}${row.replace('| | | | | |', '| | | | |')}${kari}`);
  r = run(nores, app);
  // 足りない列「結果」を、新しい名前で知らせることを確かめるため
  check('列「結果」がないときは新しい名前で出す', r.status === 1 && /列「結果\(合格、不合格、保留\)」/.test(r.stdout));
  const bad = path.join(tmp, 'bad.md');
  // 列「前提条件」を除き、節「仮に決めた点」もない md を作るため
  fs.writeFileSync(bad, `# 結合のテストケース\n\n${head.replace('| 前提条件 ', '')}${row}`);
  r = run(bad, app);
  // 足りない列と節の名前を、出力に出すことを確かめるため
  check('足りない列があると終了コード 1', r.status === 1 && /前提条件/.test(r.stdout) && /仮に決めた点/.test(r.stdout));
  // 結果は e2e のフォルダの結果のファイルに書くので、e2e/ に前の結果のファイルがあっても止めない。テストケースの md は書き換えない。
  fs.mkdirSync(path.join(app, 'e2e'), { recursive: true });
  fs.writeFileSync(path.join(app, 'e2e', '結果-結合-2.md'), '| ID | 結果(合格、不合格、保留) |\n|---|---|\n| TC-001 | 合格 |\n');
  const before = fs.readFileSync(md, 'utf8');
  r = run(md, app);
  check('前の結果のファイルがあっても終了コード 0 で、md を書き換えない', r.status === 0 && fs.readFileSync(md, 'utf8') === before);
  r = run(path.join(tmp, 'none.md'), app);
  check('ない md は終了コード 2 と理由の行', r.status === 2 && /^理由: /m.test(r.stderr));
  r = run(md, tmp);
  check('git のリポジトリでないと終了コード 2', r.status === 2 || spawnSync('git', ['-C', tmp, 'rev-parse']).status === 0);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
