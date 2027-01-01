#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/check-report.sql のテスト。texts.json の形(空の欄、決まっていない欄、型)と where のファイルと行が 決まり/まとめ.sql/facts-common.sql の確かめで外れとして出ること、数で決まる欄が下書きのまま残ること、空の文の欄、「確かめていない」「未確認」、40 字を超える題、条件を書いた題、作りの言葉と専門の言葉(かぎかっこで引いた画面の文字と、直し方と直す場所は除く)、ない番号を指す「直すところ N」、外れた回数と終了コードを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node check-report.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RUN = [path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/check-report.sql'];
const TEXTS = { fixes: ['title', 'expected', 'actual', 'frameLabel', 'fix', 'where'], decisions: ['title', 'expected', 'actual', 'candidates', 'recommend'] };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'check-report-test-'));
// 直す場所の行の確かめに使う、20 行を持つファイルを用意するため。
fs.writeFileSync(path.join(tmp, '一覧.html'), Array.from({ length: 20 }, (_, i) => '<p>' + (i + 1) + '</p>').join('\n') + '\n');
fs.mkdirSync(path.join(tmp, '見本'));
fs.copyFileSync(path.join(tmp, '一覧.html'), path.join(tmp, '見本', '一覧.html'));
const textsOf = r => ({ fixes: r.fixes.map(f => Object.fromEntries(['no', ...TEXTS.fixes].map(k => [k, f[k]]))), decisions: r.decisions.map(f => Object.fromEntries(['no', ...TEXTS.decisions].map(k => [k, f[k]]))) });
// 下書き d と文の欄 x(と写真の一覧 p)を新しい一時フォルダに置いて、決まりを流す。
const go = (d, x, p) => {
  const dir = fs.mkdtempSync(path.join(tmp, 'w-'));
  const put = (n, v) => v === undefined || fs.writeFileSync(path.join(dir, n), JSON.stringify(v));
  put('draft.json', d); put('texts.json', x); put('photos.json', p);
  return Object.assign(again(dir), { dir });
};
const again = dir => {
  const r = spawnSync(process.execPath, [...RUN, 'tmp:=' + dir], { cwd: tmp, encoding: 'utf8' });
  const f = path.join(dir, 'report.json');
  return { code: r.status, out: r.stdout, err: r.stderr, lines: r.stdout.split('\n').filter(Boolean), report: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null };
};
const review = (d, r, p) => { const x = go(d, textsOf(r), p); if (x.code === 2) throw new Error(x.err); return x.code === 0 ? [] : x.lines.map(l => l.replace(/^外れ: /, '')); };
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const blankFix = no => ({ no, weight: '使う人が困る', kind: '切れる', conditions: ['ふだんの幅'], values: [], photo: { frames: [[0]] }, title: '', expected: '', actual: '', frameLabel: '', fix: '', where: '' });
const draft = () => ({ counts: { fixes: 2 }, fixes: [blankFix(1), blankFix(2)], decisions: [{ no: 1, kind: '値がないときの文字', title: '', expected: '', actual: '', candidates: '', recommend: '' }] });
const filled = () => {
  const d = draft();
  d.fixes.forEach(f => Object.assign(f, { title: '長い会社名が列の幅で切れ、どの会社か見分けられない', expected: '会社名が全文出る。', actual: '会社名の後ろが切れる。', frameLabel: '会社名', fix: '.name の要素に overflow-wrap: anywhere を付ける。', where: [{ file: '一覧.html', line: 12, text: '.name の要素' }] }));
  Object.assign(d.decisions[0], { title: '役職のない行に「null」と出て迷う', expected: '役職の部分を出さない。', actual: '「null」と出る。', candidates: '省く、「役職なし」と出す', recommend: '省く。直すところ 2 と同じ列のため。' });
  return d;
};

try {
  t('下書きと数で決まる欄が同じで、文の欄が決まりに合うときは、指摘がない', () => assert.deepStrictEqual(review(draft(), filled()), []));
  t('数で決まる欄は、下書きの値のまま report.json に入る(崩れの件数と並びも下書きのまま)', () => {
    const d = draft(); d.fixes[0].weight = '気になる'; d.fixes[1].conditions = ['暗い配色']; d.fixes[0].photo.frames = [[0, 1.5]];
    const x = textsOf(filled()); x.fixes.reverse();
    const want = filled(); want.fixes[0].weight = '気になる'; want.fixes[1].conditions = ['暗い配色']; want.fixes[0].photo.frames = [[0, 1.5]];
    const r = go(d, x); assert.strictEqual(r.code, 0, r.out + r.err);
    assert.strictEqual(JSON.stringify(r.report), JSON.stringify(want));
  });
  t('文の欄が空のときは、その欄を挙げる', () => { const a = filled(); a.fixes[1].frameLabel = ''; assert.deepStrictEqual(review(draft(), a), ['fixes[1].frameLabel: 赤い枠が囲んでいるところが空']); });
  t('「確かめていない」「未確認」を持つ文は、どの欄でも挙げる', () => {
    const a = filled(); a.fixes[0].where[0].text = '一覧.html の行は未確認'; a.decisions[0].recommend = 'まだ確かめていない。';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].where[0].text: text が「未確認」を持つ', 'decisions[0].recommend: 勧めと理由が「確かめていない」を持つ']);
  });
  t('実行者の文は、語「最悪」「見本」を持たない', () => {
    const a = filled(); a.fixes[0].actual = '最悪のデータで切れる。'; a.fixes[1].fix = '見本と同じにする。';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].actual: 実際の表示が「最悪」を持つ(「点検用のデータ」「ふだんのデータ」と書く)', 'fixes[1].fix: 直し方が「見本」を持つ(「点検用のデータ」「ふだんのデータ」と書く)']);
  });
  t('題は 40 字までで、条件の語を持たない', () => {
    // 見出しの字数の上限 40 字を 1 字超える場合と、条件の語を試すため。
    const a = filled(); a.fixes[0].title = 'あ'.repeat(41); a.fixes[1].title = '狭い画面で会社名が切れ、見分けられない';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].title: 題が 40 字を超える(41 字)', 'fixes[1].title: 題が条件の語「狭い画面」を持つ']);
  });
  t('作りの言葉と専門の言葉は、直し方と直す場所のほかに書かず、かぎかっこで引いた画面の文字は除く', () => {
    const a = filled(); a.fixes[0].actual = '会社名の要素が切れる。'; a.fixes[1].frameLabel = '会社名の箱';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].actual: 実際の表示が、直し方と直す場所のほかに書かない語「要素」を持つ', 'fixes[1].frameLabel: 赤い枠が囲んでいるところが、直し方と直す場所のほかに書かない語「箱」を持つ']);
    const b = filled(); b.decisions[0].expected = 'サロゲートペアを分けない。';
    assert.deepStrictEqual(review(draft(), b), ['decisions[0].expected: 本来の表示が、直し方と直す場所のほかに書かない語「サロゲートペア」を持つ']);
  });
  t('ほかの直すところは「直すところ <通し番号>」で指し、ない番号を指す文を挙げる', () => { const a = filled(); a.fixes[0].fix = '直すところ 9 と同じ直し方。'; assert.deepStrictEqual(review(draft(), a), ['fixes[0].fix: 直し方が、ない「直すところ 9」を指す']); });
  t('空白のない「直すところ3」、「。」のない勧め、読点のない候補を挙げ、候補が 1 つで勧めの初めの 1 文と同じときは挙げない', () => {
    const a = filled(); a.fixes[0].fix = '直すところ2 と同じ。'; a.decisions[0].recommend = '省く'; a.decisions[0].candidates = '「役職なし」と出す';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].fix: 直し方が、空白のない「直すところ2」を持つ(「直すところ 2」と書く)', 'decisions[0].recommend: 勧めと理由が「。」を持たない(勧めを 1 文で言い切り、続けて理由を書く)', 'decisions[0].candidates: 候補が読点「、」を持たない(候補を読点で並べる)']);
    const b = filled(); b.decisions[0].candidates = '省く'; b.decisions[0].recommend = '省く。目立たせないため。';
    assert.deepStrictEqual(review(draft(), b), []);
    const c = filled(); c.decisions[0].candidates = '「役職なし」と出す'; assert.strictEqual(review(draft(), c).length, 1);
  });
  t('直す場所の text には「最悪」「見本」の確かめをかけ、file のパスの中の「見本」にはかけない', () => {
    const a = filled(); a.fixes[0].where = [{ file: '見本/一覧.html', line: 12, text: '.name の指定' }]; assert.deepStrictEqual(review(draft(), a), []);
    a.fixes[0].where[0].text = '見本の指定'; a.fixes[1].where[0].text = '最悪の値の指定';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].where[0].text: text が「見本」を持つ(「点検用のデータ」「ふだんのデータ」と書く)', 'fixes[1].where[0].text: text が「最悪」を持つ(「点検用のデータ」「ふだんのデータ」と書く)']);
  });
  t('下書きの photo.frames が空の直すところは、赤い枠が囲んでいるところが空でもよい', () => {
    const d = draft(); d.fixes[0].photo.frames = []; const a = filled(); a.fixes[0].frameLabel = ''; a.fixes[0].photo.frames = [];
    assert.deepStrictEqual(review(d, a), []);
    a.fixes[1].frameLabel = ''; assert.deepStrictEqual(review(d, a), ['fixes[1].frameLabel: 赤い枠が囲んでいるところが空']);
  });
  t('写真の一覧で枠が 0 の直すところは、photo.frames が空でなくても、赤い枠が囲んでいるところが空でもよい。写真の一覧がないか、枠が 1 以上のときは空を挙げる', () => {
    const a = filled(); a.fixes[1].frameLabel = '';
    const empty = ['fixes[1].frameLabel: 赤い枠が囲んでいるところが空'];
    // 枠が 0 の直すところ 2 では、赤い枠が囲んでいるところが空でもよいことを見るため。
    assert.deepStrictEqual(review(draft(), a, { fixes: { 2: { frames: 0 } } }), []);
    // 枠が 1 以上の直すところ 2 では、赤い枠が囲んでいるところの空を挙げることを見るため。
    assert.deepStrictEqual(review(draft(), a, { fixes: { 2: { frames: 2 } } }), empty);
    assert.deepStrictEqual(review(draft(), a, { fixes: { 1: { frames: 0 } } }), empty);
    assert.deepStrictEqual(review(draft(), a), empty);
  });
  const bad = textsOf(filled()); bad.fixes[0].title = '';
  t('合うときは終了コード 0 と「合っている:」で report.json を書き、外れがあるときは終了コード 1 と「外れ:」の行で report.json を書かない', () => {
    const ng = go(draft(), bad); assert.deepStrictEqual([ng.code, ng.out, ng.report], [1, '外れ: fixes[0].title: 文字列が 1 文字未満。直し方: 値を直す(空にしない)\n', null]);
    // 出力の 1 行が、件数と書いた先のパスを持つ形かを、パスの前の部分によらずに確かめるため。
    const ok = go(draft(), textsOf(filled())); assert.strictEqual(ok.code, 0); assert.match(ok.out, /^合っている: 直すところ 2 件、決めてほしいこと 1 件\(書いた: .*report\.json\)\n$/);
    assert.deepStrictEqual(ok.report, filled());
  });
  t('直す場所は、ファイルがあり、その行があるかを確かめ、形の違い(文字列、空の配列、相対パスでない、キーの違い、空の text)を外れとして挙げる', () => {
    const w = v => { const a = textsOf(filled()); a.fixes[0].where = v; const r = go(draft(), a); return { code: r.code, lines: r.lines }; };
    assert.deepStrictEqual(w([{ file: 'ない.html', line: 1, text: 'a' }]), { code: 1, lines: ['外れ: fixes[0].where[0]: ファイル ない.html を読めない'] });
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 99, text: 'a' }]), { code: 1, lines: ['外れ: fixes[0].where[0]: 一覧.html は 21 行までで、99 行目がない'] });
    const one = (v, re) => { const r = w(v); assert.deepStrictEqual([r.code, r.lines.length], [1, 1]); assert.match(r.lines[0], re); };
    one([{ file: '一覧.html', line: 0, text: 'a' }], /^外れ: fixes\[0\]\.where\[0\]\.line: .*1/);
    for (const f of [path.join(tmp, '一覧.html'), '../x.html', 'C:\\x.html']) one([{ file: f, line: 1, text: 'a' }], /^外れ: fixes\[0\]\.where\[0\]: file「.*」が、作業フォルダからの相対パスでない/);
    one('一覧.html:12', /^外れ: fixes\[0\]\.where: 値の型が array でない/);
    one([], /^外れ: fixes\[0\]\.where: 配列の要素が 1 件未満/);
    one([{ file: '一覧.html', line: 1, text: '' }], /^外れ: fixes\[0\]\.where\[0\]\.text: 文字列が 1 文字未満/);
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 1, text: '  ' }]), { code: 1, lines: ['外れ: fixes[0].where[0].text: text が空'] });
    one([{ file: '一覧.html', line: 1, text: 'a', note: 'b' }], /^外れ: fixes\[0\]\.where\[0\]\.note: 形にない欄がある/);
    // 20 行のファイルの 12 行目と最後の 20 行目を指しても合っていることを見るため。
    const okw = w([{ file: '一覧.html', line: 12, text: 'a' }, { file: '一覧.html', line: 20, text: 'b' }]); assert.strictEqual(okw.code, 0); assert.match(okw.lines[0], /^合っている: 直すところ 2 件、決めてほしいこと 1 件/);
  });
  t('形の違い(決まっていない欄、型、欄がない)は、texts.json の道で外れとして挙げ、report.json を書かない', () => {
    const a = textsOf(filled()); a.fixes[0].weight = '気になる'; a.fixes[1].no = '2'; delete a.decisions[0].recommend;
    const r = go(draft(), a); assert.deepStrictEqual([r.code, r.report], [1, null]);
    // 外れの行の出る順によらずに、行の集まりを比べるため。
    assert.deepStrictEqual(r.lines.map(l => l.split('。')[0]).sort(), ['外れ: decisions[0].recommend: 必須の欄がない', '外れ: fixes[0].weight: 形にない欄がある', '外れ: fixes[1].no: 値の型が integer でない'].sort());
  });
  t('下書きにない番号、2 回ある番号、texts.json にない番号を挙げる', () => {
    const a = textsOf(filled()); const f = o => Object.assign({ title: 'あ', expected: 'い', actual: 'う', frameLabel: '会社名', fix: 'え', where: [{ file: '一覧.html', line: 1, text: 'x' }] }, o);
    // 3 種類の番号の問題を作るため。
    a.fixes.push(f({ no: 1 }), f({ no: 9 })); a.decisions.pop();
    const r = go(draft(), a); assert.deepStrictEqual([r.code, r.report], [1, null]);
    assert.deepStrictEqual(r.lines, ['外れ: fixes[2].no: 直すところ 1 が 2 回ある', '外れ: fixes[3].no: 直すところ 9 は、下書きにない番号', '外れ: decisions: 決めてほしいこと 1 の文の欄が、texts.json にない', '外れ: decisions[0].title: 題が空', '外れ: decisions[0].expected: 本来の表示が空', '外れ: decisions[0].actual: 実際の表示が空', '外れ: decisions[0].candidates: 候補が空', '外れ: decisions[0].recommend: 勧めと理由が空']);
  });
  t('空白だけの文の欄は、形の確かめを通っても、空として挙げる(位置は texts.json の道)', () => {
    const a = textsOf(filled()); a.fixes[1].fix = '   '; a.fixes.reverse();
    const r = go(draft(), a); assert.deepStrictEqual([r.code, r.out], [1, '外れ: fixes[0].fix: 直し方が空\n']);
  });
  t('文字列「決まらない」が texts.json にあるときは、終了コード 6 で「決まらない: <道>」を出し、外れの回数に数えない', () => {
    const a = textsOf(filled()); a.fixes[0].title = '決まらない';
    const r = go(draft(), a); assert.deepStrictEqual([r.code, r.out, r.report], [6, '決まらない: fixes[0].title\n', null]); assert.match(r.err, /^理由: 決まらない: fixes\[0\]\.title\nユーザーが次にすること: /);
    assert.ok(!fs.existsSync(path.join(r.dir, 'attempts')));
  });
  t('決めてほしいことの実際の表示は、下書きに文があれば下書きのものを使い、texts.json のものは読まない', () => {
    const d = draft(); d.decisions[0].actual = '下書きの文。';
    const a = textsOf(filled()); a.decisions[0].actual = '実行者の文。';
    const r = go(d, a); assert.strictEqual(r.code, 0, r.out); assert.strictEqual(r.report.decisions[0].actual, '下書きの文。');
  });
  t('外れた回数を <一時フォルダ>/attempts/texts に数え、3 回目は「外れ:」の行のあとに「進展なし:」の行を出して終了コード 1 で終え、合うと数を消す', () => {
    const { dir } = go(draft(), bad), n = path.join(dir, 'attempts', 'texts');
    assert.strictEqual(again(dir).code, 1); assert.strictEqual(fs.readFileSync(n, 'utf8').trim(), '2');
    // 進展なしの行が出力の最後の行であることを確かめるため。
    const third = again(dir); assert.strictEqual(third.code, 1); assert.match(third.out, /^外れ: [^\n]*\n進展なし: texts を 2 回直しても外れた\n$/);
    fs.writeFileSync(path.join(dir, 'texts.json'), JSON.stringify(textsOf(filled()))); assert.strictEqual(again(dir).code, 0); assert.ok(!fs.existsSync(n));
    fs.writeFileSync(path.join(dir, 'texts.json'), JSON.stringify(bad)); assert.strictEqual(again(dir).code, 1); assert.strictEqual(fs.readFileSync(n, 'utf8').trim(), '1');
  });
  t('base の作業フォルダの file を読み、base がないときは今のフォルダの file を読む', () => {
    const { dir } = go(draft(), textsOf(filled()));
    const at = extra => spawnSync(process.execPath, [...RUN, 'tmp:=' + dir, ...extra], { cwd: dir, encoding: 'utf8' });
    const nobase = at([]); assert.strictEqual(nobase.status, 1); assert.match(nobase.stdout, /^外れ: /); assert.strictEqual(at(['base:=' + tmp]).status, 0);
  });
  // 中止の理由を、標準エラーの頭の決まった語の 2 行で知らせることを見るため。
  t('引数の誤りと読めない JSON は、標準エラーの「理由: 文の欄を確かめられない」と「ユーザーが次にすること:」の 2 行で、終了コード 2 で止まる', () => {
    const a = spawnSync(process.execPath, RUN, { encoding: 'utf8' }); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^理由: 文の欄を確かめられない\(使い方:.*\nユーザーが次にすること: /);
    for (const x of [go(draft(), undefined), go(undefined, bad), go({ fixes: [] }, bad)]) { assert.strictEqual(x.code, 2); assert.match(x.err, /^理由: 文の欄を確かめられない.*\nユーザーが次にすること: .+\n$/); }
  });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
