#!/usr/bin/env node
// check-report.js のテスト。数で決まる欄の違い、空の文の欄、「確かめていない」「未確認」、40 字を超える題、条件を書いた題、作りの言葉と専門の言葉(かぎかっこで引いた画面の文字と、直し方と直す場所は除く)、ない番号を指す「直すところ N」と、終了コードを確かめる。
// 使い方: node check-report.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { review, TEXTS } = require('../check-report.js');

const SCRIPT = path.join(__dirname, '..', 'check-report.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'check-report-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const blankFix = no => ({ no, weight: '使う人が困る', kind: '切れる', conditions: ['ふだんの幅'], values: [], photo: { frames: [[0]] }, title: '', expected: '', actual: '', frameLabel: '', fix: '', where: '' });
const draft = () => ({ counts: { fixes: 2 }, fixes: [blankFix(1), blankFix(2)], decisions: [{ no: 1, kind: '値がないときの文字', title: '', expected: '', actual: '', candidates: '', recommend: '' }] });
const filled = () => {
  const d = draft();
  d.fixes.forEach(f => Object.assign(f, { title: '長い会社名が列の幅で切れ、どの会社か見分けられない', expected: '会社名が全文出る。', actual: '会社名の後ろが切れる。', frameLabel: '会社名', fix: '.name の要素に overflow-wrap: anywhere を付ける。', where: '一覧.html:12' }));
  Object.assign(d.decisions[0], { title: '役職のない行に「null」と出て迷う', expected: '役職の部分を出さない。', actual: '「null」と出る。', candidates: '省く、「役職なし」と出す', recommend: '省く。直すところ 2 と同じ列のため。' });
  return d;
};

try {
  t('下書きと数で決まる欄が同じで、文の欄が決まりに合うときは、指摘がない', () => assert.deepStrictEqual(review(draft(), filled()), []));
  t('数で決まる欄を変えると、その欄を挙げる(崩れを足す、消す、移すことを含む)', () => {
    const a = filled(); a.fixes[0].weight = '気になる'; a.fixes.push(blankFix(3));
    const p = review(draft(), a);
    assert.ok(p.includes('数で決まる欄が下書きと違う(fixes.0.weight)'));
    assert.ok(p.some(x => x.startsWith('数で決まる欄が下書きと違う(fixes.2')));
    const b = filled(); b.fixes[1].conditions = ['暗い配色'];
    assert.ok(review(draft(), b).includes('数で決まる欄が下書きと違う(fixes.1.conditions.0)'));
  });
  t('文の欄が空のときは、その欄を挙げる', () => { const a = filled(); a.fixes[1].frameLabel = ''; assert.deepStrictEqual(review(draft(), a), ['直すところ 2 の赤い枠が囲んでいる所が空']); });
  t('「確かめていない」「未確認」を持つ文は、どの欄でも挙げる', () => {
    const a = filled(); a.fixes[0].where = '一覧.html の行は未確認'; a.decisions[0].recommend = 'まだ確かめていない。';
    assert.deepStrictEqual(review(draft(), a), ['直すところ 1 の直す場所が「未確認」を持つ', '決めてほしいこと 1 の勧めと理由が「確かめていない」を持つ']);
  });
  t('実行者の文は、語「最悪」「見本」を持たない', () => { const a = filled(); a.fixes[0].actual = '最悪のデータで切れる。'; a.fixes[1].fix = '見本と同じにする。'; assert.deepStrictEqual(review(draft(), a), ['直すところ 1 の実際の表示が「最悪」を持つ(「点検用のデータ」「ふだんのデータ」と書く)', '直すところ 2 の直し方が「見本」を持つ(「点検用のデータ」「ふだんのデータ」と書く)']); });
  t('題は 40 字までで、条件の語を持たない', () => {
    const a = filled(); a.fixes[0].title = 'あ'.repeat(41); a.fixes[1].title = '狭い画面で会社名が切れ、見分けられない';
    assert.deepStrictEqual(review(draft(), a), ['直すところ 1 の題が 40 字を超える(41 字)', '直すところ 2 の題が条件の語「狭い画面」を持つ']);
  });
  t('作りの言葉と専門の言葉は、直し方と直す場所のほかに書かず、かぎかっこで引いた画面の文字は除く', () => {
    const a = filled(); a.fixes[0].actual = '会社名の要素が切れる。'; a.fixes[1].frameLabel = '会社名の箱';
    assert.deepStrictEqual(review(draft(), a), ['直すところ 1 の実際の表示が、直し方と直す場所のほかに書かない語「要素」を持つ', '直すところ 2 の赤い枠が囲んでいる所が、直し方と直す場所のほかに書かない語「箱」を持つ']);
    const b = filled(); b.decisions[0].expected = 'サロゲートペアを分けない。';
    assert.deepStrictEqual(review(draft(), b), ['決めてほしいこと 1 の本来の表示が、直し方と直す場所のほかに書かない語「サロゲートペア」を持つ']);
  });
  t('ほかの直すところは「直すところ <通し番号>」で指し、ない番号を指す文を挙げる', () => { const a = filled(); a.fixes[0].fix = '直すところ 9 と同じ直し方。'; assert.deepStrictEqual(review(draft(), a), ['直すところ 1 の直し方が、ない「直すところ 9」を指す']); });
  t('空白のない「直すところ3」、「。」のない勧め、読点のない候補を挙げ、候補が 1 つで勧めの初めの 1 文と同じときは挙げない', () => {
    const a = filled(); a.fixes[0].fix = '直すところ2 と同じ。'; a.decisions[0].recommend = '省く'; a.decisions[0].candidates = '「役職なし」と出す';
    assert.deepStrictEqual(review(draft(), a), ['直すところ 1 の直し方が、空白のない「直すところ2」を持つ(「直すところ 2」と書く)', '決めてほしいこと 1 の勧めと理由が「。」を持たない(勧めを 1 文で言い切り、続けて理由を書く)', '決めてほしいこと 1 の候補が読点「、」を持たない(候補を読点で並べる)']);
    const b = filled(); b.decisions[0].candidates = '省く'; b.decisions[0].recommend = '省く。目立たせないため。';
    assert.deepStrictEqual(review(draft(), b), []);
    const c = filled(); c.decisions[0].candidates = '「役職なし」と出す'; assert.strictEqual(review(draft(), c).length, 1);
  });
  t('直す場所には「最悪」「見本」の確かめをかけず、「未確認」は挙げる', () => {
    const a = filled(); a.fixes[0].where = '見本/一覧.html:12'; assert.deepStrictEqual(review(draft(), a), []);
    a.fixes[0].where = '見本/一覧.html は未確認'; assert.strictEqual(review(draft(), a).length, 1);
  });
  t('下書きの photo.frames が空の直すところは、赤い枠が囲んでいる所が空でもよい', () => {
    const d = draft(); d.fixes[0].photo.frames = []; const a = filled(); a.fixes[0].frameLabel = ''; a.fixes[0].photo.frames = [];
    assert.deepStrictEqual(review(d, a), []);
    a.fixes[1].frameLabel = ''; assert.deepStrictEqual(review(d, a), ['直すところ 2 の赤い枠が囲んでいる所が空']);
  });
  t('写真の一覧で枠が 0 の直すところは、photo.frames が空でなくても、赤い枠が囲んでいる所が空でもよい。写真の一覧がないか、枠が 1 以上のときは空を挙げる', () => {
    const a = filled(); a.fixes[1].frameLabel = '';
    assert.deepStrictEqual(review(draft(), a, { fixes: { 2: { frames: 0 } } }), []);
    assert.deepStrictEqual(review(draft(), a, { fixes: { 2: { frames: 2 } } }), ['直すところ 2 の赤い枠が囲んでいる所が空']);
    assert.deepStrictEqual(review(draft(), a, { fixes: { 1: { frames: 0 } } }), ['直すところ 2 の赤い枠が囲んでいる所が空']);
    assert.deepStrictEqual(review(draft(), a), ['直すところ 2 の赤い枠が囲んでいる所が空']);
  });
  const textsOf = r => ({ fixes: r.fixes.map(f => Object.fromEntries(['no', ...TEXTS.fixes].map(k => [k, f[k]]))), decisions: r.decisions.map(f => Object.fromEntries(['no', ...TEXTS.decisions].map(k => [k, f[k]]))) });
  const write = (n, v) => fs.writeFileSync(path.join(tmp, n), JSON.stringify(v));
  write('d.json', draft());
  write('ok.json', textsOf(filled()));
  const bad = textsOf(filled()); bad.fixes[0].title = '';
  write('ng.json', bad);
  const run = a => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: tmp, encoding: 'utf8' });
  t('合うときは終了コード 0 と「合っている:」で report.json を書き、指摘があるときは終了コード 1 と「指摘:」の行で report.json を書かない', () => {
    const ng = run(['d.json', 'ng.json']); assert.strictEqual(ng.status, 1); assert.strictEqual(ng.stdout, '指摘: 直すところ 1 の題が空\n');
    assert.ok(!fs.existsSync(path.join(tmp, 'report.json')));
    const ok = run(['d.json', 'ok.json']); assert.strictEqual(ok.status, 0); assert.match(ok.stdout, /^合っている: 直すところ 2 件、決めてほしいこと 1 件\(書いた: .*report\.json\)\n$/);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'report.json'), 'utf8')), filled());
    fs.rmSync(path.join(tmp, 'report.json'));
  });
  t('下書きにない番号、文の欄でない名前、texts.json にない番号を挙げる', () => {
    const a = textsOf(filled()); a.fixes.push({ no: 9, title: 'あ' }); a.fixes[0].weight = '気になる'; a.decisions.pop();
    write('x.json', a); const r = run(['d.json', 'x.json']); assert.strictEqual(r.status, 1);
    assert.deepStrictEqual(r.stdout.trim().split('\n'), ['指摘: 直すところ 1 の「weight」は、文の欄の名前でない', '指摘: 直すところ 9 は、下書きにない番号', '指摘: 決めてほしいこと 1 の文の欄が、texts.json にない', '指摘: 決めてほしいこと 1 の題が空', '指摘: 決めてほしいこと 1 の本来の表示が空', '指摘: 決めてほしいこと 1 の実際の表示が空', '指摘: 決めてほしいこと 1 の候補が空', '指摘: 決めてほしいこと 1 の勧めと理由が空']);
    assert.ok(!fs.existsSync(path.join(tmp, 'report.json')));
  });
  t('決めてほしいことの実際の表示は、下書きに文があれば下書きのものを使い、texts.json のものは読まない', () => {
    const d = draft(); d.decisions[0].actual = '下書きの文。'; write('d2.json', d);
    const a = textsOf(filled()); a.decisions[0].actual = '実行者の文。'; write('t2.json', a);
    const r = run(['d2.json', 't2.json']); assert.strictEqual(r.status, 0, r.stdout);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'report.json'), 'utf8')).decisions[0].actual, '下書きの文。');
  });
  t('draft.json と同じフォルダの photos.json で枠が 0 の直すところは、frameLabel が空でも合い、photos.json がないフォルダでは指摘する', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'ph-')), a = filled(); a.fixes[1].frameLabel = '';
    fs.writeFileSync(path.join(dir, 'd.json'), JSON.stringify(draft())); fs.writeFileSync(path.join(dir, 't.json'), JSON.stringify(textsOf(a)));
    const x = spawnSync(process.execPath, [SCRIPT, 'd.json', 't.json'], { cwd: dir, encoding: 'utf8' });
    assert.deepStrictEqual([x.status, x.stdout.trim()], [1, '指摘: 直すところ 2 の赤い枠が囲んでいる所が空']);
    fs.writeFileSync(path.join(dir, 'photos.json'), JSON.stringify({ fixes: { 2: { frames: 0 } } }));
    const y = spawnSync(process.execPath, [SCRIPT, 'd.json', 't.json'], { cwd: dir, encoding: 'utf8' });
    assert.strictEqual(y.status, 0, y.stdout);
  });
  t('引数の数の誤りは「使い方:」、読めない JSON は「失敗:」で、終了コード 2 で止まる', () => { const a = run(['d.json']); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/); const b = run(['d.json', 'ない.json']); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗:/); });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
