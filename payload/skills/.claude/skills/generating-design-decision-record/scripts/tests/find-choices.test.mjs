#!/usr/bin/env node
// 目的: find-choices.mjs が、答えの文から決定の選択を書くこと(欠けた文、書き換わった文、前の画面の文では書かないこと)、選択のファイルの有無、版と「確かめの印」、強さの語を持つ文と基本の作りの決まり、振り分けを変えた文、--sentences の突き合わせを確かめることと、選ぶ画面の「確かめの印」の計算が同じ値になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-choices.mjs、build-choices.mjs、choices.mjs、make-sample.mjs、step-json.mjs、../共通/assets/skill-output-theme.js(build-choices.mjs 経由)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { classRow } from './step-json.mjs';
import { writeFixture, proposedSelection } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv, sha64 } from '../choices.mjs';
import { ANSWER_HEAD, ANSWER_TAIL, answerText, baseOf } from '../choice-answer.mjs';
import { addSelectionIds } from '../read-decisions.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-choices.mjs');
// 共通の切り替えの JS(../共通/assets/skill-output-theme.js)の script。画面の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
// 共通の、文のコピーの振る舞い。画面の script とは別の script に入る
const COPY_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'assets', 'ui', 'copy.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '').replace(COPY_SCRIPT, '');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-choices-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 画面と同じ関数で、選択から答えの文を作る。
const textOf = (tmp, sel) => answerText(sel, baseOf(JSON.parse(fs.readFileSync(path.join(tmp, '決定の候補.json'), 'utf8'))), ANSWER_HEAD, ANSWER_TAIL);

test('選択の確かめと、振り分けを変えた文', () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(result);
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '振り分け-1.json'), JSON.stringify({ 文: [classRow(1, '規則: Components', '必ず使う。', '直す'), classRow(2, '決まりでない: 背景・由来', '背景です。')] }));
  // 決まりの取り出しの結果。文 1 は規則、文 2 は、渡した欄に入れる。
  const extracted = (over) => fs.writeFileSync(path.join(tmp, 'rules-1.json'), JSON.stringify({ 規則: [{ 置く節: 'Components', 規則の文: '使う', 決まりの対象: '章', 引用: '必ず使う。', 重さ: '直す', 確かめる場所: 'コード', 合格の例: 'a', 違反の例: 'b', 例文の出どころ: '実行者が書いた', トークン: [], 番号: [1] }], 入れなかった決まり: [], 食い違う決まりの組: [], 決まりでない: [], トークンの定義: [], 'Overview の文': [], ...over }));
  extracted({ 決まりでない: [{ 番号: 2, 理由: '背景・由来' }] });
  build(project, tmp, result);
  const save = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel)); };
  // 選択から答えの文のファイルを書いて、--answer で読ませる。
  const answer = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(tmp, '決定の選択の答え.txt'), textOf(tmp, sel)); return run(result, tmp, '--answer', path.join(tmp, '決定の選択の答え.txt')); };
  const approvals = () => JSON.parse(fs.readFileSync(path.join(result, '承認の記録.json'), 'utf8')).承認;
  const back = (r) => {
    assert.ok(r.stderr.includes(`ユーザーが次にすること: ${path.join(result, '決定の選択.html')} で選び直して、できた文をコピーしてチャットに貼る`), r.stderr);
    assert.doesNotMatch(r.stderr, /step\s*\d/);
  };
  // --sentences の外れは、スキルが止まるので、もう一度の依頼に案内する。
  const rerun = (r) => {
    assert.match(r.stderr, /ユーザーが次にすること: 決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す/);
    assert.doesNotMatch(r.stderr, /step\s*\d/);
  };
  for (const args of [[result, tmp], [result, tmp, '--answer'], [result, tmp, '--sentences', 'x'], [result, tmp, '--answer', 'a', 'b']]) assert.equal(run(...args).status, 2, args.join(' '));
  const missing = run(result, tmp, '--sentences');
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /選択のファイル .* がない/);
  const noAnswer = run(result, tmp, '--answer', path.join(tmp, 'ない.txt'));
  assert.equal(noAnswer.status, 2);
  assert.match(noAnswer.stderr, /答えの文のファイル .* を読めない/);
  const broken = run(result, path.join(D, 'ない'), '--sentences');
  assert.equal(broken.status, 2);
  assert.doesNotMatch(broken.stderr, /で選び直|step\s*\d/);

  const sel = proposedSelection(tmp);
  // 画面に埋めた関数の文が、同じ印を出す。
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  // 画面に埋めた関数の部分(collect の前まで)だけを取り出す
  const functions = withoutTheme(html).match(/<script>([\s\S]*?)\nfunction collect/)[1];
  assert.equal(vm.runInNewContext(`${functions}\nfnv(canonical(${JSON.stringify(sel)}))`), sel['確かめの印']);
  assert.equal(sel['版'], sha64(fs.readFileSync(path.join(tmp, '決定の候補.json'))), '版は決定の候補の sha256(64 桁)');

  // 承認は、中身が合った選択を読んだときに、追記だけで残る。
  sel['文']['1:2'] = '保留';
  let r = answer(sel);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(result, '決定の選択.json'), 'utf8')), addSelectionIds(sel), '答えの文から、識別と番号を付けた選択の全体を書く');
  assert.deepEqual(JSON.parse(r.stdout)['変わった文'].map((x) => [x.key, x.from, x.to]), [['1:2', '決まりでない: 背景・由来', '保留']]);
  assert.deepEqual(JSON.parse(r.stdout)['規則の文'], [{ key: '1:1', 置く節: 'Components', 重さ: '直す', text: '必ず使う。', 決まりの対象: '', 例文: '実行者が書く' }]);
  assert.equal(approvals().length, 1);
  assert.deepEqual(Object.keys(approvals()[0]), ['識別', '番号', '一覧', '一覧の版', '承認した日', '選択の確かめの印']);
  assert.equal(approvals()[0].一覧の版, sel['版']);
  assert.equal(answer(sel).status, 0);
  assert.equal(approvals().length, 1, '同じ版と印の承認は、重ねて追記しない');
  const differ = run(result, tmp, '--sentences');
  assert.equal(differ.status, 1);
  rerun(differ);
  assert.match(differ.stderr, /直すところ: 文「背景です。」/);
  extracted({ 入れなかった決まり: [{ 引用: '背景です。', 理由: '保留', 番号: [2] }] });
  assert.equal(run(result, tmp, '--sentences').status, 0);

  // 選択が保存し直されると、前の承認は残したまま、新しい承認を追記する。承認のない選択は、--sentences で止まる。
  const first = approvals()[0];
  sel['文']['1:2'] = '入れなかった決まり: 画面のファイルでも画面でも合否が 1 つに決まらない';
  save(sel);
  const unapproved = run(result, tmp, '--sentences');
  assert.equal(unapproved.status, 5, '承認がないときは、聞き直すために、ほかの外れと違う終了コードで止まる');
  assert.match(unapproved.stderr, /ユーザーが次にすること: .*決定の選択\.html で選び直して/);
  assert.match(unapproved.stderr, /承認の記録に、今の決定の選択.*の承認がない/);
  assert.equal(answer(sel).status, 0);
  assert.equal(approvals().length, 2);
  assert.deepEqual(approvals()[0], first);
  assert.notEqual(approvals()[1].選択の確かめの印, first.選択の確かめの印);
  assert.equal(run(result, tmp, '--sentences').status, 0);

  // 形、版、印、つながりの外れ
  const bad = (edit, pattern, label) => { const x = JSON.parse(JSON.stringify(sel)); edit(x); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(x)); const e = run(result, tmp, '--sentences'); assert.equal(e.status, 1, label); assert.match(e.stderr, pattern, label); rerun(e); };
  bad((x) => { x['値'] = {}; }, /\/値: 値の型が array でない/, '値が配列でない');
  bad((x) => { delete x['文']; }, /\/文: 必須の欄がない/, '文がない');
  bad((x) => { x['部品'][0]['区分'] = '大事'; }, /\/部品\/0\/区分/, '区分が選択肢にない');
  bad((x) => { x['余り'] = 1; }, /\/余り: 形にない欄がある/, '書いていない欄');
  bad((x) => { x['確かめの印'] = '00000000'; }, /確認用のコード/, '確認用のコードが違う');
  bad((x) => { x['版'] = 'f'.repeat(64); x['確かめの印'] = fnv(canonical(x)); }, /版\(決定の候補の sha256\)か確認用のコードが、今の決定の候補と合わない/, '版が今の決定の候補と違う');
  bad((x) => { x['値'][0]['値の内容の番号'] = 'v-ffffffffffffffff'; x['確かめの印'] = fnv(canonical(x)); }, /\/値\/0\/値の内容の番号: 値 v-ffffffffffffffff が 画面の見た目の現状調査結果\.json のどの分類の値にもない/, '値の内容の番号が画面の見た目の現状調査結果にない');
  bad((x) => { x['部品'][0]['部品の内容の番号'] = 'p-ffffffffffffffff'; x['確かめの印'] = fnv(canonical(x)); }, /\/部品\/0\/部品の内容の番号: 値 p-ffffffffffffffff が .*にない/, '部品の内容の番号が画面の見た目の現状調査結果にない');
  bad((x) => { x['部品'][0]['まとまりの内容の番号'] = 'g-ffffffffffffffff'; x['確かめの印'] = fnv(canonical(x)); }, /\/部品\/0\/まとまりの内容の番号: 値 g-ffffffffffffffff が .*にない/, 'まとまりの内容の番号が画面の見た目の現状調査結果にない');

  save(sel);
  const kept = fs.readFileSync(path.join(result, '決定の選択.json'), 'utf8');
  sel['文']['1:1'] = '決まりでない: 例';
  const strong = answer(sel);
  assert.equal(strong.status, 1);
  assert.match(strong.stderr, /強さの語/);
  back(strong);
  assert.match(strong.stderr, /直すところ: 文「必ず使う。」/);
  sel['文']['1:1'] = '規則: Components';
  sel['部品'].find((e) => e['区分'] === '基本')['区分'] = '変種';
  assert.match(answer(sel).stderr, /基本の作りがない/);

  // 外れた答えの文は、終了コード 1 で画面に戻し、前の選択と承認を変えない。
  const good = textOf(tmp, JSON.parse(kept));
  const paste = (text, pattern, label) => {
    fs.writeFileSync(path.join(tmp, '答え.txt'), text);
    const e = run(result, tmp, '--answer', path.join(tmp, '答え.txt'));
    assert.equal(e.status, 1, label);
    assert.match(e.stderr, pattern, label);
    back(e);
  };
  paste('保存した', /始まりの行/, '答えの文でない');
  paste(good.replace(ANSWER_TAIL, ''), /途中で切れている/, '途中で切れた文');
  // 文の行を 1 行だけ消して、欠けた文にする
  paste(good.replace(/^文 1:2.*\n/m, ''), /確認用のコードが、書かれた選びと合わない/, '行が欠けた文');
  paste(good.replace('文 1:2:', '文 9:9:'), /今の決定の候補にない/, '候補にない番号');
  // 版の行だけを、別の画面の版に替える
  paste(good.replace(/^版: .*/m, `版: ${'f'.repeat(64)}`), /前の画面で作った文/, '前の画面の文');
  paste(good.replace('文 1:2: ', '文1:2: '), /決めた形でない/, '形が崩れた行');
  assert.equal(fs.readFileSync(path.join(result, '決定の選択.json'), 'utf8'), kept, '外れた答えの文は、前の選択を書き換えない');
  assert.equal(approvals().length, 2);
  // 前後に書かれた文と、行末の CR は、読み飛ばす。
  fs.writeFileSync(path.join(tmp, '答え.txt'), `これでお願いします。\n${good.replace(/\n/g, '\r\n')}\r\nよろしく。`);
  assert.equal(run(result, tmp, '--answer', path.join(tmp, '答え.txt')).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(result, '決定の選択.json'), 'utf8')), JSON.parse(kept));
});
