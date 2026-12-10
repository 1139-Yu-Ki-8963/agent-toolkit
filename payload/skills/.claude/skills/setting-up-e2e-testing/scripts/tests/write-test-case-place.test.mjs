#!/usr/bin/env node
// 目的: write-test-case-place.mjs が、元の md の形を確かめ、違反がないときだけ場所のファイルを書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-test-case-place.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-test-case-place.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'place-test-')));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 元の md は、古い名前の列「結果(合格、不合格、未実施)」を持つ 15 列の形と、新しい名前の 15 列の形の 2 つ。14 列の形は場所のファイルを書かずに止める。
const H15OLD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const H15 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const H14 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const tail = '\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n';
// 例 1(15 列、古い名前の列「結果」、結合、注文の一覧と詳細。元の md は docs/ の下でアプリの外): 前提条件の 1 行目は形に合わず、2 行目は「A か B」の呼び名と、つながる前の行 TC-001 を持つ。
const rows1 = '| TC-001 | 画面 | 観点 | こと | 技法 | 注文が 1 件ある | なし | なし | 1. 押す | 2. 出る | | | | | |\n| TC-002 | 画面 | 観点 | こと | 技法 | だれ: 店員か店長。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | TC-001 | 値 | 1. 押す | 2. 出る | | | | | |\n';
const src1 = `# 結合のテストケース\n\n- テストベース: a.md\n- テスト環境:\n\n${H15OLD}\n${rows1}${tail}`;
// 例 2(15 列、新しい名前の列「結果」、単体、図書の貸し出しと返却、冒頭の行「- テスト環境:」なし。元の md はアプリのリポジトリの中): 元の列「つながる前の行」が形に合わない。
const row2 = '| BK-01 | 画面 | 観点 | こと | 技法 | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 2 冊ある。 | 前の行 | 値 | 1. 押す | 2. 出る | | | | | |';
const src2 = `# 単体のテストケース\n\n- テストベース: b.md\n\n${H15}\n${row2}\n${tail}`;
try {
  const srcPath = path.join(tmp, 'docs', 'テスト', 'テストケース-結合.md');
  fs.mkdirSync(path.dirname(srcPath), { recursive: true });
  fs.writeFileSync(srcPath, src1);
  const e2e1 = path.join(tmp, 'my-web-app', 'e2e');
  const place1 = path.join(e2e1, 'cases', '結合', 'テストケースの場所.txt');
  // --compare が、場所のファイルを書かずに、比べた結果と提案の行を出すことを確かめるため
  let r = run('--compare', srcPath, e2e1);
  check('--compare は、書く前に「ない」を出し、提案の行も出し、場所のファイルを書かない', r.status === 0 && r.stdout.includes(`ない: ${place1}`) && /提案: TC-001/.test(r.stdout) && !fs.existsSync(place1));
  r = run(srcPath, e2e1);
  check('書いたあとの --compare は「同じ」を出す', run('--compare', srcPath, e2e1).stdout.includes(`同じ: ${place1}`));
  fs.writeFileSync(place1, '/別の/md\n');
  check('中身の違う場所のファイルは、--compare で「違う」を出し、書き換えない', run('--compare', srcPath, e2e1).stdout.includes(`違う: ${place1}`) && fs.readFileSync(place1, 'utf8') === '/別の/md\n');
  r = run('--ask', srcPath, e2e1);
  check('--ask は、中身の違う場所のファイルを書かずに終了コード 3 と上書きするファイルの行を出す', r.status === 3 && r.stdout.includes(`上書きするファイル: ${place1}`) && fs.readFileSync(place1, 'utf8') === '/別の/md\n');
  r = run(srcPath, e2e1);
  check('元の文のままの md は終了コード 0', r.status === 0);
  check('場所のファイルに、元の md の絶対パスを 1 行で書く', fs.readFileSync(place1, 'utf8') === `${srcPath}\n` && r.stdout.includes(`場所のファイル: ${place1}`));
  r = run('--ask', srcPath, e2e1);
  check('--ask は、中身が同じなら書かずに終了コード 0', r.status === 0 && r.stdout.includes(`同じ: ${place1}`) && !r.stdout.includes('書いた: '));
  const e2eAsk = path.join(tmp, 'e2e-ask');
  r = run('--ask', srcPath, e2eAsk);
  check('--ask は、ない場所のファイルを書いて終了コード 0', r.status === 0 && /^書いた: /m.test(r.stdout) && fs.existsSync(path.join(e2eAsk, 'cases', path.basename(path.dirname(place1)), 'テストケースの場所.txt')));
  check('元の md を書き換えない', fs.readFileSync(srcPath, 'utf8') === src1);
  check('写しを作らない', !fs.existsSync(path.join(e2e1, 'テストケース')));
  // 形に合わない前提条件の行だけを、提案で出すことを確かめるため
  check('形に合わない前提条件は違反にせず提案で出す', /提案: TC-001: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でない/.test(r.stdout) && !/提案: TC-002/.test(r.stdout));
  // 相対のパスで渡しても、場所のファイルは絶対パスを持つ。
  r = spawnSync(process.execPath, [script, path.join('docs', 'テスト', 'テストケース-結合.md'), path.join('my-web-app', 'e2e')], { encoding: 'utf8', cwd: tmp });
  check('相対のパスで渡しても、絶対パスを書く', r.status === 0 && fs.readFileSync(place1, 'utf8') === `${srcPath}\n`);
  const app2 = path.join(tmp, 'library-app');
  const src2Path = path.join(app2, 'テスト', 'テストケース-単体.md');
  fs.mkdirSync(path.dirname(src2Path), { recursive: true });
  fs.writeFileSync(src2Path, src2);
  r = run(src2Path, path.join(app2, 'e2e'));
  // 列「つながる前の行」の形を、提案で出すことを確かめるため
  check('元の列「つながる前の行」の形は提案で出し終了コード 0', r.status === 0 && /提案: BK-01: つながる前の行が「なし」か「、」で並べた ID でない/.test(r.stdout));
  check('例 2 の場所のファイルも書く', fs.readFileSync(path.join(app2, 'e2e', 'cases', '単体', 'テストケースの場所.txt'), 'utf8') === `${src2Path}\n`);
  // つながる前の行に、表にない ID BK-09 を指させるため
  fs.writeFileSync(src2Path, src2.replace('| 前の行 |', '| BK-09 |'));
  r = run(src2Path, path.join(app2, 'e2e'));
  // 表にない ID を指すつながる前の行を、提案で出すことを確かめるため
  check('元の列「つながる前の行」が表にない ID を指すときは提案で出し終了コード 0', r.status === 0 && /提案: BK-01: つながる前の行の BK-09 が、この表の ID にない/.test(r.stdout));
  // 違反は、元の md を直すほかに消せないので、場所のファイルを書かずに終了コード 1 で出す。
  const dup = path.join(tmp, '重なり.md');
  // ID の重なる行と、形の違う番号「仮1」を持つ md を作るため
  fs.writeFileSync(dup, `# 総合のテストケース\n\n${H15}\n${rows1}${rows1.split('\n')[0]}\n${tail.replace('| 仮-1 |', '| 仮1 |')}`);
  r = run(dup, path.join(tmp, 'e2e-dup'));
  // ID の重なりと仮-番号の形の違反を出すことを確かめるため
  check('ID の重なりと仮-番号の形は終了コード 1 で、場所のファイルを書かない', r.status === 1 && /TC-001: 行が 2 行ある/.test(r.stderr) && /番号が「仮-<数>」の形でない/.test(r.stderr) && /問題あり: .+。直し方: /.test(r.stderr) && !fs.existsSync(path.join(tmp, 'e2e-dup', 'cases', '総合', 'テストケースの場所.txt')));
  const order = path.join(tmp, '並び.md');
  // 列「対象」と「テスト観点」の順を入れ替えた md を作るため
  fs.writeFileSync(order, `# 結合のテストケース\n\n${H15.replace('| 対象 | テスト観点 |', '| テスト観点 | 対象 |')}\n${rows1}${tail}`);
  r = run(order, path.join(tmp, 'e2e-order'));
  // 列の並びの違反を出すことを確かめるため
  check('列の並びが違うと終了コード 1', r.status === 1 && /列の並びが違う/.test(r.stderr));
  // 14 列の元は、場所のファイルを書かずに終了コード 2 で止める(例 1: 注文、例 2: 図書)。
  const old1 = path.join(tmp, '古い1.md');
  fs.writeFileSync(old1, `# 結合のテストケース\n\n- テスト環境:\n\n${H14}\n| OD-01 | 画面 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 押す | 2. 出る | | | | | |\n${tail}`);
  r = run(old1, path.join(tmp, 'e2e-old1'));
  // 14 列の古い形の中止の理由を出すことを確かめるため
  check('14 列の元の例 1 は場所のファイルを書かずに終了コード 2', r.status === 2 && /14 列の古い形である。直し方: /.test(r.stderr) && r.stdout === '' && !fs.existsSync(path.join(tmp, 'e2e-old1')));
  const old2 = path.join(tmp, '古い2.md');
  // 列「結果」の古い名前の「未実施」を「保留」に置き換えた 14 列の md を作るため
  fs.writeFileSync(old2, `# 単体のテストケース\n\n${H14.replace('未実施', '保留')}\n| BK-01 | 貸し出し | 観点 | こと | 技法 | 本が 2 冊ある | なし | 1. 押す | 2. 出る | | | | | |\n| BK-02 | 返却 | 観点 | こと | 技法 | 本が 1 冊ある | なし | 1. 押す | 2. 出る | | | | | |\n${tail}`);
  r = run(old2, path.join(tmp, 'e2e-old2'));
  // 列「つながる前の行」を持たない md の中止の理由を出すことを確かめるため
  check('14 列の元の例 2 も場所のファイルを書かずに終了コード 2', r.status === 2 && /列「つながる前の行」を持たない/.test(r.stderr) && r.stdout === '' && !fs.existsSync(path.join(tmp, 'e2e-old2')));
  const nohead = path.join(tmp, '見出しなし.md');
  fs.writeFileSync(nohead, `${H15}\n${rows1}${tail}`);
  check('1 行目が「# <工程>のテストケース」でないと終了コード 2', run(nohead, path.join(tmp, 'e2e-nohead')).status === 2);
  check('ない md は終了コード 2', run(path.join(tmp, 'ない.md'), e2e1).status === 2);
  r = run('--ask', path.join(tmp, 'ない.md'), e2e1);
  check('--ask で読めない md は終了コード 2 と理由の 2 行', r.status === 2 && /^理由: 元のテストケースの md /m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr));
  r = run('--ask', dup, path.join(tmp, 'e2e-dup'));
  check('--ask で表の形が違うと終了コード 1 と理由の 2 行', r.status === 1 && /^理由: 元のテストケースの md .*の表の形が違う/m.test(r.stderr));
  check('引数が足りないと終了コード 2', run(srcPath).status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
