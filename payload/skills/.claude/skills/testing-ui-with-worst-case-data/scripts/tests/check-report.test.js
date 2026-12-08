#!/usr/bin/env node
// check-report.js のテスト。数で決まる欄の違い、空の文の欄、「確かめていない」「未確認」、40 字を超える題、条件を書いた題、作りの言葉と専門の言葉(かぎかっこで引いた画面の文字と、直し方と直す場所は除く)、ない番号を指す「直すところ N」と、終了コードを確かめる。
// 使い方: node check-report.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { review } = require('../check-report.js');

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
  fs.writeFileSync(path.join(tmp, 'd.json'), JSON.stringify(draft()));
  fs.writeFileSync(path.join(tmp, 'ok.json'), JSON.stringify(filled()));
  const bad = filled(); bad.fixes[0].title = '';
  fs.writeFileSync(path.join(tmp, 'ng.json'), JSON.stringify(bad));
  const run = a => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: tmp, encoding: 'utf8' });
  t('合うときは終了コード 0 と「合っている:」、指摘があるときは終了コード 1 と「指摘:」の行', () => {
    const ok = run(['d.json', 'ok.json']); assert.strictEqual(ok.status, 0); assert.strictEqual(ok.stdout, '合っている: 直すところ 2 件、決めてほしいこと 1 件\n');
    const ng = run(['d.json', 'ng.json']); assert.strictEqual(ng.status, 1); assert.strictEqual(ng.stdout, '指摘: 直すところ 1 の題が空\n');
  });
  t('引数の数の誤りは「使い方:」、読めない JSON は「失敗:」で、終了コード 2 で止まる', () => { const a = run(['d.json']); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/); const b = run(['d.json', 'ない.json']); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗:/); });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
