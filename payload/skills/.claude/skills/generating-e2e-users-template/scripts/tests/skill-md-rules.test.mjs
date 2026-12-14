#!/usr/bin/env node
// 目的: SKILL.md が、実行者が決まりから外れないための禁止の文(アプリのファイルを read-masked.mjs の出力でだけ読む、ファイルの名前を list-account-files.mjs の出力でだけ得る、DB にスキルのスクリプトのほかの問い合わせを流さない、結果の JSON を自前のスクリプトで作らない、中間のファイルを一時フォルダにだけ書く)と、「決まらない」で自分の判断で続けない文と、終了コード 1 のときに指摘どおりに直して 2 回まで流し直す文(step 3-8 と 4-2)と、アカウントの行を持たないファイルを noAccountFiles に入れる文(step 3-8)と、step 3-1 までのコマンドを各 step のコマンドに限り作業フォルダとアプリのリポジトリのファイルを一覧しない文(step 1-1、1-2、3-1)と、リファレンスの問い 7 の、利用者の表の候補が 2 つ以上あるときの 3 つの順とそれぞれの順の例と、選択肢を提示するツールがない実行者が、全スキル共通の決まりのとおりに判断の材料と番号付きの選択肢を出して回答を待ち、推奨を自分で選ばず、待つ間は一時フォルダを消さない全体の決まりの文と、ROLE が同じ利用者の数を出す文(step 4-1 と 6-1)を持つかを、文の有無で確かめる。
// 引数: なし
// 読むもの: スキルのフォルダの SKILL.md、assets/進め役/流れ.md、assets/進め役/集めたアカウントの一覧の表示.md、assets/進め役/使う人が実行するコマンドの表示.md、references/アカウントの判定の基準と結果の形.md
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const text = fs.readFileSync(path.join(here, '..', '..', 'SKILL.md'), 'utf8');
// SKILL.md から移した step と表は、流れ.md と構成.md と表示の型にあるので、合わせて読む
const read = (...p) => fs.readFileSync(path.join(here, '..', '..', ...p), 'utf8');
const flow = read('assets', '進め役', '流れ.md');
const layout = read('assets', 'guide', '構成.md');
const all = `${text}\n${flow}`;
// 「### step <番号> 」の見出しから、次の「### 」か「## 」の見出しの前までを、その step の文とする(SKILL.md か流れ.md)
const stepText = (no) => {
  const start = all.indexOf(`### step ${no} `);
  assert.ok(start >= 0, `step ${no} の見出しがある`);
  const rest = all.slice(start + 1);
  const end = rest.search(/\n#{2,3} /);
  return end < 0 ? rest : rest.slice(0, end);
};
const overview = text.slice(text.indexOf('## 全体像'), text.indexOf('### 開始時の入力'));

// 全体の決まりの禁止の文
for (const s of [
  'read-masked.mjs の出力でだけ読み',
  'ファイルの名前の一覧を、list-account-files.mjs の出力でだけ得る',
  '`cat`、`head`、`tail`、`less`、`grep`、`sed`、`awk`、`find`、`ls`、`wc`、`tree`、`node -e` と、自前のスクリプトで読まない',
  'step 3-2 より前に、作業フォルダとアプリのリポジトリのファイルを一覧しない',
  'DB に、スキルのスクリプトのほかの問い合わせを流さない',
  '集めたアカウントの結果の JSON を、ファイルを書くツールで書き、自前のスクリプトで作らない',
  '中間成果物を、step 3-1 の一時フォルダの中にだけ書く',
  '自分の判断で続けずに、その step の中止の行き先に従う',
  '推奨の選択肢を自分で選んで進めない',
]) assert.ok(overview.includes(s), `全体の決まりが「${s}」を持つ`);

// 「決まらない」に当たったときに、自分の判断で値を埋めず、確かめのスクリプトの中止の行き先に従う文
// 終了コード 1 で標準エラーの最後の行が「流し直し: できる」のときだけ、指摘どおりに結果の JSON を直して 2 回まで流し直す文
for (const no of ['3-8', '4-2']) {
  const t = stepText(no);
  assert.ok(t.includes('references/アカウントの判定の基準と結果の形.md') && t.includes('ほか(「決まらない」を持つときと、2 回流し直しても 0 にならないときを含む)→ 中止'), `step ${no} が、結果の形のリファレンスを読み、「決まらない」で自分の判断で続けずに中止する文を持つ`);
  assert.ok(t.includes('終了コードが 1 で、標準エラーの最後の行が「流し直し: できる」のときは、標準エラーの行が指す欄だけを') && t.includes('同じコマンドを流し直す。流し直しは 2 回までとする。'), `step ${no} が、終了コード 1 のときに指摘どおりに直して流し直してよい回数を持つ`);
}
assert.ok(stepText('4-2').includes('アカウントの行でないとした、ID を持つ行(noAccountFiles の idLines)をアカウントの行とする直す点は、') && stepText('4-2').includes('その行の番号を idLines から外して直す') && stepText('4-1').includes('アカウントの行でないとした docs/旧一覧.md:3 をアカウントの行にする'), 'step 4-1 の直すの例と step 4-2 が、idLines の行をアカウントの行にする直し方を持つ');
assert.ok(stepText('3-8').includes('伏せて読んだ中身に、どの件にも書かないアカウントの行がないファイルのパスを noAccountFiles に入れる'),'step 3-8 が、アカウントの行を持たないファイルを noAccountFiles に入れる文を持つ');
// step 3-2 より前の一覧を、step の本文で止める
assert.ok(stepText('1-1').includes('step 1-1 から step 3-1 で流すコマンドは、各 step に書かれたコマンドだけとし、作業フォルダとアプリのリポジトリのファイルを一覧しない。'), 'step 1-1 の本文が、step 3-1 までのコマンドを各 step のコマンドに限り、一覧しない決まりを持つ');
for (const no of ['1-2', '3-1']) assert.ok(stepText(no).includes('この step で流すコマンドは、この step に書かれたコマンドだけとし、作業フォルダとアプリのリポジトリのファイルを一覧しない。'), `step ${no} の本文が、一覧しない決まりを持つ`);
// リファレンスの問い 7 が、利用者の表の候補が 2 つ以上あるときの 3 つの順と、それぞれの順の例を持つ
{
  const ref = read('references', 'アカウントの判定の基準と結果の形.md');
  const q7 = ref.slice(ref.indexOf('### 問い 7'), ref.indexOf('### 問い 8'));
  assert.ok(q7.includes('- 基準(利用者の表の候補が 2 つ以上あるとき):') && q7.includes('ほかの材料(表の並び、名前の短さ、自分の好み)で選ばない'), '問い 7 が、候補が 2 つ以上あるときの基準と、ほかの材料で選ばない文を持つ');
  for (const s of ['  1. ログインのアカウントを表す列(パスワードかハッシュの列、ロックの列、ログインの失敗の回数の列のどれか)を持つ表。', '  2. 1 で決まらないとき', '  3. 2 でも決まらないとき']) assert.ok(q7.includes(s), `問い 7 が、順「${s.trim().slice(0, 12)}」を持つ`);
  const example = (head) => q7.split('\n').find((l) => l.startsWith(`- ${head}(利用者の表の候補が 2 つ以上あるとき):`)) || '';
  assert.ok(example('当たる例').includes('1 の順で') && example('当たる例').includes('2 の順で'), '問い 7 の当たる例が、1 の順と 2 の順の例を持つ');
  assert.ok(example('当たらない例') !== '', '問い 7 が、候補が 2 つ以上あるときの当たらない例を持つ');
  assert.ok(example('境目の例').includes('3 の順で') && example('境目の例').includes('「利用者の表が 2 つ以上あり 1 つに決まらない」'), '問い 7 の境目の例が、3 の順の例を持つ');
}
assert.ok(read('references', 'アカウントの判定の基準と結果の形.md').includes('「決まらない」に当たった行と件は、値を埋めたり飛ばしたりせずに、undecided か active に「決まらない」として書く。'), 'step 3-8 と 4-2 が全文読むリファレンスが、「決まらない」の行と件を値で埋めずに書く文を持つ');

// 選択肢を提示するツールがない実行者は、全スキル共通の決まりのとおり、判断の材料と番号付きの選択肢と推奨する理由を出して回答を待ち、推奨を自分で選ばず、待つ間は一時フォルダを消さない
{
  assert.ok(overview.includes('選択肢を提示するツールがないときは、全スキル共通の決まりの「1. ツールの呼び方」のとおり、質問の前に出す文面と、質問の文と、番号付きの選択肢と、推奨する理由をチャットに出して回答を待ち、推奨の選択肢を自分で選んで進めない。'), '全体の決まりが、全スキル共通の決まりのとおりに回答を待ち、推奨を自分で選ばない文を持つ');
  assert.ok(overview.includes('回答を待つ間は、一時フォルダを消さず、') && overview.includes('の 1 行を出し、その問いへのユーザーの回答を受けたら、その回答を選んだ選択肢として、その step の行き先へ進む。'), '全体の決まりが、待つ間は一時フォルダを消さず、回答を受けたら同じ step の行き先へ進む文を持つ');
  for (const no of ['1-3', '3-5', '4-1', '5-3']) {
    assert.ok(/ユーザー確認の step\(step [^)]+\)/.test(overview) && overview.match(/ユーザー確認の step\(step ([^)]+)\)/)[1].split('、').includes(no) && stepText(no).split('\n')[0].endsWith('[ユーザー確認]'), `全体の決まりが、ユーザー確認の step ${no} を挙げる`);
  }
}
// step 4-1 は、アカウントの一覧(DB を読まなかった理由の 2 行と、アカウントごとの塊)を、質問の前に表示する。表示の行の決まりは、表示の型 assets/進め役/集めたアカウントの一覧の表示.md にある
const listType = read('assets', '進め役', '集めたアカウントの一覧の表示.md');
const commandType = read('assets', '進め役', '使う人が実行するコマンドの表示.md');
{
  const t = stepText('4-1');
  const list = t.indexOf('質問の前に、「集めたアカウントの一覧」の表示のファイルの中身を');
  const ask = t.indexOf('質問: ');
  assert.ok(list >= 0 && ask > list, 'step 4-1 が、一覧の表示の文を質問より前に持つ');
  assert.ok(t.includes('assets/進め役/集めたアカウントの一覧の表示.md'), 'step 4-1 が、表示の型のパスを持つ');
  for (const s of ['DB を読まなかった理由: <DB を読まなかった理由>', 'ファイルにだけある権限を持つ利用者の数', '**宣言したファイルの外にある ID の一覧**', 'DB の行の数と利用者の数が合わない']) assert.ok(listType.includes(s), `表示の型が「${s}」の行を持つ`);
}
// step 3-10 と 4-3 は、一覧を標準出力の全文でなく要約で受け取り、step 4-1 が表示のファイルを読む(出力が大きく、ツールが省くため)
for (const no of ['3-10', '4-3']) assert.ok(stepText(no).includes('標準出力の要約の JSON を「集めたアカウントの一覧の要約」(件数の count は、0 件のときにこの step ' + no + ' で中止するので、1 以上'), `step ${no} が、要約を受け取り、0 件のときにその step で中止することを持つ`);
assert.ok(stepText('4-1').includes('displayFiles のファイル(一覧のファイルを分けて書いたもの)を、ファイルを読むツールで 1 つずつ最後の行まで読み'), 'step 4-1 が、表示のファイルをファイルを読むツールで読む文を持つ');
// step 7-1 の確かめは、全体の決まりが、check-final-outputs.mjs の引数を最終出力の表の山かっこの名前ごとに書き、終了コード 2 のときだけ 1 回流し直すと決める(終了コード 1 は、全スキル共通の決まりの章「5. 最終出力の確認とユーザーへの完了の報告」のとおり中止する)
{
  const t = overview;
  assert.ok(t.includes('"出力先のフォルダ=<出力先のフォルダ>" "ツールのフォルダのパス=<ツールのフォルダのパス>"'), '全体の決まりが、山かっこの名前ごとの引数を書く');
  assert.ok(t.includes('終了コード 2(呼び出しの誤り') && t.includes('1 回だけ流し直す') && t.includes('より先に使う'), '全体の決まりが、終了コード 2 のときだけ流し直す');
  const table = text.slice(text.indexOf('### 最終出力'), text.indexOf('## できないこと'));
  const names = [...new Set([...table.matchAll(/`[^`]*<([^<>]+)>[^`]*`/g)].map((m) => m[1]))];
  for (const n of names) assert.ok(t.includes(`"${n}=<${n}>"`), `step 7-1 が、最終出力の表の山かっこの名前 ${n} の引数を書く`);
}
// ROLE が同じ利用者の数を、step 4-1 の一覧の前の表示と、step 6-1 の使う人が実行するコマンドの表示に出す(区分の欄がなく ROLE で役割を区別できないことを、ユーザーが見て直せるようにするため)
assert.ok(listType.includes('ROLE が同じ利用者の数: <ROLE が同じ利用者の数> 人'), 'step 4-1 の表示の型が、一覧の前に ROLE が同じ利用者の数を出す文を持つ');
assert.ok(stepText('6-1').includes('assets/進め役/使う人が実行するコマンドの表示.md') && commandType.includes('ROLE が同じ利用者の数: <ROLE が同じ利用者の数> 人'), 'step 6-1 の表示の型が、ROLE が同じ利用者の数を出す文を持つ');
// 前提ツールの表の node の行の版の欄が確かめのコマンドの版を持ち、「ツールの有無を確かめるコマンド」を、表の字のまま流すと、テストを流す node(20.12.0 以上)で終了コード 0 になる
{
  const row = text.split('\n').find((l) => l.startsWith('| node | 前提 |'));
  const cells = row.split(/(?<!\\)\|/).map((c) => c.trim());
  assert.equal(cells[3], '20.12.0 以上(21 系は 21.7.0 以上)', '前提ツールの表の node の版は、確かめのコマンドが確かめる版');
  assert.ok(overview.includes('node は、read-masked.mjs が使う parseEnv を持つ 20.12.0 以上(21 系は 21.7.0 以上)'), '全体の決まりが、node の版を、read-masked.mjs が使う parseEnv を持つ 20.12.0 以上(21 系は 21.7.0 以上)とする');
  // parseEnv を読み込むのは read-masked.mjs で、fill-users-env.mjs は読み込まない(全体の決まりの文を、今の作りに合わせるため)
  assert.ok(/import \{[^}]*\bparseEnv\b[^}]*\} from 'node:util'/.test(read('scripts', 'read-masked.mjs')), 'read-masked.mjs は parseEnv を読み込む');
  assert.ok(!/import \{[^}]*\bparseEnv\b[^}]*\} from 'node:util'/.test(read('assets', 'fill-users-env.mjs')), 'fill-users-env.mjs は parseEnv を読み込まない');
  const cmd = cells[5].replace(/^`|`$/g, '');
  const m = /^node -e "(.*)"$/.exec(cmd);
  assert.ok(m && !cmd.includes('\\|'), `node の行のコマンドは、表の区切りの字を逃がす \\| を持たない node -e の形(${cmd})`);
  const r = spawnSync(process.execPath, ['-e', m[1]]);
  assert.equal(r.status, 0, `node の行のコマンドを表の字のまま流すと 0(${r.stderr})`);
  // parseEnv は 20.12.0 と 21.7.0 で入ったので、20.11 系と 21.0〜21.6 系は 1、ほかは 0
  for (const [v, want] of [['20.11.1', 1], ['20.12.0', 0], ['21.6.2', 1], ['21.7.0', 0], ['22.0.0', 0], ['18.20.0', 1], ['24.1.0', 0]]) {
    const r2 = spawnSync(process.execPath, ['-e', m[1].replace('process.versions.node', `'${v}'`)]);
    assert.equal(r2.status, want, `版が ${v} のときは ${want}`);
  }
}
console.log('skill-md-rules.test.mjs: すべて合格');
