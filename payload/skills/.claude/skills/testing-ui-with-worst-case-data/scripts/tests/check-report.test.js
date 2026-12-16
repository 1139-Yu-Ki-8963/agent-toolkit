#!/usr/bin/env node
// 目的: check-report.js のテスト。texts.json の形(空の欄、決まっていない欄、型)と where のファイルと行が facts.js の確かめで外れとして出ること、数で決まる欄の違い、空の文の欄、「確かめていない」「未確認」、40 字を超える題、条件を書いた題、作りの言葉と専門の言葉(かぎかっこで引いた画面の文字と、直し方と直す場所は除く)、ない番号を指す「直すところ N」、外れた回数と終了コードを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node check-report.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('../check-report.js');
const { TEXTS } = C;
const { frameLabelOf, FIX_WORDS, assembleTitle, assembleExpected } = C;
const { measuredActualOf: actualOf } = require('../measure-breaks.js');
// 写真の赤い枠の要素の記録から measure-breaks.js が決めた、測った事実。
const MEASURED = { label: '会社名', direction: '右', x: 40, y: 0, box: { w: 120, h: 24 }, hidden: [{ full: '株式会社ABC', visible: '株式会' }] };
const ACTUAL = actualOf({ kind: '切れる', stateLabel: '点検用のデータ', conditionLabel: 'ふだんの幅', measured: MEASURED });
const FORMS = ['全文が出る', '行数を決めて、収まらない分は「…」で省く'];

const SCRIPT = path.join(__dirname, '..', 'check-report.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'check-report-test-'));
// 直す場所の行の確かめに使う、20 行を持つファイルを用意するため。
fs.writeFileSync(path.join(tmp, '一覧.html'), Array.from({ length: 20 }, (_, i) => '<p>' + (i + 1) + '</p>').join('\n') + '\n');
const review = (d, r, p) => C.review(d, r, p).map(x => x.path + ': ' + x.reason);
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const blankFix = no => ({ no, weight: '使う人が困る', kind: '切れる', measured: Object.assign({}, MEASURED), conditions: ['ふだんの幅'], values: [], photo: { frames: [[0]] }, titleHead: '「会社名」', expectedHead: '「会社名」は、', forms: FORMS.slice(), actual: ACTUAL, trouble: '', form: '', title: '', expected: '', frameLabel: '', fix: '', where: '' });
const draft = () => ({ counts: { fixes: 2 }, fixes: [blankFix(1), blankFix(2)], decisions: [{ no: 1, kind: '値がないときの文字', title: '', expected: '', actual: '', candidates: '', recommend: '' }] });
const filled = () => {
  const d = draft();
  d.fixes.forEach(f => Object.assign(f, { trouble: '長い会社名が切れて見分けられない', form: '全文が出る', title: '「会社名」、長い会社名が切れて見分けられない', expected: '「会社名」は、全文が出る。', frameLabel: frameLabelOf(f), fix: '.name の要素に overflow-wrap: anywhere を付ける。', where: [{ file: '一覧.html', line: 12, text: '.name の要素' }] }));
  Object.assign(d.decisions[0], { title: '役職のない行に「null」と出て迷う', expected: '役職の部分を出さない。', actual: '「null」と出る。', candidates: '省く、「役職なし」と出す', recommend: '省く。直すところ 2 と同じ列のため。' });
  return d;
};

try {
  t('下書きと数で決まる欄が同じで、文の欄が決まりに合うときは、指摘がない', () => assert.deepStrictEqual(review(draft(), filled()), []));
  t('数で決まる欄を変えると、その欄を挙げる(崩れを足す、消す、移すことを含む)', () => {
    // 欄の値を変えることと、項目を足すことを試すため。
    const a = filled(); a.fixes[0].weight = '気になる'; a.fixes.push(blankFix(3));
    const p = review(draft(), a);
    assert.ok(p.includes('fixes.0.weight: 数で決まる欄が下書きと違う'));
    assert.ok(p.some(x => x.startsWith('fixes.2')));
    const b = filled(); b.fixes[1].conditions = ['暗い配色'];
    assert.ok(review(draft(), b).includes('fixes.1.conditions.0: 数で決まる欄が下書きと違う'));
  });
  t('文の欄が空のときは、その欄を挙げる', () => { const a = filled(); a.fixes[1].fix = ''; assert.deepStrictEqual(review(draft(), a), ['fixes[1].fix: 直し方が空']); });
  t('本来の表示の言い回しは、下書きの forms の候補のどれかと同じ字で書く', () => {
    const a = filled(); a.fixes[0].form = '会社名が全文出る';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].form: 本来の表示の言い回しが、候補(「全文が出る」、「行数を決めて、収まらない分は「…」で省く」)のどれとも同じ字でない(候補から選び、そのままの字で書く)']);
    const b = filled(); b.fixes[1].form = '行数を決めて、収まらない分は「…」で省く'; assert.deepStrictEqual(review(draft(), b), []);
  });
  t('「確かめていない」「未確認」を持つ文は、どの欄でも挙げる', () => {
    const a = filled(); a.fixes[0].where[0].text = '一覧.html の行は未確認'; a.decisions[0].recommend = 'まだ確かめていない。';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].where[0].text: text が「未確認」を持つ', 'decisions[0].recommend: 勧めと理由が「確かめていない」を持つ']);
  });
  t('実行者の文は、語「最悪」「見本」を持たない', () => {
    const a = filled(); a.fixes[0].trouble = '最悪のデータで切れる。'; a.fixes[1].fix = '見本と同じ width にする。';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].trouble: 困りごとが「最悪」を持つ(「点検用のデータ」「ふだんのデータ」と書く)', 'fixes[1].fix: 直し方が「見本」を持つ(「点検用のデータ」「ふだんのデータ」と書く)']);
  });
  t('困りごとは 20 字までで、条件の語と px を持たない。決めてほしいことの題は 40 字までで、条件の語を持たない', () => {
    // 字数の上限 20 字を 1 字超える場合と、条件の語と px の数を試すため。
    const a = filled(); a.fixes[0].trouble = 'あ'.repeat(21); a.fixes[1].trouble = '狭い画面で会社名が切れる';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].trouble: 困りごとが 20 字を超える(21 字)', 'fixes[1].trouble: 困りごとが条件の語「狭い画面」を持つ']);
    const b = filled(); b.fixes[0].trouble = '40px 切れて読めない';
    assert.deepStrictEqual(review(draft(), b), ['fixes[0].trouble: 困りごとが「px」を持つ(量は、実際の表示にスクリプトが書く)']);
    const c = filled(); c.decisions[0].title = 'あ'.repeat(41);
    assert.deepStrictEqual(review(draft(), c), ['decisions[0].title: 題が 40 字を超える(41 字)']);
  });
  t('直し方は、測った向きを直す語を 1 つ以上持つ(右と横は幅や折り返しの語、下と縦は高さや行数の語、右と下と横と縦は両方の語のどれか)。向きが決まらないときは見ない', () => {
    const a = filled(); a.fixes[0].fix = '色を変える。';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].fix: 直し方が、測った向き(右)を直す語を持たない(' + FIX_WORDS['右'].map(w => '「' + w + '」').join('、') + 'のどれか 1 つ以上を書く)']);
    const d = draft(); d.fixes[0].measured.direction = '下'; const b = filled(); b.fixes[0].measured.direction = '下'; b.fixes[0].fix = '.name に max-height: none を付ける。'; b.fixes[1].fix = '.name に overflow-wrap: anywhere を付ける。';
    assert.deepStrictEqual(review(d, b), []);
    b.fixes[0].fix = '色を変える。';
    assert.strictEqual(review(d, b).length, 1);
    const n = draft(); n.fixes[0].measured.direction = null; a.fixes[0].measured.direction = null; assert.deepStrictEqual(review(n, a), []);
  });
  t('作りの言葉と専門の言葉は、直し方と直す場所のほかに書かず、かぎかっこで引いた画面の文字は除く', () => {
    const a = filled(); a.fixes[0].trouble = '会社名の要素が切れる。'; a.fixes[1].trouble = '会社名の箱が切れる。';
    assert.deepStrictEqual(review(draft(), a), ['fixes[0].trouble: 困りごとが、直し方と直す場所のほかに書かない語「要素」を持つ', 'fixes[1].trouble: 困りごとが、直し方と直す場所のほかに書かない語「箱」を持つ']);
    const b = filled(); b.decisions[0].expected = 'サロゲートペアを分けない。';
    assert.deepStrictEqual(review(draft(), b), ['decisions[0].expected: 本来の表示が、直し方と直す場所のほかに書かない語「サロゲートペア」を持つ']);
  });
  t('ほかの直すところは「直すところ <通し番号>」で指し、ない番号を指す文を挙げる', () => { const a = filled(); a.fixes[0].fix = '直すところ 9 と同じ width の直し方。'; assert.deepStrictEqual(review(draft(), a), ['fixes[0].fix: 直し方が、ない「直すところ 9」を指す']); });
  t('空白のない「直すところ3」、「。」のない勧め、読点のない候補を挙げ、候補が 1 つで勧めの初めの 1 文と同じときは挙げない', () => {
    const a = filled(); a.fixes[0].fix = '直すところ2 と同じ width。'; a.decisions[0].recommend = '省く'; a.decisions[0].candidates = '「役職なし」と出す';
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
  const textsOf = r => ({ fixes: r.fixes.map(f => Object.fromEntries(['no', ...TEXTS.fixes].map(k => [k, f[k]]))), decisions: r.decisions.map(f => Object.fromEntries(['no', ...TEXTS.decisions].map(k => [k, f[k]]))) });
  const write = (n, v) => fs.writeFileSync(path.join(tmp, n), JSON.stringify(v));
  write('d.json', draft());
  write('ok.json', textsOf(filled()));
  const bad = textsOf(filled()); bad.fixes[0].trouble = '';
  write('ng.json', bad);
  t('赤い枠が囲んでいる所は、測った事実の画面の文字による呼び名から、スクリプトが書く。呼び名がないときは、枠があれば「<崩れの種類>の所」、枠が 0 なら空', () => {
    assert.strictEqual(frameLabelOf({ measured: { label: '会社名' } }), '会社名');
    const d = draft(); d.fixes[0].measured.label = null; d.fixes[1].measured.label = null; d.fixes[1].photo.frames = [];
    const b = C.build(d, textsOf(filled()));
    assert.deepStrictEqual(b.problems, []);
    assert.deepStrictEqual(b.report.fixes.map(x => x.frameLabel), ['切れるの所', '']);
    assert.strictEqual(b.report.fixes[0].actual, ACTUAL);
    assert.deepStrictEqual(b.report.fixes.map(x => [x.title, x.expected]), [['「会社名」、長い会社名が切れて見分けられない', '「会社名」は、全文が出る。'], ['「会社名」、長い会社名が切れて見分けられない', '「会社名」は、全文が出る。']]);
  });
  t('下書きに測った事実 measured がない直すところは、外れにする', () => {
    const d = draft(); delete d.fixes[0].measured;
    assert.ok(C.build(d, textsOf(filled())).problems.some(p => p.reason.includes('measured か titleHead')));
  });
  const run = a => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: tmp, encoding: 'utf8' });
  let seq = 0;
  const fresh = a => run([...a, '--tmp', path.join(tmp, 'fresh-' + (++seq))]);
  t('合うときは終了コード 0 と「合っている:」で report.json を書き、外れがあるときは終了コード 1 と「外れ:」の行で report.json を書かない', () => {
    const ng = run(['d.json', 'ng.json']); assert.strictEqual(ng.status, 1); assert.strictEqual(ng.stdout, '外れ: fixes[0].trouble: 1 文字以上でない\n');
    assert.ok(!fs.existsSync(path.join(tmp, 'report.json')));
    // 出力の 1 行が、件数と書いた先のパスを持つ形かを、パスの前の部分によらずに確かめるため。
    const ok = run(['d.json', 'ok.json']); assert.strictEqual(ok.status, 0); assert.match(ok.stdout, /^合っている: 直すところ 2 件、決めてほしいこと 1 件\(書いた: .*report\.json\)\n$/);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'report.json'), 'utf8')), filled());
    fs.rmSync(path.join(tmp, 'report.json'));
  });
  t('直す場所は、ファイルがあり、その行があるかを facts.js が確かめ、形の違い(文字列、空の配列、相対パスでない、キーの違い、空の text)を外れとして挙げる', () => {
    const w = v => { const a = textsOf(filled()); a.fixes[0].where = v; write('w.json', a); const r = fresh(['d.json', 'w.json']); return { code: r.status, lines: r.stdout.split('\n').filter(Boolean) }; };
    assert.deepStrictEqual(w([{ file: 'ない.html', line: 1, text: 'a' }]), { code: 1, lines: ['外れ: fixes[0].where[0]: ファイル ない.html を読めない'] });
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 99, text: 'a' }]), { code: 1, lines: ['外れ: fixes[0].where[0]: 一覧.html は 21 行までで、99 行目がない'] });
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 0, text: 'a' }]), { code: 1, lines: ['外れ: fixes[0].where[0].line: 1 以上でない'] });
    // 出力の 1 行目の頭の語で、合っているか外れかを見分けるため。
    const abs = w([{ file: path.join(tmp, '一覧.html'), line: 1, text: 'a' }]); assert.strictEqual(abs.lines.length, 1); assert.match(abs.lines[0], /^外れ: fixes\[0\]\.where\[0\]: file「.*」が、作業フォルダからの相対パスでない/);
    const up = w([{ file: '../x.html', line: 1, text: 'a' }]); assert.strictEqual(up.lines.length, 1); assert.match(up.lines[0], /相対パスでない/);
    assert.deepStrictEqual(w('一覧.html:12'), { code: 1, lines: ['外れ: fixes[0].where: 型が違う(期待: array)'] });
    assert.deepStrictEqual(w([]), { code: 1, lines: ['外れ: fixes[0].where: 1 件以上でない'] });
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 1, text: '' }]), { code: 1, lines: ['外れ: fixes[0].where[0].text: 1 文字以上でない'] });
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 1, text: '  ' }]), { code: 1, lines: ['外れ: fixes[0].where[0].text: text が空'] });
    assert.deepStrictEqual(w([{ file: '一覧.html', line: 1, text: 'a', note: 'b' }]), { code: 1, lines: ['外れ: fixes[0].where[0].note: 決まっていない欄「note」がある'] });
    // 20 行のファイルの 12 行目と最後の 20 行目を指しても合っていることを見るため。
    const okw = w([{ file: '一覧.html', line: 12, text: 'a' }, { file: '一覧.html', line: 20, text: 'b' }]); assert.strictEqual(okw.code, 0); assert.match(okw.lines[0], /^合っている: 直すところ 2 件、決めてほしいこと 1 件/);
    fs.rmSync(path.join(tmp, 'report.json'), { force: true });
  });
  t('形の違い(決まっていない欄、型、欄がない)は、texts.json の道で外れとして挙げ、report.json を書かない', () => {
    const a = textsOf(filled()); a.fixes[0].weight = '気になる'; a.fixes[1].no = '2'; delete a.decisions[0].recommend; write('f.json', a);
    const r = fresh(['d.json', 'f.json']); assert.strictEqual(r.status, 1);
    // 外れの行の出る順によらずに、行の集まりを比べるため。
    assert.deepStrictEqual(r.stdout.split('\n').filter(Boolean).sort(), ['外れ: decisions[0].recommend: 欄「recommend」がない', '外れ: fixes[0].weight: 決まっていない欄「weight」がある', '外れ: fixes[1].no: 型が違う(期待: integer)'].sort());
    assert.ok(!fs.existsSync(path.join(tmp, 'report.json')));
  });
  t('下書きにない番号、2 回ある番号、texts.json にない番号を挙げる', () => {
    const a = textsOf(filled()); const f = o => Object.assign({ trouble: 'あ', form: '全文が出る', fix: '幅を指定する', where: [{ file: '一覧.html', line: 1, text: 'x' }] }, o);
    // 3 種類の番号の問題を作るため。
    a.fixes.push(f({ no: 1 }), f({ no: 9 })); a.decisions.pop(); write('x.json', a);
    const r = fresh(['d.json', 'x.json']); assert.strictEqual(r.status, 1);
    assert.deepStrictEqual(r.stdout.trim().split('\n'), ['外れ: fixes[2].no: 直すところ 1 が 2 回ある', '外れ: fixes[3].no: 直すところ 9 は、下書きにない番号', '外れ: decisions: 決めてほしいこと 1 の文の欄が、texts.json にない', '外れ: decisions[0].title: 題が空', '外れ: decisions[0].expected: 本来の表示が空', '外れ: decisions[0].actual: 実際の表示が空', '外れ: decisions[0].candidates: 候補が空', '外れ: decisions[0].recommend: 勧めと理由が空']);
    assert.ok(!fs.existsSync(path.join(tmp, 'report.json')));
  });
  t('空白だけの文の欄は、facts.js の形の確かめを通っても、空として挙げる(位置は texts.json の道)', () => {
    const a = textsOf(filled()); a.fixes[1].fix = '   '; write('sp.json', a);
    const r = fresh(['d.json', 'sp.json']); assert.deepStrictEqual([r.status, r.stdout], [1, '外れ: fixes[1].fix: 直し方が空\n']);
  });
  t('文字列「決まらない」が texts.json にあるときは、終了コード 3 で「決まらない: <道>」を出す', () => {
    const a = textsOf(filled()); a.fixes[0].trouble = '決まらない'; write('un.json', a);
    const r = fresh(['d.json', 'un.json']); assert.deepStrictEqual([r.status, r.stdout], [3, '決まらない: fixes[0].trouble\n']); assert.match(r.stderr, /^理由: 決まらない: fixes\[0\]\.trouble\nユーザーが次にすること: /);
  });
  t('決めてほしいことの実際の表示は、下書きに文があれば下書きのものを使い、texts.json のものは読まない', () => {
    const d = draft(); d.decisions[0].actual = '下書きの文。'; write('d2.json', d);
    const a = textsOf(filled()); a.decisions[0].actual = '実行者の文。'; write('t2.json', a);
    const r = run(['d2.json', 't2.json']); assert.strictEqual(r.status, 0, r.stdout);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'report.json'), 'utf8')).decisions[0].actual, '下書きの文。');
  });
  t('texts.json に actual と frameLabel を書くと、文の欄の名前でない欄として外れにする(測った事実の文は、スクリプトが書く)', () => {
    const a = textsOf(filled()); a.fixes[0].actual = '切れる。'; a.fixes[0].frameLabel = '会社名'; write('af.json', a);
    const r = fresh(['d.json', 'af.json']); assert.strictEqual(r.status, 1);
    assert.deepStrictEqual(r.stdout.split('\n').filter(Boolean), ['外れ: fixes[0].actual: 決まっていない欄「actual」がある', '外れ: fixes[0].frameLabel: 決まっていない欄「frameLabel」がある']);
  });
  t('外れた回数を <一時フォルダ>/attempts/texts に数え、3 回目は「外れ:」の行のあとに「進展なし:」の行を出して終了コード 1 で終え、合うと数を消す', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'at-')), t2 = path.join(dir, 'tmpdir');
    fs.writeFileSync(path.join(dir, 'd.json'), JSON.stringify(draft())); fs.writeFileSync(path.join(dir, 'ng.json'), JSON.stringify(bad)); fs.writeFileSync(path.join(dir, 'ok.json'), JSON.stringify(textsOf(filled())));
    const go = f => spawnSync(process.execPath, [SCRIPT, 'd.json', f, '--base', tmp, '--tmp', t2], { cwd: dir, encoding: 'utf8' });
    assert.strictEqual(go('ng.json').status, 1); assert.strictEqual(go('ng.json').status, 1);
    assert.strictEqual(fs.readFileSync(path.join(t2, 'attempts', 'texts'), 'utf8').trim(), '2');
    // 進展なしの行が出力の最後の行であることを確かめるため。
    const third = go('ng.json'); assert.strictEqual(third.status, 1); assert.match(third.stdout, /^外れ: [^\n]*\n進展なし: texts を 2 回直しても外れた\n$/);
    assert.strictEqual(go('ok.json').status, 0); assert.ok(!fs.existsSync(path.join(t2, 'attempts', 'texts')));
    assert.strictEqual(go('ng.json').status, 1);
  });
  t('--base の作業フォルダの file を読み、--base がないときは今のフォルダの file を読む', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'bs-'));
    fs.writeFileSync(path.join(dir, 'd.json'), JSON.stringify(draft())); fs.writeFileSync(path.join(dir, 'ok.json'), JSON.stringify(textsOf(filled())));
    const nobase = spawnSync(process.execPath, [SCRIPT, 'd.json', 'ok.json'], { cwd: dir, encoding: 'utf8' }); assert.strictEqual(nobase.status, 1); assert.match(nobase.stdout, /^外れ: /);
    assert.strictEqual(spawnSync(process.execPath, [SCRIPT, 'd.json', 'ok.json', '--base', tmp], { cwd: dir, encoding: 'utf8' }).status, 0);
  });
  t('本来の表示の言い回し form は、下書きの forms の、候補が 2 つ以上の組の言い回しのどれか 1 つと字が全部同じなら通り、組の言い回しをつないだ 1 つの字では通らない', () => {
    const pair = ['折り返して全文が読める', '末尾を切り詰め、全文を別に見られる'];
    const d = draft(); d.fixes[0].forms = pair.slice(); d.fixes[1].forms = pair.slice();
    const withForms = () => { const f = filled(); f.fixes.forEach(x => { x.forms = pair.slice(); }); return f; };
    const ok = withForms(); ok.fixes[0].form = pair[0]; ok.fixes[0].expected = assembleExpected('「会社名」は、', pair[0]); ok.fixes[1].form = pair[1]; ok.fixes[1].expected = assembleExpected('「会社名」は、', pair[1]);
    assert.deepStrictEqual(review(d, ok), []);
    const joined = withForms(); joined.fixes[1].form = pair[1]; joined.fixes[1].expected = assembleExpected('「会社名」は、', pair[1]); joined.fixes[0].form = pair.join('、'); joined.fixes[0].expected = assembleExpected('「会社名」は、', pair.join('、'));
    assert.strictEqual(review(d, joined).length, 1, review(d, joined).join(' / ')); assert.match(review(d, joined)[0], /^fixes\[0\]\.form: 本来の表示の言い回しが、候補/);
  });
  t('題と本来の表示は、titleHead と trouble、expectedHead と form から、check-report.js が組み立てる', () => {
    assert.strictEqual(assembleTitle('「会社名」', '長い会社名が切れる'), '「会社名」、長い会社名が切れる');
    assert.strictEqual(assembleExpected('「会社名」は、', '全文が出る'), '「会社名」は、全文が出る。');
  });
  t('向きの名前ごとの直す語: 右と横は幅の語、下と縦は高さの語、右と下と横と縦は両方の語。向きが null の崩れは見ない', () => {
    assert.deepStrictEqual(FIX_WORDS['右'], FIX_WORDS['横']); assert.deepStrictEqual(FIX_WORDS['下'], FIX_WORDS['縦']);
    for (const k of ['右と下', '横と縦']) assert.deepStrictEqual(FIX_WORDS[k], FIX_WORDS['横'].concat(FIX_WORDS['縦']));
    const d = draft(); d.fixes[0].measured.direction = '右と下'; const b = filled(); b.fixes[0].measured.direction = '右と下'; b.fixes[0].fix = '.name に max-height: none を付ける。';
    assert.deepStrictEqual(review(d, b), []);
    assert.strictEqual(FIX_WORDS['null'], undefined);
  });
  // 中止の理由を、標準エラーの頭の決まった語の 2 行で知らせることを見るため。
  t('引数の数の誤りと読めない JSON は、標準エラーの「理由: 文の欄を確かめられない」と「ユーザーが次にすること:」の 2 行で、終了コード 2 で止まる', () => { const a = run(['d.json']); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^理由: 文の欄を確かめられない\(使い方:/); assert.match(a.stderr, /\nユーザーが次にすること: /); const b = run(['d.json', 'ない.json']); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^理由: 文の欄を確かめられない/); });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
