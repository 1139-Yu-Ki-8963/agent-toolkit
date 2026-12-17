#!/usr/bin/env node
// 目的: render-html.js と check-html.js のテスト。
// 引数: なし
// 読むもの: ../render-html.js、../check-html.js、./worst-case-fixtures.js、references/テストケースの作り方.md、references/テスト観点表.md、assets/skill-output.css
// 書くもの: 一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて成功。0 でないときは失敗
// 流し方: node scripts/tests/render-html-check-html.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const fixtures = require('./worst-case-fixtures');

const RENDER = path.join(__dirname, '..', 'render-html.js');
const CHECK = path.join(__dirname, '..', 'check-html.js');
const EXAMPLE = path.join(__dirname, '..', '..', 'references', 'テストケースの作り方.md');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'render-html-test-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
const run = (script, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const html = dir => fs.readFileSync(path.join(dir, 'テスト仕様書.html'), 'utf8');
const dataOf = dir => JSON.parse(html(dir).match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

// 見本の md(3 つの工程)を、出力先のフォルダに置く
const ex = path.join(root, 'ex');
fs.mkdirSync(ex);
if (fs.existsSync(EXAMPLE)) {
  // 見本の md は、章「テストケースの例」の ````markdown の囲みの 3 つ。章「テストケースの md の雛形」の囲みは取らない
  const text = fs.readFileSync(EXAMPLE, 'utf8');
  const at = text.indexOf('\n## テストケースの例\n');
  assert.ok(at >= 0, 'テストケースの作り方.md が、章「テストケースの例」を持つ');
  const blocks = text.slice(at).split('````markdown\n').slice(1, 4).map(b => b.split('\n````')[0]);
  assert.deepStrictEqual(blocks.map(b => b.split('\n')[0]), ['# 単体のテストケース', '# 結合のテストケース', '# 総合のテストケース']);
  ['単体', '結合', '総合'].forEach((s, i) => fs.writeFileSync(path.join(ex, 'テストケース-' + s + '.md'), blocks[i] + '\n'));
} else {
  fixtures.write(root);
  fs.cpSync(path.join(root, 'one'), ex, { recursive: true });
}
const f = (key, extra = {}) => Object.assign({ key, same: '', kind: '欠落', place: 'docs/a.md の節 1(3 行)', problem: '画面のパスがない', fix: '画面のパスを追記する', ask: '画面定義書の作成者', impact: '仮-1(TC-001 の前提)', file: 'docs/a.md', line: 3 }, extra);
const input = (name, stage, list) => { const p = path.join(root, name); fs.writeFileSync(p, JSON.stringify({ stage, base: ['docs/a.md', 'docs/b.md'], findings: list })); return p; };

test('フォルダの md から 1 つの HTML「テスト仕様書.html」を書き、ほかの HTML を書かない', () => {
  const r = run(RENDER, ex);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(fs.readdirSync(ex).filter(x => x.endsWith('.html')), ['テスト仕様書.html']);
});

test('サイドバーは、今回の状態、テスト仕様書、網羅表、テストベースへの指摘、記録、読み方の順に項目を持つ', () => {
  const h = html(ex);
  const nav = h.match(/<nav class="side" data-side="単体"[\s\S]*?<\/nav>/)[0];
  const at = ['今回の状態', 'テストケース', '仮に決めた点', '足りない箇所', '仕様のトレーサビリティ', 'テスト観点表', 'テスト技法の選定', 'テストしない範囲', 'この工程の指摘', '全工程の指摘', '記録', '読み方'].map(x => nav.indexOf('<span>' + x + '</span>'));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), JSON.stringify(at));
  assert.ok(!nav.includes('業務の流れと移るところ'), '移るところは結合だけ');
  if (fs.existsSync(EXAMPLE)) assert.ok(h.match(/<nav class="side" data-side="結合"[\s\S]*?<\/nav>/)[0].includes('業務の流れと移るところ'), '結合のサイドバーは、移るところを持つ');
});

if (fs.existsSync(EXAMPLE)) test('見本の md から、今回の状態、テストケースの詳しい中身、網羅表の 3 つのカード、ファイルごとのトレーサビリティを出す', () => {
  const h = html(ex);
  for (const s of ['前の回の md はない。調べた候補は、依頼の文面で指定した。これまでに振った最大の番号は、TC-008、仮-5(', '<template id="単体-tc-001" class="tc">', 'この手順では見ない', '<span class="off">画面の外</span>',
    'この工程で見るのは 4 マス(機能性の行)。確かめた 2、仕様に決まりがない 2(指摘-5、指摘-6)', 'この工程では見ない(結合と総合で見る)', '<details class="tfile" id="tr-単体-0"', '<h3>ファイルごとの要約</h3>',
    'id="cases-結合"', 'id="trace-総合"', 'id="findings"', 'id="tmp-単体"', 'id="gaps-単体"', 'id="record-単体"', 'id="guide"']) assert.ok(h.includes(s), s);
});

test('テストベースのパスは、サイドバーの数と、記録の一覧に出す', () => {
  const h = html(ex);
  assert.ok(/<div class="ssub">[^<]*テストベース \d+ ファイル<\/div>/.test(h));
  assert.ok(/id="record-単体"[\s\S]*?<ul class="baselist"><li>docs\/会員登録の仕様.md<\/li>/.test(h));
});

test('指摘のデータを入れ替え、番号の対応と前の回との差を返す。表は番号の順に並ぶ', () => {
  const r1 = run(RENDER, ex, '--findings', input('u.json', '単体', [f('新-1', { file: 'docs/b.md', line: 1 }), f('新-2', { line: 9 }), f('新-3', { line: 1 })]));
  assert.strictEqual(r1.status, 0, r1.stderr);
  const o = JSON.parse(r1.stdout);
  assert.deepStrictEqual(o.numbers, { '新-1': '指摘-1', '新-2': '指摘-2', '新-3': '指摘-3' });
  assert.deepStrictEqual(o.diff, { removed: [], added: ['指摘-1', '指摘-2', '指摘-3'], kept: [] });
  const order = (html(ex).match(/<details class="frow" id="指摘-(\d+)"[ >]/g) || []).map(x => +x.match(/\d+/)[0]);
  assert.deepStrictEqual(order, [1, 2, 3]);
});

test('別の工程の同じ指摘は同じ番号、同じ工程を流し直すと見つからなかった指摘は消え、番号は使い回さない', () => {
  const r = run(RENDER, ex, '--findings', input('i.json', '結合', [f('新-1', { same: '指摘-1' })]));
  assert.strictEqual(r.status, 0, r.stderr);
  const r2 = run(RENDER, ex, '--findings', input('u2.json', '単体', [f('新-1', { same: '指摘-1' }), f('新-2', { problem: '別の欠け' })]));
  const o = JSON.parse(r2.stdout);
  assert.deepStrictEqual(o.diff, { removed: ['指摘-2', '指摘-3'], added: ['指摘-4'], kept: ['指摘-1'] });
  assert.deepStrictEqual(dataOf(ex).findings.map(x => x.no), ['指摘-1', '指摘-4']);
});

test('--list は、既にある指摘の番号と工程を返す。HTML がないフォルダは空の配列を返す', () => {
  const r = run(RENDER, '--list', ex);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout).map(x => x.no), ['指摘-1', '指摘-4']);
  const empty = path.join(root, 'none'); fs.mkdirSync(empty);
  assert.deepStrictEqual(JSON.parse(run(RENDER, '--list', empty).stdout), []);
});

test('材料の JSON の形が違うと、終了コード 1 と「失敗:」を返す', () => {
  for (const [name, list] of [['k', [f('新-1', { kind: '誤り' })]], ['s', [f('新-1', { same: '指摘-99' })]], ['l', [f('新-1', { line: 0 })]], ['fl', [f('新-1', { file: 'docs/x.md' })]]]) {
    const r = run(RENDER, ex, '--findings', input(name + '.json', '総合', list));
    assert.strictEqual(r.status, 1, name); assert.ok(r.stderr.startsWith('失敗:'), name);
  }
});

test('前の 15 列の md は、終了コード 1 と「失敗:」を返す', () => {
  const d = path.join(root, 'old15'); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), '# 単体のテストケース\n\n| ID | 機能 | 観点 | テスト条件(テスト対象 × テスト観点) | 前提 | 入力 | 手順 | 期待結果 | 使った技法 | 優先度 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|' + '---|'.repeat(15) + '\n');
  const r = run(RENDER, d);
  assert.strictEqual(r.status, 1); assert.ok(r.stderr.startsWith('失敗:'));
});

test('呼び出しの誤りは終了コード 2、フォルダでないと終了コード 1', () => {
  assert.strictEqual(run(RENDER).status, 2);
  assert.strictEqual(run(RENDER, ex, '--findings').status, 2);
  assert.strictEqual(run(RENDER, path.join(root, 'nothing')).status, 1);
});

test('セルの中の < はエスケープし、データの中の < は \\u003c にする', () => {
  run(RENDER, ex, '--findings', input('lt.json', '総合', [f('新-1', { problem: '</script>が出る' })]));
  const h = html(ex);
  assert.ok(h.includes('&lt;/script&gt;が出る'));
  assert.ok(h.includes('\\u003c/script>が出る'));
});

// 最悪の値の入力(testing-ui-with-worst-case-data の `scripts/make-values.js` が型ごとに作る値と同じ種類から選んだ値)ごとに、HTML を作って check-html.js で確かめる
const sets = fixtures.write(path.join(root, 'wc'));
for (const [name, set] of Object.entries(sets)) {
  test('最悪の値の入力「' + name + '」で、HTML が崩れない(リンクの先、件数、幅 375px と 1280px)。md が 0 件のフォルダは、render-html.js も check-html.js も失敗を返す', () => {
    for (const j of set.jsons) { const r = run(RENDER, set.dir, '--findings', j); assert.strictEqual(r.status, 0, r.stderr); }
    const c = run(CHECK, set.dir, '--screens', path.join(set.dir, 'shots'));
    if (c.status === 3) { console.log('  (Playwright がないので、幅の確かめを飛ばした)'); return; }
    if (!set.stages.length) { assert.strictEqual(c.status, 4, c.stdout + c.stderr); assert.ok(c.stderr.includes('md が 1 つもない'), c.stderr); const r = run(RENDER, set.dir); assert.strictEqual(r.status, 1); assert.ok(r.stderr.includes('md が 1 つもない'), r.stderr); return; }
    assert.strictEqual(c.status, 0, c.stdout + c.stderr);
    if (/^many-asks$/.test(name)) assert.ok(fs.existsSync(path.join(set.dir, 'shots', 'state-単体-目次-375.png')), '幅 375px では、目次を開いた形も測る');
  });
}

test('2 回目の今回の状態は、追加した、消した、中身が変わったテストケースの件数と ID を出し、消したテストケースはリンクにしない。1 回目の md と、3 行を持たない古い md では出さない', () => {
  const d = path.join(root, 'tcdiff');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  const src = fs.readFileSync(path.join(sets.huge.dir, 'テストケース-単体.md'), 'utf8');
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), src);
  assert.strictEqual(run(RENDER, d).status, 0);
  const h = html(d);
  for (const s of ['テストケースの前の回との差', '追加した <b>150</b>', '消した <b>300</b>', '中身が変わった <b>150</b>', '<a class="mono" href="#単体-tc-001">TC-001</a>、', '<a class="mono" href="#単体-tc-004">TC-004</a>(前提条件、準備、手順、期待結果)', '消したテストケース: TC-301、TC-302、']) assert.ok(h.includes(s), s);
  assert.ok(!h.includes('href="#単体-tc-301"'), '消したテストケースは、リンクにしない');
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), src.replace(/\n\| (追加した|消した|中身が変わった)テストケース \|[^\n]*/g, ''));
  assert.strictEqual(run(RENDER, d).status, 0);
  assert.ok(!html(d).includes('テストケースの前の回との差'), '3 行を持たない古い md では出さない');
  assert.ok(!html(ex).includes('テストケースの前の回との差'), '1 回目の md では出さない');
});

// 節「見出しの分け方」のテストは、見本の md によらず、テスト用の md(worst-case-fixtures.js の one)を使う
const headsDir = name => {
  const d = path.join(root, name);
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), path.join(d, 'テストケース-単体.md'));
  return d;
};
const hd = headsDir('heads');
assert.strictEqual(run(RENDER, hd, '--findings', sets.one.jsons[0]).status, 0);

test('節「見出しの分け方」を持つ md のサイドバーは、網羅表の組の、仕様のトレーサビリティとテスト観点表の間に、見出しの分け方を表の行の数で持つ', () => {
  const nav = html(hd).match(/<nav class="side" data-side="単体"[\s\S]*?<\/nav>/)[0];
  const at = ['網羅表', '仕様のトレーサビリティ', '見出しの分け方', 'テスト観点表', 'テストベースへの指摘'].map(x => nav.indexOf(x));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), JSON.stringify(at));
  assert.ok(nav.includes('href="#heads-単体" data-v="heads" data-n="3"'), '行の数 3');
});

test('節「見出しの分け方」の画面は id が heads-<工程>で、範囲と参照の件数を頭に出し、分け方を見分けられ、指摘の番号は指摘へのリンクになる', () => {
  const h = html(hd);
  const sum = JSON.parse(h.match(/<script id="summary" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.ok(sum.stages['単体'].pages.includes('heads-単体'), JSON.stringify(sum.stages['単体'].pages));
  assert.ok(/var PAGE=\/\^\([^)]*\|heads\|/.test(h), 'PAGE の正規表現が heads を持つ');
  const part = h.split('id="heads-単体"')[1].split('<section class="view"')[0];
  assert.ok(part.includes('見出し 3 個のうち、範囲 2 個、参照 1 個'), '頭の件数');
  assert.strictEqual(part.split('<span class="hk hk-range">範囲</span>').length - 1, 2);
  assert.strictEqual(part.split('<span class="hk hk-ref">参照</span>').length - 1, 1);
  assert.ok(part.includes('<a href="#指摘-1">指摘-1</a>'), '指摘へのリンク');
  assert.ok(part.includes('年齢 | 生年月日'), 'セルの中の「\\|」は「|」として出す');
  assert.ok(part.includes('<td rowspan="3"><span class="path"'), 'ファイルごとにまとめる');
  const many = html(sets['many-heads'].dir).split('id="heads-単体"')[1].split('<section class="view"')[0];
  assert.ok(many.includes('見出しの分け方の表は 150 行。先頭の 40 行を出している'), '行が多いときは畳む');
  assert.strictEqual((many.match(/<td rowspan="50">/g) || []).length, 3, '入り混じったファイルを、ファイルごとにまとめる');
});

test('check-html.js は、見出しの分け方のサイドバーの件数と、範囲と参照の行の数の食い違いを見つける', () => {
  const d = headsDir('heads-mismatch');
  fs.copyFileSync(path.join(hd, 'テスト仕様書.html'), path.join(d, 'テスト仕様書.html'));
  const p = path.join(d, 'テスト仕様書.html');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('data-v="heads" data-n="3"', 'data-v="heads" data-n="99"').replace('<span class="hk hk-ref">', '<span class="hk hk-range">'));
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 1, c.stdout + c.stderr);
  assert.ok(c.stdout.includes('件数: 単体 のサイドバーの見出しの分け方は 99 件で、md の 3 件でない'), c.stdout);
  assert.ok(c.stdout.includes('件数: 単体 の見出しの分け方の範囲は md 2 行、画面 3 行'), c.stdout);
  assert.ok(c.stdout.includes('件数: 単体 の見出しの分け方の参照は md 1 行、画面 0 行'), c.stdout);
});

test('節「見出しの分け方」を持たない前の形の md も HTML にでき、その画面とサイドバーの項目を出さない', () => {
  const d = headsDir('heads-old');
  const mp = path.join(d, 'テストケース-単体.md');
  const md = fs.readFileSync(mp, 'utf8');
  const old = md.replace(/\n## 見出しの分け方\n[\s\S]*$/, '\n');
  assert.notStrictEqual(old, md);
  fs.writeFileSync(mp, old);
  const r = run(RENDER, d, '--findings', sets.one.jsons[0]);
  assert.strictEqual(r.status, 0, r.stderr);
  const h = html(d);
  assert.ok(!h.includes('id="heads-単体"') && !h.includes('data-v="heads"'));
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 0, c.stdout + c.stderr);
});

test('高さが 20,000px を超える画面は、終了コード 1 で「高さ:」を出し、先頭の 1 画面だけを撮る', () => {
  const d = path.join(root, 'too-tall');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), path.join(d, 'テストケース-単体.md'));
  assert.strictEqual(run(RENDER, d).status, 0);
  // 高さ 30,000px の要素を、指摘の画面に差し込む(畳みの作りによらず、高すぎる画面を作る)
  const hp = path.join(d, 'テスト仕様書.html');
  fs.writeFileSync(hp, fs.readFileSync(hp, 'utf8').replace('<section class="view" id="findings" hidden>', '<section class="view" id="findings" hidden><div style="height:30000px"></div>'));
  const shots = path.join(d, 'shots');
  const c = run(CHECK, d, '--screens', shots);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 1, c.stdout + c.stderr);
  assert.ok(/高さ: 1280px の findings で/.test(c.stdout), c.stdout);
  const png = fs.readFileSync(path.join(shots, 'findings-1280.png'));
  assert.strictEqual(png.readUInt32BE(20), 900, '先頭の 1 画面(高さ 900px)だけを撮る');
  const full = fs.readFileSync(path.join(shots, 'guide-375.png'));
  assert.ok(full.readUInt32BE(20) > 900, '20,000px 以下の画面は、ページ全体を撮る(' + full.readUInt32BE(20) + 'px)');
});

test('check-html.js は、1 回の上限を超えると、終了コード 6 と止まった所を返す', () => {
  const r = spawnSync(process.execPath, [CHECK, sets.one.dir], { encoding: 'utf8', env: Object.assign({}, process.env, { CHECK_HTML_STEP_MS: '1' }) });
  if (r.status === 3) return;
  assert.strictEqual(r.status, 6, r.stdout + r.stderr);
  assert.ok(/^失敗: .*時間切れ/.test(r.stderr), r.stderr);
});

test('check-html.js は、移るところの行の数が md と網羅表の画面で違うと見つける', () => {
  const d = path.join(root, 'moves-mismatch');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  for (const n of fs.readdirSync(sets['many-moves'].dir)) if (/\.(md|html)$/.test(n)) fs.copyFileSync(path.join(sets['many-moves'].dir, n), path.join(d, n));
  const hp = path.join(d, 'テスト仕様書.html');
  fs.writeFileSync(hp, fs.readFileSync(hp, 'utf8').replace('<tr class="move">', '<tr class="gone">'));
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 1, c.stdout + c.stderr);
  assert.ok(c.stdout.includes('件数: 結合 の移るところは md 300 行、網羅表の画面 299 行'), c.stdout);
});

test('check-html.js は、HTML のデータの欄が壊れていると終了コード 4 を返す', () => {
  const d = path.join(root, 'broken');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), path.join(d, 'テストケース-単体.md'));
  fs.writeFileSync(path.join(d, 'テスト仕様書.html'), fs.readFileSync(path.join(sets.one.dir, 'テスト仕様書.html'), 'utf8').replace('<script id="summary" type="application/json">{', '<script id="summary" type="application/json">{{'));
  const c = run(CHECK, d);
  assert.strictEqual(c.status, 4, c.stdout + c.stderr);
  assert.ok(c.stderr.startsWith('失敗:'));
});

test('移るところの行は、網羅表の画面に、md と同じ数だけ出る', () => {
  const h = html(sets['many-moves'].dir);
  const part = h.split('id="moves-結合"')[1].split('<section class="view"')[0];
  assert.strictEqual((part.match(/<tr class="move">/g) || []).length, 300);
  assert.ok(part.includes('<h1>業務の流れと移るところ</h1>'));
  assert.ok(part.includes('業務の流れ 3 本'));
});

test('テストケースが多くても、一覧は 1 つの表に全件の行を持ち、表の中を縦に動かして画面を伸ばさない', () => {
  const h = html(sets['report-4058'].dir);
  const part = h.split('id="cases-単体"')[1].split('<section class="view"')[0];
  const cases = JSON.parse(h.match(/<script id="summary" type="application\/json">([\s\S]*?)<\/script>/)[1]).stages['単体'].cases;
  assert.strictEqual((part.match(/<tr class="tc-row"/g) || []).length, cases);
  assert.strictEqual((part.match(/<table class="mx tcl">/g) || []).length, 1);
  assert.ok(h.includes('.tlist{max-height:70vh;overflow:auto'));
});

test('行の多いテストベースでも、トレーサビリティの表の行は、md の決まりの行と範囲の行の数だけになる', () => {
  const set = sets['report-4058'];
  const md = fs.readFileSync(path.join(set.dir, 'テストケース-単体.md'), 'utf8');
  const sec = md.split('## 仕様のトレーサビリティ')[1].split('\n## ')[0];
  const mdRows = sec.split('\n').filter(l => /^\| docs/.test(l)).length;
  const h = html(set.dir);
  const part = h.split('id="trace-単体"')[1].split('<section class="view"')[0].split('ファイルごとの決まりと範囲')[1];
  const htmlRows = (part.match(/<tr><td class="ln"/g) || []).length;
  assert.strictEqual(htmlRows, mdRows);
  assert.ok(h.includes('テストベースの全 4058 行'), '範囲の行も数えて 4,058 行');
});

test('トレーサビリティの範囲の行に、欠け、重なり、逆順、行の数の食い違いがあると、終了コード 1 と「失敗:」を返す', () => {
  const base = fs.readFileSync(path.join(sets['report-4058'].dir, 'テストケース-単体.md'), 'utf8');
  const bad = [['gap', base.replace(':3 | | 決まりを含まない', ':5 | | 決まりを含まない')], ['overlap', base.replace(':3 | | 決まりを含まない', ':2-3 | | 決まりを含まない')], ['reverse', base.replace(':3 | | 決まりを含まない', ':3-2 | | 決まりを含まない')], ['count', base.replace('| 4058 | 1〜4058 行 |', '| 4158 | 1〜4158 行 |')]];
  for (const [name, text] of bad) {
    assert.notStrictEqual(text, base, name);
    const d = path.join(root, 'bad-' + name); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'テストケース-単体.md'), text);
    const r = run(RENDER, d);
    assert.strictEqual(r.status, 1, name + ' ' + r.stdout); assert.ok(r.stderr.startsWith('失敗:'), name);
  }
});

test('check-html.js は、サイドバーの件数の食い違いと、当たる指摘のない相手の絞り込みを見つける', () => {
  const d = path.join(root, 'side-mismatch');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  for (const n of fs.readdirSync(sets.one.dir)) if (/\.(md|html)$/.test(n)) fs.copyFileSync(path.join(sets.one.dir, n), path.join(d, n));
  const p = path.join(d, 'テスト仕様書.html');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/data-v="tmp" data-n="\d+"/, 'data-v="tmp" data-n="99"').replace('</body>', '<a href="#who-単体-999">x</a></body>'));
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 1, c.stdout + c.stderr);
  assert.ok(c.stdout.includes('件数: 単体 のサイドバーの仮に決めた点は 99 件で、md の 1 件でない'), c.stdout);
  assert.ok(c.stdout.includes('リンク: #who-単体-999 の先がない'), c.stdout);
});

test('check-html.js は、節「足りない箇所」が表を持たない md を、次の節の表で数えない', () => {
  const d = path.join(root, 'no-gaps');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  const md = fs.readFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), 'utf8');
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), md.replace(/## 足りない箇所\n[\s\S]*?\n## テストしない範囲/, '## 足りない箇所\n\nなし\n\n## テストしない範囲'));
  assert.strictEqual(run(RENDER, d).status, 0);
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.ok(!c.stdout.includes('サイドバーの足りない箇所'), c.stdout);
});

test('check-html.js は、件数の食い違いと、ないリンクの先を見つける', () => {
  const d = sets.one.dir;
  const p = path.join(d, 'テスト仕様書.html');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('</body>', '<a href="#単体-tc-999">x</a></body>').replace(/"cases":1,/, '"cases":2,'));
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 1);
  assert.ok(c.stdout.includes('リンク: #単体-tc-999 の先がない'), c.stdout);
  assert.ok(c.stdout.includes('件数: 単体 のテストケースは md 1 件、HTML 2 件'), c.stdout);
});

test("行が 40 を超える表は、先頭の 40 行を見せ、後ろの行だけを隠す(仮に決めた点の画面が空に見えない)", () => {
  const d = path.join(root, "many-tmp");
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  const lines = fs.readFileSync(path.join(sets.one.dir, "テストケース-単体.md"), "utf8").split("\n");
  const last = lines.findIndex(l => /^\| 仮-1 \|/.test(l));
  assert.ok(last > 0, "テスト用の md に仮-1 の行がある");
  lines.splice(last + 1, 0, ...Array.from({ length: 49 }, (_, k) => "| 仮-" + (k + 2) + " | 仕様の節 " + (k + 2) + " に書かれていない | 仮の値 | テストを行う人 | なし |"));
  fs.writeFileSync(path.join(d, "テストケース-単体.md"), lines.join("\n"));
  assert.strictEqual(run(RENDER, d, "--findings", sets.one.jsons[0]).status, 0);
  const h = html(d);
  const part = h.slice(h.indexOf("id=\"tmp-単体\""));
  assert.ok(/<details class="tmore"><summary>仮に決めた点の表は 50 行。先頭の 40 行を出している/.test(part), "畳みの見出しが、行の数と出している行の数を言う");
  assert.ok(part.indexOf("<details class=\"tmore\">") < part.indexOf("<table"), "表は畳みの中に入らず、畳みの後ろに置く");
  assert.ok(!/<details class="tfold"/.test(h), "表の全体を畳む作りは残っていない");
  assert.ok(h.includes("details.tmore:not([open])+.tclip tbody>tr:nth-child(n+41){display:none}"), "41 行目から後ろだけを隠す");
  const c = run(CHECK, d, "--screens", path.join(d, "shots"));
  if (c.status !== 3) assert.strictEqual(c.status, 0, c.stdout + c.stderr);
});

test("check-html.js は、セルの中の「\\|」を列の区切りに数えない(原文に「|」を持つ決まりの行)", () => {
  const d = path.join(root, "pipe");
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  const md = fs.readFileSync(path.join(sets.one.dir, "テストケース-単体.md"), "utf8").split("\n");
  const at = md.findIndex(l => /^\| [^|]+:\d+ \| .* \| 決まりを挙げた \|/.test(l));
  assert.ok(at > 0, "テスト用の md に、扱いが「決まりを挙げた」の行がある");
  const c0 = md[at].split(" | ");
  c0[1] = c0[1] + "(A \\| B のどちらか)";
  md[at] = c0.join(" | ");
  fs.writeFileSync(path.join(d, "テストケース-単体.md"), md.join("\n"));
  assert.strictEqual(run(RENDER, d, "--findings", sets.one.jsons[0]).status, 0);
  const c = run(CHECK, d, "--screens", path.join(d, "shots"));
  if (c.status === 3) return;
  assert.strictEqual(c.status, 0, c.stdout + c.stderr);
});

test("目次の確かめる相手の名前は、「…」で切らずに折り返す", () => {
  const h = html(ex);
  assert.ok(h.includes(".item .ask{min-width:0;overflow-wrap:anywhere}"));
  assert.ok(!/\.item \.ask\{[^}]*ellipsis/.test(h));
  assert.ok(fs.readFileSync(CHECK, "utf8").includes("!e.closest('.side')"), "check-html.js は、目次の「…」の切れをはみ出しに数える");
});

// 見本の md(なければテスト用の md)の写しを 1 つ選ぶ。結合があれば結合を使う
const pickMd = () => { const names = fs.readdirSync(ex).filter(x => /^テストケース-.+\.md$/.test(x)).sort(); const name = names.includes('テストケース-結合.md') ? 'テストケース-結合.md' : names[0]; return { name, stage: name.match(/^テストケース-(.+)\.md$/)[1], text: fs.readFileSync(path.join(ex, name), 'utf8') }; };
const outN = (h, stage) => +h.match(new RegExp('<nav class="side" data-side="' + stage + '"[\\s\\S]*?data-v="out" data-n="(\\d+)"'))[1];

test('網羅の工程の単位の行のうち、理由が「どの候補の流れにも入らなかった」で始まる行は、テストしない範囲の「テストできなかった単位」に出て、件数が 1 増える', () => {
  const m = pickMd();
  const reason = 'どの候補の流れにも入らなかった(docs/会員登録の仕様.md:16、docs/会員登録の仕様.md:17)';
  const text = m.text.replace(/(## 網羅\n\n\|[^\n]*\n\|[-| ]+\|\n)/, '$1| 工程の単位: 3 登録のあと | 工程の単位 | なし | × | ' + reason + ' |\n');
  assert.notStrictEqual(text, m.text, '網羅の表に行を追加できた');
  const d = path.join(root, 'unit-out'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, m.name), text);
  const base = path.join(root, 'unit-out-base'); fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, m.name), m.text);
  for (const x of [d, base]) { const r = run(RENDER, x); assert.strictEqual(r.status, 0, r.stderr); }
  const part = html(d).split('id="out-' + m.stage + '"')[1].split('<section class="view"')[0].split('<h3>テストできなかった単位</h3>')[1].split('<h3>')[0];
  assert.ok(part.includes('<td>3 登録のあと</td>'), part);
  assert.ok(part.includes('どの候補の流れにも入らなかった'), part);
  assert.strictEqual(outN(html(d), m.stage), outN(html(base), m.stage) + 1);
});

test('仕様のトレーサビリティの扱い「参照の見出しの決まり(候補の外)」の決まりが同じ行に 2 つあっても HTML にでき、色はテストケースのない扱いと同じで、決まりの列を出す', () => {
  const m = pickMd();
  const lines = m.text.split('\n');
  const at = lines.findIndex(l => /^\| [^|]+:\d+ \| .* \| 決まりを挙げた \|/.test(l));
  assert.ok(at > 0, 'md に、扱いが「決まりを挙げた」の行がある');
  const c = lines[at].split(' | ');
  c[2] = '参照の見出しの決まり(候補の外)'; c[5] = 'なし'; c[6] = '参照の見出しの決まり(候補の外) |';
  const c2 = c.slice(); c2[3] = '決-901 参照の見出しだけの 2 つ目の決まり';
  c[3] = '決-900 参照の見出しだけの 1 つ目の決まり';
  lines.splice(at, 1, c.join(' | '), c2.join(' | '));
  while (lines[at + 2] && lines[at + 2].startsWith(lines[at].split(' | ')[0] + ' | ')) lines.splice(at + 2, 1); // 同じ行の残りの決まりは外す
  const d = path.join(root, 'ref-rule'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, m.name), lines.join('\n'));
  const r = run(RENDER, d);
  assert.strictEqual(r.status, 0, r.stderr);
  const h = html(d);
  assert.ok(h.includes('<td class="k-none" rowspan="2">参照の見出しの決まり(候補の外)</td>'), '扱いの色は k-none で、2 つの決まりを 1 つに束ねる');
  assert.ok(h.includes('<td>決-900 参照の見出しだけの 1 つ目の決まり</td>') && h.includes('<td>決-901 参照の見出しだけの 2 つ目の決まり</td>'), '決まりの列を出す');
});

test('テスト観点表.md の写しの縦軸の行と見出しの名前を差し替えると、観点表はその値で出て、md にマスが 1 つもない使う行も見る行になり、空のマスは足りない箇所と同じ灰色の地と言葉で出る', () => {
  // スキルの references/テスト観点表.md は変えず、render-html.js の写しと、テスト観点表.md の写しを、スキルと同じ並びのフォルダに置いて流す
  const VIEW = path.join(__dirname, '..', '..', 'references', 'テスト観点表.md');
  const orig = fs.readFileSync(VIEW, 'utf8');
  let view = orig;
  const rep = (re, to) => { const next = view.replace(re, to); assert.notStrictEqual(next, view, String(re)); view = next; };
  rep(/^\| 品質特性 \|$/m, '| 見る軸 |');
  rep(/(\| 見る軸 \|\n\|---\|\n)(\|[^\n]*\|\n)+/, '$1| 甲 |\n| 乙 |\n| 丙 |\n| 丁 |\n| 戊 |\n');
  rep(/^\| ハイレベルなテスト観点 \| 説明 \|$/m, '| 見る向き | 説明 |');
  rep(/^\| 単体 \|.*$/m, '| 単体 | 甲、乙 | 単体では甲と乙を見る。 |');
  rep(/^\| 結合 \|.*$/m, '| 結合 | 甲、丙 | 結合では甲と丙を見る。 |');
  rep(/^\| 総合 \|.*$/m, '| 総合 | 甲、乙、丙、丁 | 総合では戊を除く 4 つを見る。 |');
  const skill = path.join(root, 'view-skill');
  fs.rmSync(skill, { recursive: true, force: true });
  fs.mkdirSync(path.join(skill, 'scripts'), { recursive: true }); fs.mkdirSync(path.join(skill, 'references'));
  fs.copyFileSync(RENDER, path.join(skill, 'scripts', 'render-html.js'));
  fs.mkdirSync(path.join(skill, 'assets')); fs.copyFileSync(path.join(__dirname, '..', '..', 'assets', 'skill-output.css'), path.join(skill, 'assets', 'skill-output.css'));
  fs.writeFileSync(path.join(skill, 'references', 'テスト観点表.md'), view);
  const d = path.join(root, 'view-table');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  // テストケースの md は、マスを甲の行だけに持つ(乙の行のマスは 1 つもない)
  const md = fs.readFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), 'utf8').replace(/機能性/g, '甲');
  assert.ok(md.includes('(甲 × データ)') && !md.includes('乙'), 'md のマスは甲の行だけ');
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), md);
  const r = run(path.join(skill, 'scripts', 'render-html.js'), d);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(fs.readFileSync(VIEW, 'utf8'), orig, 'スキルの references/テスト観点表.md は変わらない');
  const h = html(d);
  const part = h.split('id="matrix-単体"')[1].split('<section class="view"')[0];
  assert.ok(part.includes('<th style="width:11%">見る軸 \\ 見る向き</th>'), '表の見出しは md の見出しの名前');
  assert.ok(part.includes('20 マス(見る軸 5 × 見る向き 4)のうち、この工程で見るのは 8 マス(甲と乙の行)'), part);
  assert.ok(!/品質特性|領域/.test(part), '固定の「品質特性」「領域」を出さない');
  assert.deepStrictEqual((part.split('<tbody>')[1].match(/<tr><th[^>]*>([^<]+)<\/th>/g) || []).map(x => x.replace(/<[^>]+>/g, '')), ['甲', '乙', '丙', '丁', '戊'], '行は写しの縦軸の値');
  const row = q => part.split('<tr><th>' + q + '</th>')[1].split('</tr>')[0];
  assert.ok(!row('乙').includes('見ない'), '使う行の乙は「見ない」と出ない');
  assert.strictEqual(row('乙').split('<td class="nospec">仕様に決まりがなく作れなかったマス</td>').length - 1, 4, '乙の空のマスは灰色の地の「仕様に決まりがなく作れなかったマス」');
  assert.ok(!row('甲').includes('この工程では見ない'), '甲の空のマスも「見ない」と出ない');
  assert.ok(h.includes('<th class="offc">丙</th><td class="offc" colspan="4">この工程では見ない(結合と総合で見る)</td>'), '使わない行の丙は、使う工程の名前を出す');
  assert.ok(h.includes('<th class="offc">戊</th><td class="offc" colspan="4">どの工程でも見ない'), '戊はどの工程でも見ない');
  assert.ok(h.includes('data-v="matrix" data-n="8"'), 'サイドバーの見るマスの数は 8');
});

test('テスト観点表.md の写しの横軸を 6 列にすると、観点表の横軸の列はどれも同じ幅で、6 列とも出る', () => {
  // スキルの references/テスト観点表.md は変えず、render-html.js の写しと、テスト観点表.md の写しを、スキルと同じ並びのフォルダに置いて流す
  const VIEW = path.join(__dirname, '..', '..', 'references', 'テスト観点表.md');
  const orig = fs.readFileSync(VIEW, 'utf8');
  const view = orig.replace(/(\| ハイレベルなテスト観点 \| 説明 \|\n\|---\|---\|\n)(\|[^\n]*\|\n)+/, '$1| 甲 | 一 |\n| 乙 | 二 |\n| 丙 | 三 |\n| 丁 | 四 |\n| 戊 | 五 |\n| 己 | 六 |\n');
  assert.notStrictEqual(view, orig, '横軸の表を差し替えた');
  const skill = path.join(root, 'view6-skill');
  fs.rmSync(skill, { recursive: true, force: true });
  fs.mkdirSync(path.join(skill, 'scripts'), { recursive: true }); fs.mkdirSync(path.join(skill, 'references'));
  fs.copyFileSync(RENDER, path.join(skill, 'scripts', 'render-html.js'));
  fs.mkdirSync(path.join(skill, 'assets')); fs.copyFileSync(path.join(__dirname, '..', '..', 'assets', 'skill-output.css'), path.join(skill, 'assets', 'skill-output.css'));
  fs.writeFileSync(path.join(skill, 'references', 'テスト観点表.md'), view);
  const d = path.join(root, 'view6-table');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), path.join(d, 'テストケース-単体.md'));
  const r = run(path.join(skill, 'scripts', 'render-html.js'), d);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(fs.readFileSync(VIEW, 'utf8'), orig, 'スキルの references/テスト観点表.md は変わらない');
  const part = html(d).split('id="matrix-単体"')[1].split('<section class="view"')[0];
  const heads = [...part.split('</thead>')[0].matchAll(/<th style="width:([^"]+)">([^<]+)<\/th>/g)].slice(1);
  assert.deepStrictEqual(heads.map(m => m[2]), ['甲(一)', '乙(二)', '丙(三)', '丁(四)', '戊(五)', '己(六)'], '横軸の 6 列が見出しに出る');
  assert.deepStrictEqual(heads.map(m => m[1]), Array(6).fill(+((100 - 11) / 6).toFixed(4) + '%'), '横軸の列の幅は、縦軸の列を除いた残りを 6 で割った幅');
  // ブラウザで開き、横軸の 6 列の幅が同じで、どの列も文字が縦に並ばない幅を持つことを測る
  const probe = "const path=require('path');let pw;try{pw=require('playwright')}catch(e){try{pw=require(path.join(require('child_process').execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'playwright'))}catch(e){process.exit(3)}}"
    + "(async()=>{const b=await pw.chromium.launch();const p=await b.newPage({viewport:{width:1280,height:900}});await p.goto('file://'+process.argv[1]+'#matrix-単体');"
    + "const w=await p.evaluate(()=>[...document.querySelectorAll('#matrix-単体 table.mx thead th')].map(x=>x.getBoundingClientRect().width));await b.close();console.log(JSON.stringify(w))})().catch(e=>{console.error(e.message);process.exit(1)})";
  const m = spawnSync(process.execPath, ['-e', probe, path.join(d, 'テスト仕様書.html')], { encoding: 'utf8' });
  if (m.status === 3) { console.log('  (Playwright がないので、ブラウザでの幅の確かめを飛ばした)'); return; }
  assert.strictEqual(m.status, 0, m.stderr);
  const widths = JSON.parse(m.stdout).slice(1);
  assert.strictEqual(widths.length, 6, '横軸の列は 6 つ');
  assert.ok(Math.max(...widths) - Math.min(...widths) < 1, '横軸の 6 列は同じ幅(' + widths.join('、') + 'px)');
  assert.ok(widths.every(x => x >= 100), '横軸のどの列も 100px 以上の幅を持つ(' + widths.join('、') + 'px)');
});

if (fs.existsSync(EXAMPLE)) test('15 列の md の詳しい中身は、列「つながる前の行」の ID をカードへのリンクで出し、古い 14 列の md もカードにでき、列の名前が違う md は失敗を返す', () => {
  const card = html(ex).split('<template id="結合-tc-004" class="tc">')[1].split('</template>')[0];
  assert.ok(card.includes('<dt>つながる前の行</dt><dd><a class="mono" href="#結合-tc-001">TC-001</a>、<a class="mono" href="#結合-tc-003">TC-003</a></dd>'), card);
  const d = path.join(root, 'old14');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  const md15 = fs.readFileSync(path.join(ex, 'テストケース-結合.md'), 'utf8');
  const drop = md => md.split('\n').map(l => /^\| (ID|-|TC-)/.test(l) ? l.split('|').filter((_, k) => k !== 7).join('|') : l).join('\n');
  fs.writeFileSync(path.join(d, 'テストケース-結合.md'), drop(md15));
  const r = run(RENDER, d);
  assert.strictEqual(r.status, 0, r.stderr);
  const old = html(d).split('<template id="結合-tc-004" class="tc">')[1].split('</template>')[0];
  assert.ok(old.includes('<dt>前提条件</dt>') && !old.includes('つながる前の行'), '14 列の md のカードは、つながる前の行の欄を持たない');
  fs.writeFileSync(path.join(d, 'テストケース-結合.md'), md15.replace('| 前提条件 | つながる前の行 |', '| 前提条件 | 前の行 |'));
  const bad = run(RENDER, d);
  assert.strictEqual(bad.status, 1);
  assert.ok(bad.stderr.includes('15 列(古い md は、列「つながる前の行」のない 14 列)の決まった形でない'), bad.stderr);
});

// テスト用の md(worst-case-fixtures.js の one)の TC-001 の行を、cells(ID、期待結果、結果などを差し替える関数)の数だけ写した md を、新しいフォルダに書いて流す
const rowsMd = (name, edits, head = s => s) => {
  const d = path.join(root, name);
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d);
  const lines = fs.readFileSync(path.join(sets.one.dir, 'テストケース-単体.md'), 'utf8').split('\n');
  const at = lines.findIndex(l => /^\| TC-001 \|/.test(l));
  const base = lines[at].slice(2, -2).split(' | ');
  lines.splice(at, 1, ...edits.map(e => '| ' + e(base.slice()).join(' | ') + ' |'));
  const h = lines.findIndex(l => /^\| ID \|/.test(l));
  lines[h] = head(lines[h]);
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), lines.join('\n'));
  const r = run(RENDER, d, '--findings', sets.one.jsons[0]);
  assert.strictEqual(r.status, 0, r.stderr);
  return d;
};
const withResult = (id, result) => c => { c[0] = id; c[10] = result; return c; };

test('列「結果」の 3 つの値と空は、合格 r-pass、不合格 r-fail、保留 r-hold、実行前 r-none の札で出て、件数の箱は 4 つに分けて数え、読み方は値の意味を持つ', () => {
  const d = rowsMd('results', [withResult('TC-001', '合格'), withResult('TC-002', '不合格(アプリの不具合の候補)'), withResult('TC-003', '保留(テストケースの修正の提案がある)'), withResult('TC-004', '保留(テストケースの修正の提案がある、設計書への質問がある)'), withResult('TC-005', '')]);
  const h = html(d);
  for (const s of ['<span class="pill r-pass">合格</span>', '<span class="pill r-fail">不合格</span>', '<span class="pill r-hold">保留</span>','<span class="pill r-none">実行前</span>', '合格 1・不合格 1・保留 2・実行前 1', '<dt>結果の値</dt>', '.pill.r-hold{']) assert.ok(h.includes(s), s);
  assert.ok(!/class="pill r-(合格|不合格|未実施|実行前)/.test(h), 'class 名は日本語の値を持たない');
});

test('列「結果」が古い名前「結果(合格、不合格、未実施)」の md も読み、古い値の「不合格」は r-fail、「未実施」は r-none の「実行前」で出る', () => {
  const d = rowsMd('results-old', [withResult('TC-001', '不合格'), withResult('TC-002', '未実施'), withResult('TC-003', '')], l => l.replace('| 結果(合格、不合格、保留) |', '| 結果(合格、不合格、未実施) |'));
  assert.ok(fs.readFileSync(path.join(d, 'テストケース-単体.md'), 'utf8').includes('| 結果(合格、不合格、未実施) |'), '古い列の名前の md を書いた');
  const h = html(d);
  for (const s of ['<span class="pill r-fail">不合格</span>', '<span class="pill r-none">実行前</span>','合格 0・不合格 1・保留 0・実行前 2']) assert.ok(h.includes(s), s);
});

test('期待結果の、番号の付いた期待結果のあとの「外した項目: <項目>(設計書の矛盾。指摘-<番号>)」の文は、最後の番号の行の中で、改行のあとの印「外した項目」に続けて出て、指摘へのリンクを持つ', () => {
  // 構成の違う 2 つの架空の例: 番号の付いた期待結果のあとに 1 文の行と、番号のない手順と期待結果のあとに 2 文の行
  const d = rowsMd('omitted', [
    c => { c[0] = 'TC-001'; c[8] = '1. 予約の画面で、日付を選ぶ。 2. 確定のボタンを押す。'; c[9] = '1. 空いている枠が出る。 2. 「予約を確定しました」が出る。 外した項目: 予約の最後の状態の名前(設計書の矛盾。指摘-1)'; return c; },
    c => { c[0] = 'TC-002'; c[8] = '貸し出しの画面で、図書の番号を入れて貸し出しのボタンを押す。'; c[9] = '画面の外: 貸し出しの記録が 1 件増える。 外した項目: 1 人が借りられる図書の冊数の上限(設計書の矛盾。指摘-1) 外した項目: 返却の期限の日数(設計書の矛盾。指摘-1)'; return c; },
  ]);
  const h = html(d);
  const card = id => h.split('<template id="単体-' + id + '" class="tc">')[1].split('</template>')[0];
  const c1 = card('tc-001');
  assert.ok(c1.includes('<td class="mono dim">2</td><td>確定のボタンを押す。</td><td>「予約を確定しました」が出る。<br><span class="off">外した項目</span> 予約の最後の状態の名前(設計書の矛盾。<a href="#指摘-1">指摘-1</a>)</td>'), c1);
  assert.strictEqual((c1.match(/<td class="mono dim">/g) || []).length, 2, '外した項目の文は、番号の行を増やさない');
  const c2 = card('tc-002');
  assert.ok(c2.includes('貸し出しの記録が 1 件増える。<br><span class="off">外した項目</span> 1 人が借りられる図書の冊数の上限(設計書の矛盾。<a href="#指摘-1">指摘-1</a>)<br><span class="off">外した項目</span> 返却の期限の日数(設計書の矛盾。<a href="#指摘-1">指摘-1</a>)'), c2);
  const c = run(CHECK, d);
  if (c.status !== 3) assert.strictEqual(c.status, 0, c.stdout + c.stderr);
});

test('手順だけに番号があり、期待結果が番号を持たない行は、手順と期待結果の全文を 1 行に出し、外した項目の文も出る', () => {
  const d = rowsMd('steps-only', [c => { c[0] = 'TC-001'; c[8] = '1. 在庫の画面で、商品を選ぶ。 2. 引き当てのボタンを押す。'; c[9] = '「引き当てました」が出る。 外した項目: 引き当てたあとの在庫の数(設計書の矛盾。指摘-1)'; return c; }]);
  const card = html(d).split('<template id="単体-tc-001" class="tc">')[1].split('</template>')[0];
  assert.ok(card.includes('<td class="mono dim">1</td><td>1. 在庫の画面で、商品を選ぶ。 2. 引き当てのボタンを押す。</td><td>「引き当てました」が出る。<br><span class="off">外した項目</span> 引き当てたあとの在庫の数(設計書の矛盾。<a href="#指摘-1">指摘-1</a>)</td>'), card);
  assert.ok(!card.includes('この手順では見ない'), '期待結果の全文を出し、「この手順では見ない」の行にしない');
});

// 結果の 5 つの値の行と、突き合わせの表を持つ md。TC-003 と TC-004 は実行していない行、TC-003 だけが提案を持つ
const fill = (id, result, actual) => c => { c[0] = id; c[10] = result; c[11] = actual; c[12] = result ? '2026-12-16' : ''; c[13] = result ? '検査の担当' : ''; return c; };
const LIST = [fill('TC-001', '合格', '期待結果のとおり'), fill('TC-002', '不合格(アプリの不具合の候補)', 'エラーが出ない'), fill('TC-003', '保留(テストケースの修正の提案がある)', '実行していない(テストケースが画面の URL を決めていない)'), fill('TC-004', '保留(設計書への質問がある)', '期待結果のとおり'), fill('TC-005', '', '')];
const MATCH = '# 突き合わせ\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n| TC-003 | 画面: 一覧。 | 画面: 一覧(/a \\| /b)。 | <根拠の文> | |\n| TC-001 | 合格の行の元の文 | 案 | 根拠 | しない |\n\n## ほかの表\n\n| ID | 元の文 |\n|---|---|\n| TC-004 | 別の表の文 |\n';
const listDir = (name, matchPath) => {
  const d = rowsMd(name, LIST);
  const p = path.join(d, 'テストケース-単体.md');
  const mp = matchPath === undefined ? path.join(d, '突き合わせ.md') : matchPath;
  if (matchPath === undefined) fs.writeFileSync(mp, MATCH);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('- テスト環境:', '- テスト環境: 検証用の環境\n' + (mp === null ? '' : '- 突き合わせの表: ' + mp)));
  assert.strictEqual(run(RENDER, d).status, 0);
  return d;
};
const detailOf = (h, id) => h.split('<template id="単体-' + id + '" class="tc">')[1].split('</template>')[0];

test('一覧の上に、件数、割合、消化率、合格率、数え方の文と、絞り込みのボタンを出し、表は 5 列で、実行していない行に印を付ける', () => {
  const h = html(listDir('list'));
  const part = h.split('id="cases-単体"')[1].split('<template')[0];
  const box = (label, num) => '<div class="lbl">' + label + '</div><div class="num">' + num;
  for (const x of [box('全件', '5 '), box('合格', '1 '), box('不合格', '1 '), box('保留', '2 '), box('実行前', '1 '), box('消化率', '40%'), box('合格率', '50%'), '全件の 40%。うち実行していない 1 件', '数え方:', '<th>ID</th><th>確かめること</th><th>結果</th><th>実施日</th><th>実施者</th>']) assert.ok(part.includes(x), x);
  for (const f of ['すべて 5', '合格 1', '不合格 1', '保留 2', '実行前 1']) assert.ok(part.includes('>' + f + '</button>'), f);
  // 一覧の結果の欄は札だけにし、「実行していない」の印は詳しい中身に出す。
  assert.strictEqual(part.split('<span class="notrun">実行していない</span>').length - 1, 0);
  assert.strictEqual(h.split('<span class="notrun">実行していない</span>').length - 1, 1);
  assert.strictEqual((part.match(/<tr class="tc-row"/g) || []).length, 5);
});

test('合格と不合格が 0 件のとき、合格率は「—」で出る', () => {
  const h = html(rowsMd('list-zero', [fill('TC-001', '', '')]));
  assert.ok(h.includes('<div class="lbl">合格率</div><div class="num">—</div>'));
  assert.ok(h.includes('<div class="lbl">消化率</div><div class="num">0%</div>'));
});

test('モーダルの頭は結果によらず同じ並びで、保留だけが理由と提案を持つ', () => {
  const h = html(listDir('modal'));
  const heads = ['tc-001', 'tc-002', 'tc-003', 'tc-004', 'tc-005'].map(id => [...detailOf(h, id).split('</header>')[0].matchAll(/<dt>([^<]+)<\/dt>/g)].map(m => m[1]).join('|'));
  assert.deepStrictEqual(heads, Array(5).fill('対象|結果|実施日|実施者|実施した環境'));
  assert.ok(detailOf(h, 'tc-005').includes('<dt>実施した環境</dt><dd>検証用の環境</dd>'));
  const c3 = detailOf(h, 'tc-003');
  for (const x of ['保留の理由', 'テストケースの修正の提案がある', '<dt>元の文</dt><dd>画面: 一覧。</dd>', '<dd>画面: 一覧(/a | /b)。</dd>', '<dd>&lt;根拠の文&gt;</dd>', '<dt>承認</dt><dd>—</dd>']) assert.ok(c3.includes(x), x);
  assert.ok(c3.indexOf('</header>') < c3.indexOf('保留の理由') && c3.indexOf('保留の理由') < c3.indexOf('<dt>前提条件</dt>'), '保留の理由は頭のすぐ下');
  assert.ok(detailOf(h, 'tc-004').includes('<h3>テストケースの修正の提案</h3><p>なし</p>'), '見出しの違う表は読まない');
  assert.ok(!detailOf(h, 'tc-001').includes('テストケースの修正の提案'), '合格の行は提案を出さない');
});

test('モーダルは、頭、保留の理由、前提条件と手順、実際の結果、証跡、詳しい記録の順に並ぶ', () => {
  const t = detailOf(html(listDir('modal-order')), 'tc-003');
  const at = ['</header>', '保留の理由', '<dt>前提条件</dt>', '<h3>手順と期待結果</h3>', '<dt>実際の結果</dt>', '<dt>証跡と不具合の番号</dt>', '<summary>詳しい記録</summary>'].map(s => t.indexOf(s));
  assert.ok(at.every(i => i >= 0), String(at));
  assert.deepStrictEqual(at, at.slice().sort((a, b) => a - b), String(at));
  assert.ok(!detailOf(html(listDir('modal-order')), 'tc-001').includes('保留の理由'), '保留でないときは、理由の欄を出さない');
});

test('実際の結果と証跡は、ファイルの場所を詳しい記録の 1 行ずつのコードに抜き、バッククォートをコードの見た目にし、提案の文を出さず、1 文ずつ行にし、環境が空なら「記録なし」と出す', () => {
  const d = rowsMd('human', [c => { fill('TC-001', '不合格(アプリの不具合の候補)', '画面が `loading` のまま止まった。work/results/all-1/report.json を見た。trace.md:61 に応答がない。')(c); c[14] = 'テストケースの修正の提案(cases/結合/突き合わせ.md の表「テストケースの修正の提案」)。アプリの不具合の候補。`work/results/all-1/report.json`'; return c; }]);
  const t = detailOf(html(d), 'tc-001');
  const actual = t.split('<dt>実際の結果</dt>')[1].split('</dl>')[0], evidence = t.split('<dt>証跡と不具合の番号</dt>')[1].split('</dl>')[0], more = t.split('<summary>詳しい記録</summary>')[1];
  assert.ok(actual.includes('<code class="so-code">loading</code>') && !actual.includes('`'), 'バッククォートで囲まれた字は、コードの見た目で出す');
  assert.ok(!/report\.json|trace\.md|work\//.test(actual + evidence), '文の中にファイルの場所を残さない');
  assert.ok(actual.includes('<span class="sent">画面が <code') && actual.includes('<span class="sent">応答がない。</span>'), '1 文ずつの行にする');
  assert.ok(!evidence.includes('テストケースの修正の提案') && evidence.includes('アプリの不具合の候補。'), '提案の文を出さず、ほかの文は出す');
  assert.deepStrictEqual([...more.matchAll(/<li><code class="so-code">([^<]+)<\/code><\/li>/g)].map(m => m[1]), ['work/results/all-1/report.json', 'trace.md:61'], '場所は、重ねずに 1 行に 1 つ');
  assert.ok(t.split('</header>')[0].includes('<dt>実施した環境</dt><dd>記録なし</dd>'));
});

test('一覧の結果の札と実施日と実施者は、改行しない', () => {
  const h = html(listDir('nowrap'));
  assert.ok(/\.pill\{white-space:nowrap\}/.test(h) && !/\.pill,\.mono[^{]*\{white-space:normal\}/.test(h), '札は改行しない');
  const row = h.split('<tr class="tc-row"')[1].split('</tr>')[0];
  for (const c of ['c-res', 'c-date', 'c-tester']) assert.ok(row.includes('class="nw ' + c + '"'), c);
  assert.ok(/\.tcl td\.c-res\{min-width:[\d.]+em\}/.test(h) && /\.tcl td\.c-date\{min-width:[\d.]+em\}/.test(h));
});

test('突き合わせの表の行がないときと、ファイルがないときは、提案が「なし」になる', () => {
  for (const [name, p] of [['no-line', null], ['no-file', path.join(root, '存在しない.md')]]) {
    assert.ok(detailOf(html(listDir(name, p)), 'tc-003').includes('<h3>テストケースの修正の提案</h3><p>なし</p>'), name);
  }
});

test('ブラウザで、行を押すとモーダルが開き、絞り込み中の前と次、閉じるボタン、Esc、外を押すこと、URL の # が動く', () => {
  const d = listDir('browser');
  const probe = `let pw;try{pw=require('playwright')}catch(e){process.exit(3)}
  const assert=require('assert');(async()=>{const b=await pw.chromium.launch();const p=await b.newPage({viewport:{width:1280,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
  const url='file://'+process.argv[1];const hash=()=>p.evaluate(()=>decodeURIComponent(location.hash));const open=()=>p.evaluate(()=>document.getElementById('tcdlg').open);
  const id=()=>p.textContent('#mbody h2 .mono');const vis=()=>p.locator('#cases-単体 .tc-row:visible').count();const settle=()=>p.waitForTimeout(100);
  await p.goto(url+'#cases-単体');assert.strictEqual(await open(),false);
  await p.click('#cases-単体 .fbtn[data-f="保留"]');assert.strictEqual(await vis(),2);assert.strictEqual(await p.textContent('#cases-単体 .shown'),'2');
  await p.click('#cases-単体 .tc-row:visible >> nth=0 >> td.ck');await settle();assert.strictEqual(await open(),true);assert.strictEqual(await hash(),'#TC-003');assert.strictEqual(await p.isDisabled('#mprev'),true);
  await p.click('#mnext');assert.strictEqual(await id(),'TC-004');assert.strictEqual(await hash(),'#TC-004');assert.strictEqual(await p.isDisabled('#mnext'),true);
  await p.click('#mprev');assert.strictEqual(await id(),'TC-003');
  await p.click('#mclose');await settle();assert.strictEqual(await open(),false);assert.strictEqual(await hash(),'#cases-単体');assert.strictEqual(await vis(),2);
  await p.click('#cases-単体 .tc-row:visible >> nth=1 >> a');await settle();assert.strictEqual(await open(),true);await p.keyboard.press('Escape');await settle();assert.strictEqual(await open(),false);assert.strictEqual(await hash(),'#cases-単体');
  await p.click('#cases-単体 .tc-row:visible >> nth=1 >> td.ck');await settle();await p.mouse.click(5,5);await settle();assert.strictEqual(await open(),false);
  await p.click('#cases-単体 .fbtn[data-f="すべて"]');assert.strictEqual(await vis(),5);
  await p.goto('about:blank');await p.goto(url+'#TC-002');await settle();assert.strictEqual(await open(),true);assert.strictEqual(await id(),'TC-002');assert.strictEqual(await hash(),'#TC-002');
  await p.evaluate(()=>{location.hash='findings'});await settle();assert.strictEqual(await open(),false);assert.strictEqual(await hash(),'#findings');
  assert.deepStrictEqual(errs,[]);await b.close()})().catch(e=>{console.error(e.stack);process.exit(1)});`;
  const r = spawnSync(process.execPath, ['-e', probe, path.join(d, 'テスト仕様書.html')], { encoding: 'utf8' });
  if (r.status === 3) { console.log('  (Playwright がないので、ブラウザでの操作の確かめを飛ばした)'); return; }
  assert.strictEqual(r.status, 0, r.stderr);
  const c = run(CHECK, d);
  if (c.status !== 3) assert.strictEqual(c.status, 0, c.stdout + c.stderr);
});

test('長い値を持つ提案のモーダルも、幅 375px と 1280px で崩れない', () => {
  const d = listDir('long-prop');
  const long = 'あ'.repeat(400) + ' ' + 'x'.repeat(400);
  fs.writeFileSync(path.join(d, '突き合わせ.md'), MATCH.replace('画面: 一覧。', long).replace('<根拠の文>', long));
  assert.strictEqual(run(RENDER, d).status, 0);
  const c = run(CHECK, d);
  if (c.status !== 3) assert.strictEqual(c.status, 0, c.stdout + c.stderr);
});

test('ID が 2 つの工程で同じとき、URL の # は工程の名前を前に付ける', () => {
  const h = html(ex);
  assert.ok(h.includes("length>1?c.s+'-'+c.id:c.id;}"));
});

console.log(n + ' 件が成功');
