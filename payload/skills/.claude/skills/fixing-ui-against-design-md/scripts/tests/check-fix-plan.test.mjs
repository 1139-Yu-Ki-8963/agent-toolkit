#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 check-fix-plan が、直しの案の JSON の形、status と reason の選択肢、直しの組の json があるか、fixes の番号が直しの組の numbers にあるか、選んだ指摘との番号の食い違いを見分け、まとめた組の前の文、同じイベントの処理、タグと括弧のつり合い、書くだけの名前、JavaScript の構文と宣言の届き方、finally に重なる呼び出し、2 件以上の指摘の直しで入れ子になる囲みで直しの組の書き直しを求め、査読のあとに中身を変えた番号と、ほかの番号にまとめた囲みと後始末の変更を認め、合格は 0、外れは 1、呼び出しの誤りと読めないファイルは 2、書き直しは 5 で終わり、1 と 2 と 5 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/e2eを動かす.json の行 check-fix-plan と 直しの案/ の決まりと make-fix-review.mjs(査読の前の中身の値を作る editKey)と、.tools/node_modules の ajv、ajv-formats、ajv-keywords、ajv-skip.mjs、.tools/node_modules の acorn と eslint-scope
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { editKey } from '../make-fix-review.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-fix-plan-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 例(login 画面): 1 と 3 を login.tsx で直し、12 は画面のファイルを決められず、4 は直さない
const make = (plan, sel) => {
  const d = fs.mkdtempSync(path.join(tmp, 'work-'));
  const edits = path.join(d, '直しの組-1.json');
  fs.writeFileSync(edits, JSON.stringify([{ numbers: [1], quote: 'a', occurrence: 1, before: 'a', after: 'b' }, { numbers: [3], quote: 'c', occurrence: 1, before: 'c', after: 'd' }]));
  const p = plan ?? {
    folder: '/work/ui-check-results/my-app/2026-12-04-1030', project: '/work/my-app',
    files: [{ path: '/work/my-app/src/pages/login.tsx', file: 'src/pages/login.tsx', guessed: false, status: '書く', edits, fixes: [{ number: 1, line: 42, change: '本文の文字の色を colors.text にした' }, { number: 3, line: 58, change: 'ボタンの角の丸みを rounded.md にした' }] }],
    unresolved: [{ number: 12, url: 'http://localhost:3000/login', width: [375], where: '右下のボタン', guessed_file: 'なし', reason: 'file が空' }],
    skip: [4], no_recommended: [],
    skip_rows: [{ number: 4, rule: 'Accessibility-03', reason: '独自のフォーカスの表示を持つため' }],
  };
  fs.writeFileSync(path.join(d, '直しの案.json'), typeof p === 'string' ? p : JSON.stringify(p));
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify(sel ?? { fix: [1, 3, 12], skip: [{ number: 4, reason: '独自のフォーカスの表示を持つため' }], plans: {} }));
  return d;
};
const run = (...a) => spawnSync(process.execPath, [script, 'check-fix-plan', ...a], { encoding: 'utf8' });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('正しい直しの案は 0 で、「合格: 」の 1 行を出す', { skip: AJV_SKIP }, () => {
  const r = run(make());
  assert.equal(r.status, 0, r.stderr);
  // 合格の行の 4 つの件数が、直しの案の件数と同じことを見る
  assert.match(r.stdout, /^合格: 画面のファイル 1 件、直す指摘 3 件\(決められない 1 件\)、直さない指摘 1 件/);
});

// 変更の組: 見出しの寄せの CSS を消し、HTML の見出しにクラスを付ける(2 つのファイルにまたがる 1 つの直し)
const makeSet = ({ editsCss, editsHtml, unresolved = [], fixesHtml = true, looks = { 7: '見出しの文字は中央寄せのまま' } }) => {
  const d = fs.mkdtempSync(path.join(tmp, 'set-'));
  const css = path.join(d, 'style.css');
  const html = path.join(d, 'index.html');
  fs.writeFileSync(css, '.title { text-align: center; }\n.lead { color: red; }\n');
  fs.writeFileSync(html, '<h1>題名</h1>\n');
  const eCss = path.join(d, '直しの組-1.json');
  const eHtml = path.join(d, '直しの組-2.json');
  fs.writeFileSync(eCss, JSON.stringify(editsCss ?? [{ numbers: [7], quote: '.title { text-align: center; }', occurrence: 1, before: '.title { text-align: center; }', after: '' }]));
  fs.writeFileSync(eHtml, JSON.stringify(editsHtml ?? [{ numbers: [7], quote: '<h1>', occurrence: 1, before: '<h1>', after: '<h1 class="x-center">' }]));
  const files = [
    { path: css, file: 'style.css', guessed: false, status: '書く', edits: eCss, fixes: [{ number: 7, line: 1, change: '見出しの寄せの指定を消した' }] },
    ...(fixesHtml === 'none' ? [] : [{ path: html, file: 'index.html', guessed: false, status: '書く', edits: eHtml, fixes: fixesHtml ? [{ number: 7, line: 1, change: '見出しにクラスを付けた' }] : [{ number: 8, line: 1, change: 'x' }] }]),
  ];
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify({ folder: '/r', project: d, files, unresolved, skip: [], no_recommended: [], skip_rows: [], looks }));
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [7], skip: [], plans: {}, changes: { 7: [{ file: 'index.html', before: '<h1>', occurrence: 1, after: '<h1 class="x-center">' }] }, looks: { 7: '見出しの文字は中央寄せのまま' } }));
  return d;
};

test('変更の組のすべての変更が、2 つのファイルの直しの組に同じ番号で書かれていれば 0(番号が 2 つのファイルの fixes に入る)', { skip: AJV_SKIP }, () => {
  const r = run(makeSet({}));
  assert.equal(r.status, 0, r.stderr);
});

test('変更の組の 2 件目からの変更が、直しの組にないと 1 で、その変更の file と直す前の文を出す', { skip: AJV_SKIP }, () => {
  const r = run(makeSet({ fixesHtml: 'none' }));
  assert.equal(r.status, 1);
  // 外れの行が、番号と、書かれていない変更のファイルと前の文を持つことを見る
  assert.match(r.stderr, /^番号 7: 変更の組の index\.html の変更\(直す前「<h1>」\)が、files の直しの組に書かれていない/m);
  // after が違う書き方の変更も、書かれていないとする。
  const r2 = run(makeSet({ editsHtml: [{ numbers: [7], quote: '<h1>', occurrence: 1, before: '<h1>', after: '<h1 class="center">' }] }));
  assert.equal(r2.status, 1);
  // 消した変更のファイルが、外れの行に出ることを見る
  assert.match(r2.stderr, /変更の組の index\.html の変更/);
});

test('直しの組の番号が、そのファイルの fixes にないと 1', { skip: AJV_SKIP }, () => {
  const r = run(makeSet({ fixesHtml: false }));
  assert.equal(r.status, 1);
  // 外れの行が、fixes にない番号を持つことを見る
  assert.match(r.stderr, /番号 7 が、そのファイルの fixes にない/);
});

test('変更の組を書けない指摘は、どのファイルの直しの組にも入れずに unresolved に入れる(片方のファイルだけ書いた状態は 1)', { skip: AJV_SKIP }, () => {
  const half = makeSet({ unresolved: [{ number: 7, url: '', width: [], where: 'style.css:1', guessed_file: 'なし', reason: '直す前の文も直した後の文もファイルにない' }], fixesHtml: 'none' });
  const r = run(half);
  assert.equal(r.status, 1);
  // 書けないとした番号が直しの組に残ることを、番号つきで出すことを見る
  assert.match(r.stderr, /番号 7 は unresolved に入っているのに、直しの組の json .* に書いてある/);
  // 番号が入った回数を、fixes と unresolved で分けて出すことを見る
  assert.match(r.stderr, /files の fixes\(1 回\)と unresolved\(1 回\)/);
});

test('直したあとの見た目が、直しの案の looks にないか、選んだ指摘の looks と違うと 1', { skip: AJV_SKIP }, () => {
  const r = run(makeSet({ looks: {} }));
  assert.equal(r.status, 1);
  // 外れの行が、looks の番号から始まることを見る
  assert.match(r.stderr, /^looks\.7: 直したあとの見た目が/m);
  assert.equal(run(makeSet({ looks: { 7: '別の見た目' } })).status, 1);
});

test('指摘の行の範囲の中に、直さない同じ文が残るときは、残る箇所を出して 残った箇所.json に書く', { skip: AJV_SKIP }, () => {
  const d = make();
  const page = path.join(d, 'save.js');
  // 失敗のときと成功のときに、同じ 1 行がある関数。
  fs.writeFileSync(page, 'function save() {\r\n  post().fail(function () {\r\n    hideLoading(document.body);\r\n  });\r\n  done();\r\n  hideLoading(document.body);\r\n}\r\n');
  const edit = (occurrence) => ({ numbers: [1], quote: 'hideLoading(document.body);', occurrence, before: 'hideLoading(document.body);', after: "hideLoading('#main_form');" });
  const plan = (edits) => { const e = path.join(d, 'e.json'); fs.writeFileSync(e, JSON.stringify(edits)); fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify({ folder: '/r', project: d, files: [{ path: page, file: 'save.js', guessed: false, status: '書く', edits: e, fixes: [{ number: 1, line: 3, change: 'x' }] }], unresolved: [], skip: [], no_recommended: [], skip_rows: [] })); };
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [1], skip: [], plans: {}, places: { 1: { line: 3, line_end: 6, before: 'hideLoading(document.body);' } } }));
  plan([edit(1)]);
  let r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('残る箇所: 指摘 1 の範囲(3〜6 行目)の save.js の 6 行目'), r.stdout);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, '残った箇所.json'), 'utf8')).map((x) => x.rest), [[6]]);
  plan([edit(1), edit(2)]);
  r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('残る箇所'), r.stdout);
});

test('related_rules で同じ番号を 2 回持つ skip も、選んだ指摘の直さない番号と同じとみなす', { skip: AJV_SKIP }, () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.skip = [4, 4]; p.skip_rows.push({ ...p.skip_rows[0], rule: 'Colors-02' });
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
});

test('直しの組の形の外れは 1 で、組の何件目のどの欄かと、直し方を出す', { skip: AJV_SKIP }, () => {
  const d = make();
  fs.writeFileSync(path.join(d, '直しの組-1.json'), JSON.stringify([{ numbers: [1], quote: 'a', occurrence: 0, before: 'a', after: 'b' }, { numbers: [3], kind: 'insert', after: 'd' }]));
  const r = run(d);
  assert.equal(r.status, 1);
  // 外れの行が、直しの組のパス、組の何件目、欄、直し方をこの順に持つことを見る
  assert.match(r.stderr, /^files\[0\]\.edits: 直しの組の json .+直しの組-1\.json の \[0\]\.occurrence: .+直し方: /m);
  // 追加する組の欠けた欄が、2 件目の欄として出ることを見る
  assert.match(r.stderr, /^files\[0\]\.edits: 直しの組の json .+ の \[1\]\.insert_after: 必須の欄がない。直し方: 欄を足す$/m);
  twoLines(r);
});

test('step 3-1 が書いた 選んだ指摘.json の形の外れは、直しの案の外れと分けて 2 で、step 3-1 へ戻す', { skip: AJV_SKIP }, () => {
  const r = run(make(null, { fix: [1, 3, 12], skip: [4], plans: {} }));
  assert.equal(r.status, 2);
  // 理由が選んだ指摘.json の形の外れで、戻る先が step 3-1 であることを見る
  assert.match(r.stderr, /^理由: .+選んだ指摘\.json の中身が、形のファイル 選んだ指摘\.schema\.json に合わない.*\nユーザーが次にすること: step 3-1 から/m);
});

test('skip、no_recommended、skip_rows の欄がない直しの案は 1', { skip: AJV_SKIP }, () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  delete p.skip; delete p.no_recommended; delete p.skip_rows;
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 1);
  // 外れの行が、抜けた欄の名前から始まることを見る
  for (const k of ['skip', 'no_recommended', 'skip_rows']) assert.match(r.stderr, new RegExp(`^${k}: 欄「${k}」がない`, 'm'));
});

test('status と reason が選択肢の外、edits のファイルがない、change が空は 1', { skip: AJV_SKIP }, () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.files[0].status = '書いた'; p.files[0].edits = path.join(d, 'none.json'); p.files[0].fixes[0].change = '';
  p.unresolved[0].reason = 'わからない';
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 1);
  // 外れの行が、欄の場所から始まることを見る(次の 3 行も同じ)
  assert.match(r.stderr, /^files\[0\]\.status: /m);
  // ない直しの組のパスを、外れの行が持つことを見る
  assert.match(r.stderr, /^files\[0\]\.edits: 直しの組の json .+ がない/m);
  // fixes の中の欄の場所を見る
  assert.match(r.stderr, /^files\[0\]\.fixes\[0\]\.change: /m);
  // unresolved の中の欄の場所を見る
  assert.match(r.stderr, /^unresolved\[0\]\.reason: /m);
  twoLines(r);
});

test('選んだ指摘の直す番号が抜けたか 2 回あるか、ほかの番号があるときは 1', { skip: AJV_SKIP }, () => {
  const r = run(make(null, { fix: [1, 3, 12, 5], skip: [{ number: 4, reason: '' }], plans: {} }));
  assert.equal(r.status, 1);
  // どちらにも入っていない番号の、入った回数を見る
  assert.match(r.stderr, /^番号 5: 選んだ指摘の直す番号が、files の fixes\(0 回\)と unresolved\(0 回\)に入った回数が決まりと違う/m);
  const r2 = run(make(null, { fix: [1], skip: [{ number: 4, reason: '' }], plans: {} }));
  assert.equal(r2.status, 1);
  // 選んでいない番号が、番号から始まる行で出ることを見る
  assert.match(r2.stderr, /^番号 3: 選んだ指摘の直す番号にない番号/m);
});

test('skip と no_recommended が選んだ指摘と違うか、直さない番号の行がないときは 1', { skip: AJV_SKIP }, () => {
  const r = run(make(null, { fix: [1, 3, 12], skip: [{ number: 4, reason: '' }, { number: 7, reason: '' }], plans: {}, no_recommended: [3] }));
  assert.equal(r.status, 1);
  // 選んだ指摘と違う欄ごとに行が出ることを見る(次の 2 行も同じ)
  assert.match(r.stderr, /^skip: /m);
  // no_recommended の行を見る
  assert.match(r.stderr, /^no_recommended: /m);
  // skip_rows の行が、足りない番号を持つことを見る
  assert.match(r.stderr, /^skip_rows: 直さない番号 7 の行がない/m);
});

test('skip_rows の件が、規則か理由を持たないときは 1', { skip: AJV_SKIP }, () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.skip_rows[0].rule = '';
  p.skip_rows[0].reason = '';
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 1);
  // 空の rule の場所を見る
  assert.match(r.stderr, /^skip_rows\[0\]\.rule: /m);
  // 空の reason の場所を見る
  assert.match(r.stderr, /^skip_rows\[0\].reason: /m);
});

test('欄が配列でないときは 1', { skip: AJV_SKIP }, () => {
  const r = run(make({ folder: '/a', project: '/b', files: {}, unresolved: [], skip: [], no_recommended: [], skip_rows: null }, { fix: [], skip: [], plans: {} }));
  assert.equal(r.status, 1);
  // 配列でない欄の名前から始まる行を見る(次の行も同じ)
  assert.match(r.stderr, /^files: 値の型が array でない/m);
  // skip_rows の行を見る
  assert.match(r.stderr, /^skip_rows: 値の型が array でない/m);
});

test('JSON として読めない直しの案と、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const r = run(make('{'));
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run();
  assert.equal(r2.status, 2);
  twoLines(r2);
});

// 直しを当てる画面のファイルと、直しの組と、直す前の文を持つケースを作る(例は架空の login 画面)
const build = ({ name, content, edits, numbers, befores = {}, plan = {} }) => {
  const d = fs.mkdtempSync(path.join(tmp, 'case-'));
  const page = path.join(d, name);
  fs.writeFileSync(page, content);
  const e = path.join(d, '直しの組-1.json');
  fs.writeFileSync(e, JSON.stringify(edits));
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify({ folder: '/r', project: d, files: [{ path: page, file: name, guessed: false, status: '書く', edits: e, fixes: numbers.map((n) => ({ number: n, line: 2, change: '変えた' })) }], unresolved: [], skip: [], no_recommended: [], skip_rows: [], ...plan }));
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: numbers, skip: [], plans: {} }));
  fs.writeFileSync(path.join(d, '直す前の文.json'), JSON.stringify(befores));
  return d;
};
const HTML = '<form>\n  <button class="btn" onclick="go()">送信</button>\n  <a href="#" class="link">戻る</a>\n</form>\n';
const BTN = '<button class="btn" onclick="go()">送信</button>';
const LINK = '<a href="#" class="link">戻る</a>';

test('fixes の番号が、直しの組のどの numbers にもないときは 1', { skip: AJV_SKIP }, () => {
  const d = build({ name: 'login.html', content: HTML, numbers: [1, 7], edits: [{ numbers: [1], quote: BTN, occurrence: 1, before: BTN, after: BTN.replace('btn', 'btn2') }] });
  const r = run(d);
  assert.equal(r.status, 1);
  // 外れの行が、番号の場所と、直しの組のパスを持つことを見る
  assert.match(r.stderr, /^files\[0\]\.fixes\[1\]\.number: 番号 7 が、直しの組の json .+ のどの組の numbers にもない/m);
});

test('まとめた組の前の文が、指摘の直す前の文を含まないときは 5 で、広げると 0', { skip: AJV_SKIP }, () => {
  const befores = { 1: { line: 2, before: BTN }, 2: { line: 3, before: LINK } };
  const short = { numbers: [1, 2], quote: BTN, occurrence: 1, before: `${BTN}\n  <a href="#" class="link">`, after: `${BTN}\n  <a href="#" class="link2">` };
  let r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], befores, edits: [short] }));
  assert.equal(r.status, 5);
  // まとめ直す行が、組の何件目、番号、行の範囲と、含まない前の文を持つことを見る
  assert.match(r.stderr, /^まとめ直す: .+ の 1 件目\(番号 1、2、2〜3 行目\)の前の文が、指摘 2 の直す前の文「<a href="#" class="link">戻る<\/a>」を含まない\(直し方: /m);
  twoLines(r);
  const wide = { ...short, before: `${BTN}\n  ${LINK}`, after: `${BTN}\n  ${LINK.replace('link', 'link2')}` };
  r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], befores, edits: [wide] }));
  assert.equal(r.status, 0, r.stderr);
});

test('前の文の行の範囲の外にある番号を追加しただけの組は、外れにしない', { skip: AJV_SKIP }, () => {
  const befores = { 1: { line: 2, before: BTN }, 2: { line: 30, before: 'ずっと下の行にある別の文' } };
  const r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], befores, edits: [{ numbers: [1, 2], quote: BTN, occurrence: 1, before: BTN, after: BTN.replace('btn', 'btn2') }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('同じイベントの処理を 2 か所以上に持ち、前の文より多いときは 5。新しく 1 か所に追加するのは 0', { skip: AJV_SKIP }, () => {
  const twice = { numbers: [1, 2], quote: BTN, occurrence: 1, before: BTN, after: '<button class="btn" onclick="go()" onclick="go()">送信</button>' };
  let r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], edits: [twice] }));
  assert.equal(r.status, 5);
  // まとめ直す行が、重なるイベントの処理と、その数を持つことを見る
  assert.match(r.stderr, /^まとめ直す: .+の後の文が、同じイベントの処理 onclick="go\(\)" を 2 か所に持つ/m);
  const plain = '<button class="btn">送信</button>';
  r = run(build({ name: 'plain.html', content: HTML.replace(BTN, plain), numbers: [1, 2], edits: [{ numbers: [1, 2], quote: plain, occurrence: 1, before: plain, after: BTN }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('HTML のタグの開きと閉じのつり合いが変わるときは 5。前の文の断片が残るときも 5', { skip: AJV_SKIP }, () => {
  const page = '<div class="old">本文</div>\n';
  let r = run(build({ name: 'a.html', content: page, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">', after: '<section class="new">' }] }));
  assert.equal(r.status, 5);
  // 書き直す行が、タグの名前と、直す前と後の差を持つことを見る
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、a\.html のタグの開きと閉じのつり合いが変わる: div\(前 0、後 -1\)/m);
  twoLines(r);
  r = run(build({ name: 'b.html', content: page, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">本', after: '<div class="new">本文</div>' }] }));
  assert.equal(r.status, 5);
  r = run(build({ name: 'c.html', content: page, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">', after: '<div class="new">' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('一覧になかった拡張子(.erb、.php)でも、.html と同じにタグのつり合いを見て、テンプレートの区切りの中のタグは数えない', { skip: AJV_SKIP }, () => {
  const erb = '<div class="old"><%= "<div>" %>本文</div>\n';
  let r = run(build({ name: 'a.erb', content: erb, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">', after: '<section class="new">' }] }));
  assert.equal(r.status, 5);
  // テンプレートの拡張子でも、同じ行が出ることを見る
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、a\.erb のタグの開きと閉じのつり合いが変わる: div\(前 0、後 -1\)/m);
  r = run(build({ name: 'b.erb', content: erb, numbers: [1], edits: [{ numbers: [1], quote: '<%= "<div>" %>', occurrence: 1, before: '<%= "<div>" %>', after: '<%= "<p>" %>' }] }));
  assert.equal(r.status, 0, r.stderr);
  const php = '<div class="old"><?php echo "<span>" ?>本文</div>\n';
  r = run(build({ name: 'c.php', content: php, numbers: [1], edits: [{ numbers: [1], quote: '<?php echo "<span>" ?>', occurrence: 1, before: '<?php echo "<span>" ?>', after: '<?php echo "<span>" ?></span>' }] }));
  assert.equal(r.status, 5);
  // 別のタグの名前と差が出ることを見る
  assert.match(r.stderr, /c\.php のタグの開きと閉じのつり合いが変わる: span\(前 0、後 -1\)/m);
});

test('JavaScript の括弧のつり合いが変わるときは 5。try と finally で包む直しは 0', { skip: AJV_SKIP }, () => {
  const js = 'function save() {\n  post();\n  done();\n}\n';
  let r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();', after: 'try { post();' }] }));
  assert.equal(r.status, 5);
  // 書き直す行が、括弧の種類と、直す前と後の差を持つことを見る
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、save\.js の括弧の開きと閉じのつり合いが変わる: \{\}\(前 0、後 1\)/m);
  r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();\n  done();', after: 'try {\n    post();\n  } finally {\n    done();\n  }' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('直しが新しく持ち込んだ名前が、書くだけで読まれないときは 5', { skip: AJV_SKIP }, () => {
  const js = 'function save() {\n  post();\n}\n';
  let r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();', after: 'const unused = 1;\n  post();' }] }));
  assert.equal(r.status, 5);
  // 書き直す行が、読まれない名前と、直し方の 2 つの文を持つことを見る
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、save\.js で、直しが新しく持ち込んだ名前 unused を書く\(代入する\)だけで、一度も読まない\(直し方: 同じ印や値を、別の直しと同じ名前で書く。名前を宣言して使う\)/m);
  r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();', after: 'const used = 1;\n  post(used);' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('別の直しが読む名前 busy と違う名前 isBusy に代入するだけの直しは 5。busy に代入する直しは 0', { skip: AJV_SKIP }, () => {
  const js = 'function update() {\n  start();\n  finish();\n}\n';
  const first = { numbers: [1], quote: 'start();', occurrence: 1, before: 'start();', after: 'let busy = false;\n  if (busy) return;\n  start();' };
  const mk = (after) => build({ name: 'update.js', content: js, numbers: [1, 2], edits: [first, { numbers: [2], quote: 'finish();', occurrence: 1, before: 'finish();', after }] });
  let r = run(mk('finish();\n  isBusy = false;'));
  assert.equal(r.status, 5);
  // 書き直す行が、別の直しと違う名前を持つことを見る
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、update\.js で、直しが新しく持ち込んだ名前 isBusy を書く\(代入する\)だけで、一度も読まない/m);
  // ほかの直しが読む名前は、行に出ないことを見る
  assert.ok(!/名前 busy /.test(r.stderr), r.stderr);
  r = run(mk('finish();\n  busy = false;'));
  assert.equal(r.status, 0, r.stderr);
});

test('unresolved の reason「直した後の文がつり合いを崩す」を受け付ける', { skip: AJV_SKIP }, () => {
  const d = build({ name: 'a.html', content: '<p>x</p>\n', numbers: [], edits: [], plan: { files: [], unresolved: [{ number: 5, url: '', width: [], where: 'a.html:2', guessed_file: 'なし', reason: '直した後の文がつり合いを崩す' }] } });
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [5], skip: [], plans: {} }));
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
});

test('括弧の名前を取り違えない: ] だけが増える直しは [] の差を出し、() の差を出さない', { skip: AJV_SKIP }, () => {
  const js = 'const x = foo(arr[0]);\nlog(x);\n';
  const r = run(build({ name: 'a.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'foo(arr[0]);', occurrence: 1, before: 'const x = foo(arr[0]);', after: 'const x = foo(arr[0);' }] }));
  assert.equal(r.status, 5);
  // 増えた括弧の種類だけが、差とともに出ることを見る
  assert.match(r.stderr, /括弧の開きと閉じのつり合いが変わる: \[\]\(前 0、後 1\)/);
  // つり合う括弧の種類は、行に出ないことを見る
  assert.ok(!/変わる: \(\)/.test(r.stderr), r.stderr);
});

// 選んだ指摘の中身の 1 件。テストが書かない欄は、形のファイルに合う値で補う
const whole = (x) => ({ weight: '直す', file: 'index.html', line: 1, line_end: 1, quote: '', occurrence: 1, rule_id: 'Layout-30', rule_viewpoint: 'Layout-30: 規則', rule_quote: '規則', rule_line: 1, problem: '問題', fix_before: '', fix_after: '', fix_reason: '理由', decision_needed: false, kind: 'replace', other_changes: [], after_look: '', split: false, insert_after: '', fingerprint: `fileQuote/v1:${'0'.repeat(32)}`, status: '', needs_value: null, limit_basis: [], ...x });
// まとめた組: 番号 7 の変更と、同じ箇所を直す番号 8 を、1 つの置き換えの組にまとめる
const makeMerged = ({ name = 'index.html', content, change, edit, other = null }) => {
  const d = fs.mkdtempSync(path.join(tmp, 'merged-'));
  const page = path.join(d, name);
  fs.writeFileSync(page, content);
  const e = path.join(d, '直しの組-1.json');
  fs.writeFileSync(e, JSON.stringify([{ numbers: [7, 8], quote: edit.before, occurrence: 1, ...edit }]));
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify({ folder: '/r', project: d, files: [{ path: page, file: name, guessed: false, status: '書く', edits: e, fixes: [7, 8].map((n) => ({ number: n, line: 1, change: '変えた' })) }], unresolved: [], skip: [], no_recommended: [], skip_rows: [] }));
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [7, 8], skip: [], plans: {}, changes: { 7: [{ file: name, occurrence: 1, ...change }] } }));
  if (other) fs.writeFileSync(path.join(d, '選んだ指摘の中身.json'), JSON.stringify([whole({ number: 8, ...other })]));
  return d;
};
const merged = (change, edit, extra = {}) => run(makeMerged({ content: `<div>\n  ${edit.before}\n</div>\n`, change, edit, ...extra }));

test('まとめた組は、変更の before を含み、足す指定をすべて持てば 0、欠ければ 1', { skip: AJV_SKIP }, () => {
  const before = '<p class="a b">x</p>';
  const change = { before: 'class="a b"', after: 'class="a b c"' };
  const good = merged(change, { before, after: '<p class="a b c" id="p">x</p>' });
  assert.equal(good.status, 0, good.stderr);
  const bad = merged(change, { before, after: '<p class="a b" id="p">x</p>' });
  assert.equal(bad.status, 1);
  // 直し方が、まとめた組の書き方を示すことを見る
  assert.match(bad.stderr, /numbers に番号をまとめた組の before に変更の before を含め/);
});

test('ほかの番号が同じ名前の指定を足して組の after にあれば、値の違う指定は 0', { skip: AJV_SKIP }, () => {
  const edit = { before: '.a { margin: 0; }', after: '.a { margin: 0; color: blue; }' };
  const change = { before: '.a { margin: 0; }', after: '.a { margin: 0; color: red; }' };
  const r = merged(change, edit, { other: { fix_before: '.a { margin: 0; }', fix_after: ['.a { margin: 0; color: blue; }'] } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(merged(change, edit).status, 1);
});

test('変更が class の語だけの断片でも、属性ごと書いたまとめた組は 0', { skip: AJV_SKIP }, () => {
  for (const [change, edit, other] of [
    [{ before: 'text-gray-400', after: 'text-gray-700' }, { before: '<p className="text-gray-400 p-2">x</p>', after: '<p className="text-gray-700 p-4">x</p>' }, { fix_before: 'p-2', fix_after: 'p-4' }],
    [{ before: 'md:flex', after: 'md:grid' }, { before: '<p class="md:flex p-2">x</p>', after: '<p class="md:grid p-4">x</p>' }, { fix_before: 'p-2', fix_after: 'p-4' }],
  ]) {
    const r = merged(change, edit, { other });
    assert.equal(r.status, 0, `${change.after}: ${r.stderr}`);
  }
});

test('値が別のプロパティに付く、値の順が違う、並べ替えが抜けるまとめた組は 1', { skip: AJV_SKIP }, () => {
  const style = '.a { margin: 4px 0; }';
  assert.equal(merged({ before: style, after: '.a { margin: 4px 0; color: red; }' }, { before: style, after: '.a { margin: 4px 0; background: red; }' }).status, 1);
  assert.equal(merged({ before: style, after: '.a { margin: 0 8px; }' }, { before: style, after: '.a { margin: 8px 0; }' }).status, 1);
  assert.equal(merged({ before: 'class="a b"', after: 'class="b a"' }, { before: '<p class="a b">x</p>', after: '<p class="a b" id="p">x</p>' }).status, 1);
});

test('className、!important、style のオブジェクト、並べ替えとの併用の正しい直しは 0', { skip: AJV_SKIP }, () => {
  for (const [change, edit] of [
    [{ before: 'className="a"', after: 'className="a b"' }, { before: '<p className="a">x</p>', after: '<p className="b a" id="p">x</p>' }],
    [{ before: 'color: red;', after: 'color: red !important;' }, { before: '.a { color: red; }', after: '.a { color: red !important; margin: 0; }' }],
    [{ before: "style={{ color: 'red' }}", after: "style={{ color: 'blue' }}" }, { before: "<p style={{ color: 'red' }}>x</p>", after: "<p id=\"p\" style={{ color: 'blue' }}>x</p>" }],
    [{ before: 'class="a b"', after: 'class="b a"' }, { before: '<p class="a b">x</p>', after: '<p class="b a c">x</p>' }],
  ]) {
    const r = merged(change, edit);
    assert.equal(r.status, 0, `${change.after}: ${r.stderr}`);
  }
});

const limitRun = (before, after, name = 'index.html') => run(build({ name, content: `<div>\n${before}\n</div>\n`, numbers: [1], edits: [{ numbers: [1], quote: before, occurrence: 1, before, after }] }));

test('直しが新しく書く入力の上限は 5', { skip: AJV_SKIP }, () => {
  for (const [before, after, name] of [
    ['<input type="text">', '<input type="text" maxlength="20">'],
    ['<input\n  type="number"\n>', '<input\n  type="number"\n  min="1"\n>'],
    ['<input value={v} />', '<input value={v} max={100} />', 'a.jsx'],
    ['<TextField label="x" />', '<TextField label="x" inputProps={{ maxLength: 8 }} />', 'a.jsx'],
    ['<input type="text">', '<input type="text" pattern="[0-9]+">'],
  ]) {
    const r = limitRun(before, after, name);
    assert.equal(r.status, 5, `${after}: ${r.stderr}`);
    // 書き直す行が、4 つの属性のどれかと値を持つことを見る
    assert.match(r.stderr, /件目\(番号 1\)が、根拠のある値でも指定された値でもない (maxlength|min|max|pattern) .+ を書く/);
  }
});

test('前からある上限、上限でない書き方、書式の pattern は 0', { skip: AJV_SKIP }, () => {
  for (const [before, after, name] of [
    ['<input maxlength="10">', '<input maxlength="10" required>'],
    ['<input maxlength=10>', '<input maxlength=10 required />'],
    ['<p>x</p>', '<p data-max="3" style="max-width: 10px">x</p>'],
    ['<progress value="1"></progress>', '<progress value="1" max="10"></progress>'],
    ['<DatePicker />', '<DateFormat pattern="yyyy-MM-dd" />', 'a.jsx'],
  ]) {
    const r = limitRun(before, after, name);
    assert.equal(r.status, 0, `${after}: ${r.stderr}`);
  }
});

test('タグの属性の名前は、書くだけの名前に数えない', { skip: AJV_SKIP }, () => {
  const before = 'export const A = () => <input />;';
  const r = run(build({ name: 'a.jsx', content: `${before}\n`, numbers: [1], edits: [{ numbers: [1], quote: before, occurrence: 1, before, after: 'export const A = () => <input autoFocus={true} />;' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('理由「入力の上限の値は人が決める」の unresolved は、url が空で width が空でも 0', { skip: AJV_SKIP }, () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.unresolved[0] = { number: 12, url: '', width: [], where: 'src/a.html:3', guessed_file: 'なし', reason: '入力の上限の値は人が決める' };
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
});

// 画面のファイル(files は { 名前: { text, edits } })を直しの案にし、行 check-fix-plan を流す。found は選んだ指摘の中身、changes は 2 件目からの変更、first は 1 回目の査読の前の直しの組
const swap = (numbers, before, after) => ({ numbers, quote: before, occurrence: 1, before, after });
const flow = ({ files, found = [], changes, looks, planLooks = looks, first, unresolved = [], env = {} }) => {
  const d = fs.mkdtempSync(path.join(tmp, 'flow-'));
  const numbers = new Set(unresolved.map((u) => u.number));
  const list = Object.entries(files).map(([name, { text, edits }], i) => {
    fs.writeFileSync(path.join(d, name), text);
    const e = path.join(d, `直しの組-${i + 1}.json`);
    fs.writeFileSync(e, JSON.stringify(edits));
    const own = [...new Set(edits.flatMap((x) => x.numbers))];
    own.forEach((n) => numbers.add(n));
    return { path: path.join(d, name), file: name, guessed: false, status: '書く', edits: e, fixes: own.map((number) => ({ number, line: 1, change: '変えた' })) };
  });
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify({ folder: '/r', project: d, files: list, unresolved, skip: [], no_recommended: [], skip_rows: [], ...(planLooks ? { looks: planLooks } : {}) }));
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [...numbers], skip: [], plans: {}, ...(changes ? { changes } : {}), ...(looks ? { looks } : {}) }));
  fs.writeFileSync(path.join(d, '選んだ指摘の中身.json'), JSON.stringify(found.map(whole)));
  if (first !== undefined) {
    fs.mkdirSync(path.join(d, '査読'));
    fs.writeFileSync(path.join(d, '査読', '最初の直し.json'), typeof first === 'string' ? first : JSON.stringify({ files: Object.entries(first).map(([name, edits]) => ({ path: path.join(d, name), edits: edits.map((e) => ({ numbers: e.numbers, 中身: editKey(e) })) })) }));
  }
  const res = spawnSync(process.execPath, [script, 'check-fix-plan', d], { encoding: 'utf8', env: { ...process.env, ...env } });
  // 確かめ用の写しと直しの組の名前だけを探す
  assert.deepEqual(fs.readdirSync(d).filter((n) => /^(?:写し|囲みの確かめ)/.test(n)), [], '確かめ用のファイルが残る');
  return res;
};
const is = (res, status, m = '') => { assert.equal(res.status, status, `${m} ${res.stderr}`); return res; };
const redo = (res, re) => { is(res, 5); twoLines(res); assert.match(res.stderr, re); };

const SEND = 'function send() {\n  const lamp = light();\n  post();\n  dim(lamp);\n}\n';
test('JavaScript の宣言が、直しで参照に届かなくなると 5。参照も同じ囲みに入れると 0', { skip: AJV_SKIP }, () => {
  // 書き直す行が、届かなくなる名前と、直し方を持つことを見る
  for (const name of ['a.js', 'a.cjs', 'a.mjs']) redo(flow({ files: { [name]: { text: SEND, edits: [swap([1], 'const lamp = light();\n  post();', 'try {\n    const lamp = light();\n    post();\n  } catch (e) { note(e); }')] } } }), /^書き直す: .*lamp の宣言が.*届かなくなる\(直し方: /m);
  is(flow({ files: { 'a.js': { text: SEND, edits: [swap([1], 'const lamp = light();\n  post();\n  dim(lamp);', 'try {\n    const lamp = light();\n    post();\n    dim(lamp);\n  } catch (e) { note(e); }')] } } }), 0);
});

test('括弧の数が合っていても、JavaScript の構文として読めなくなると 5。直す前から読めないファイルは 0', { skip: AJV_SKIP }, () => {
  // 書き直す行が、構文の壊れを理由に持つことを見る
  redo(flow({ files: { 'a.js': { text: SEND, edits: [swap([1], 'post();', 'post(;);')] } } }), /^書き直す: .*構文として読めなくなる/m);
  is(flow({ files: { 'a.js': { text: `${SEND}wait(;);\n`, edits: [swap([1], 'post();', 'post(1);')] } } }), 0);
});

test('同じ呼び出しが try か catch の中と finally の両方にあると 5。finally だけなら 0', { skip: AJV_SKIP }, () => {
  const text = 'function send() {\n  try {\n    post();\n    unlock();\n  } catch (e) {\n    note(e);\n  }\n}\n';
  const before = 'unlock();\n  } catch (e) {\n    note(e);\n  }';
  // 書き直す行が、2 回実行される呼び出しを持つことを見る
  redo(flow({ files: { 'a.js': { text, edits: [swap([1], before, `${before} finally {\n    unlock();\n  }`)] } } }), /^書き直す: .*同じ呼び出し unlock\(\);.*2 回実行される/m);
  is(flow({ files: { 'a.js': { text, edits: [swap([1], before, '} catch (e) {\n    note(e);\n  } finally {\n    unlock();\n  }')] } } }), 0);
});

test('acorn か eslint-scope を読めないときは 127 で、形の外れと分ける。JavaScript でないファイルだけなら 0', { skip: AJV_SKIP }, () => {
  // 形の確かめが使う Ajv 一式だけがあり、acorn と eslint-scope がない前提ツールのフォルダ
  const tools = path.join(tmp, 'no-parsers');
  fs.mkdirSync(path.join(tools, 'node_modules'), { recursive: true });
  for (const name of ['ajv', 'ajv-formats', 'ajv-keywords']) fs.symlinkSync(path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '.tools', 'node_modules', name), path.join(tools, 'node_modules', name));
  const env = { SKILL_DATA_CHECK_TOOLS: tools };
  const r = is(flow({ files: { 'a.js': { text: SEND, edits: [swap([1], 'post();', 'post(1);')] } }, env }), 127);
  twoLines(r);
  // 理由が、形の外れでなく、構文の確かめを動かせないことを示すことを見る
  assert.match(r.stderr, /直しの構文の確かめを実行できない/);
  // 形の確かめが使う Ajv 一式もないときも、同じ終了コードで止まる
  twoLines(is(flow({ files: { 'a.css': { text: '.a { top: 0; }\n', edits: [swap([1], 'top: 0;', 'top: 1px;')] } }, env: { SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') } }), 127));
  is(flow({ files: { 'a.css': { text: '.a { top: 0; }\n', edits: [swap([1], 'top: 0;', 'top: 1px;')] } }, env }), 0);
});

const BOX = '<main>\n  <div id="outer">\n    <div id="inner">\n      <p>本文</p>\n    </div>\n  </div>\n  <section id="s1"><section id="s2"></section></section>\n</main>\n';
const OUT = '<div id="outer">', INN = '<div id="inner">';
// 開くタグの名前のすぐ後ろに、class を足す
const cls = (t, c = 'card') => t.replace(/^<(\w+) /, `<$1 class="${c}" `);
test('2 件以上の指摘の直しで同じ class の囲みが入れ子になると 5。1 件の指摘が作る入れ子と、違う class と、余白の class は 0', { skip: AJV_SKIP }, () => {
  const nest = (edits, name = 'a.html', text = BOX) => flow({ files: { [name]: { text, edits } } });
  // 書き直す行が、入れ子になる class の名前を持つことを見る
  redo(nest([swap([1], OUT, cls(OUT)), swap([2], INN, cls(INN))]), /^書き直す: .*同じ class の囲み card が入れ子になる/m);
  is(nest([swap([1], OUT, cls(OUT)), swap([1], INN, cls(INN))]), 0, '1 件の指摘');
  is(nest([swap([1], OUT, cls(OUT)), swap([1], INN, cls(INN)), swap([2], '<section id="s1">', cls('<section id="s1">'))]), 0, '1 件の指摘の入れ子と、離れた所のほかの指摘');
  is(nest([swap([1], OUT, cls(OUT)), swap([2], INN, cls(INN, 'panel'))]), 0, '違う class');
  is(nest([swap([1], OUT, cls(OUT, 'mt-10')), swap([2], INN, cls(INN, 'mt-10'))]), 0, '余白の class');
  const erb = '<div id="outer">\n  <%= box %>\n</div>\n';
  is(nest([swap([1], OUT, cls(OUT)), swap([2], '<%= box %>', '<%= \'<div class="card"></div>\' %>')], 'a.erb', erb), 0, 'テンプレートの区切りの中');
  // テンプレートの中でも、class の名前が出ることを見る
  redo(nest([swap([1], OUT, cls(OUT)), swap([2], '<%= box %>', '<div class="card"><%= box %></div>')], 'a.erb', erb), /card/);
});

test('HTML の文字列の中とタグの中の属性の名前は、書くだけの名前に数えない。代入だけの名前は 5', { skip: AJV_SKIP }, () => {
  const js = "var html = '<input class=\"a\">';\nput(html);\n";
  is(flow({ files: { 'a.js': { text: js, edits: [swap([1], 'class="a"', 'class="a" placeholder="数量"')] } } }), 0);
  // 書くだけの名前が出ることを見る
  redo(flow({ files: { 'a.js': { text: js, edits: [swap([1], 'put(html);', 'put(html);\nisBusy = true;')] } } }), /名前 isBusy を書く/);
  const tsx = 'export function A({ n }: P) {\n  if (n <MAX) {\n    post();\n  }\n  return <Field icon={<b>1</b>} className="a" />;\n}\n';
  is(flow({ files: { 'a.tsx': { text: tsx, edits: [swap([1], 'className="a"', 'className="a" placeholder="数量"')] } } }), 0);
  // 宣言だけの名前も、書くだけの名前として出ることを見る
  for (const add of ['isBusy = true;', 'const isBusy = true;']) redo(flow({ files: { 'a.tsx': { text: tsx, edits: [swap([1], 'post();', `${add}\n    post();`)] } } }), /名前 isBusy を書く/);
});

// 番号 3 は a.html と s.css の 2 か所を直す。s.css の直しを、査読のあとに書き直した
const HEAD = swap([3], '<h1 class="t">', '<h1 class="t center">');
const DROP = swap([3], 'text-align: center;', ''), TURN = swap([3], 'text-align: center;', 'text-align: start;');
const after3 = (over = {}) => flow({ files: { 'a.html': { text: '<h1 class="t">題</h1>\n<p id="a">b</p>\n', edits: [HEAD] }, 's.css': { text: '.t { text-align: center; }\n', edits: [TURN] } }, changes: { 3: [{ file: 's.css', before: 'text-align: center;', occurrence: 1, after: '' }] }, looks: { 3: '中央のまま' }, ...over });
test('査読のあとに中身を変えた番号は、案の変更と looks が違っても 0 で、番号の行を出す。変えていない番号と空の looks は 1', { skip: AJV_SKIP }, () => {
  is(after3(), 1, '最初の直し.json がない');
  is(after3({ first: { 'a.html': [HEAD], 's.css': [TURN] } }), 1, '1 回目と同じ');
  const first = { 'a.html': [HEAD], 's.css': [DROP] };
  // 書き直した番号だけの行が、標準出力に出ることを見る
  assert.match(is(after3({ first, planLooks: { 3: '左寄せになる' } }), 0).stdout, /^査読のあとに直しの組を書き直した指摘: 3$/m);
  // 空の looks の行が、番号の場所から始まることを見る
  assert.match(is(after3({ first, planLooks: { 3: ' ' } }), 1).stderr, /^looks\.3: /m);
  is(after3({ first: '{' }), 2, '読めない最初の直し.json');
});

test('同じ組に入るほかの番号の増減は、中身を変えたことに数えない', { skip: AJV_SKIP }, () => {
  const p8 = swap([8], '<p id="a">', '<p id="a" class="x">');
  const files = { 'a.html': { text: '<h1 class="t">題</h1>\n<p id="a">b</p>\n', edits: [{ ...HEAD, numbers: [3, 8] }] } };
  const r = is(flow({ files, first: { 'a.html': [HEAD, p8] } }), 0);
  // 増減のあった番号のうち、中身を変えた番号だけが出ることを見る
  assert.match(r.stdout, /^査読のあとに直しの組を書き直した指摘: 8$/m);
});

test('理由「査読で見つかった問題を直せない」の unresolved は 0 で、書き直した指摘の行に出さない。選択肢の外は 1', { skip: AJV_SKIP }, () => {
  const un = (reason) => [{ number: 8, url: '', width: [], where: 'a.html:2', guessed_file: 'なし', reason }];
  const files = { 'a.html': { text: '<h1 class="t">題</h1>\n', edits: [HEAD] } }, first = { 'a.html': [HEAD, swap([8], '題', '名')] };
  assert.ok(!is(flow({ files, first, unresolved: un('査読で見つかった問題を直せない') }), 0).stdout.includes('書き直した指摘'));
  // 外れの行が、選べる値の一覧(8 つ目まで)を持つことを見る
  assert.match(is(flow({ files, unresolved: un('直しにくい') }), 1).stderr, /^unresolved\[0\]\.reason: 値が \[.*"査読で見つかった問題を直せない"\] のどれでもない/m);
});

// 番号 7 と 8 が同じ class の囲みを足し、囲みは番号 8 の外側だけを書く
const item = (number, over) => ({ number, rule_id: 'Layout-30', weight: '直す', file: 'a.html', kind: 'replace', fix_before: '', fix_after: '', other_changes: [], ...over });
const wrapped = ({ first, inner8, c7 = [{ file: 'a.html', before: INN, occurrence: 1, after: cls(INN) }], numbers = [7, 8], outer = cls(OUT), c8, extra = [] } = {}) => flow({
  files: { 'a.html': { text: BOX, edits: [swap([7], '<p>本文</p>', '<p title="x">本文</p>'), swap(numbers, OUT, outer), ...extra] } },
  first,
  changes: { 7: c7, ...(c8 ? { 8: c8 } : {}) },
  found: [item(7, { fix_before: '<p>本文</p>', fix_after: '<p title="x">本文</p>' }), item(8, inner8 ?? { fix_before: OUT, fix_after: outer })],
});
test('囲みだけを足す変更は、同じ組のほかの番号が同じ class の囲みを足し、その番号の変更がすべて書かれていれば、なくても 0', { skip: AJV_SKIP }, () => {
  is(wrapped(), 0);
  is(wrapped({ c7: [{ file: 'a.html', before: INN, occurrence: 1, after: cls(INN).replace('>', ' role="group">') }] }), 1, 'ほかの属性も足す');
  is(wrapped({ c7: [{ file: 'a.html', before: '<p>本文</p>', occurrence: 1, after: '<div><p>本文</p></div>' }] }), 1, 'class のない囲み');
  is(wrapped({ outer: cls(OUT, 'panel') }), 1, '違う class');
  is(wrapped({ numbers: [8] }), 1, '同じ組に入らない');
  const c8 = [{ file: 'a.html', before: '<section id="s1">', occurrence: 1, after: '<section id="s1" hidden>' }];
  is(wrapped({ c8 }), 1, '番号 8 の変更が残る');
  is(wrapped({ c8, extra: [swap([8], c8[0].before, c8[0].after)] }), 0, '番号 8 の変更がすべてある');
  // 番号 8 の 1 件目が別の直しで、囲みは 2 件目からの変更にある
  const one = { fix_before: '<section id="s2">', fix_after: '<section id="s2" hidden>' }, rest = [{ file: 'a.html', before: OUT, occurrence: 1, after: cls(OUT) }];
  is(wrapped({ inner8: one, c8: rest }), 1, '番号 8 の 1 件目が残る');
  is(wrapped({ inner8: one, c8: rest, extra: [swap([8], one.fix_before, one.fix_after)] }), 0, '番号 8 の 1 件目もある');
  const first = { 'a.html': [swap([7], '<p>本文</p>', '<p title="x">本文</p>'), swap([7, 8], OUT, cls(OUT)), swap([8], c8[0].before, c8[0].after)] };
  is(wrapped({ c8, first, extra: [swap([8], c8[0].before, '<section id="s1" inert>')] }), 0, '番号 8 を査読のあとに書き直した');
});

test('囲みの開くタグと閉じるタグを別の変更で足す指摘も、ほかの番号の囲みにまとめてよい', { skip: AJV_SKIP }, () => {
  const text = '<main>\n  <h1>題</h1>\n  <form>\n    <input>\n  </form>\n</main>\n';
  const open = (b) => `<div class="card">\n  ${b}`, close = (b) => `${b}\n  </div>`;
  const c = (before, after) => ({ file: 'a.html', before, occurrence: 1, after });
  const r = (edits) => flow({ files: { 'a.html': { text, edits } }, changes: { 7: [c('</form>', close('</form>'))], 8: [c('</form>', close('</form>'))] }, found: [item(7, { fix_before: '<form>', fix_after: open('<form>') }), item(8, { fix_before: '<h1>題</h1>', fix_after: open('<h1>題</h1>') })] });
  is(r([swap([7, 8], '<h1>題</h1>', open('<h1>題</h1>')), swap([8], '</form>', close('</form>'))]), 0);
  is(r([swap([8], '<h1>題</h1>', open('<h1>題</h1>')), swap([7], '<input>', '<input required>'), swap([8], '</form>', close('</form>'))]), 1, '番号 7 が囲みの組に入らない');
});

// 同じ規則の 7(finally)と 8(catch)が、同じ前の文に後始末を足す
const FIN = 'try {\n    post();\n  } finally {\n    unlock();\n  }', CAT = 'try {\n    post();\n  } catch (e) {\n    unlock();\n  }';
const tidy = ({ w7 = '直す', w8 = 'できれば直す', rule8 = 'Layout-30', a7 = FIN, a8 = CAT, after = FIN, numbers = [7, 8], before = 'post();', js = 'a.js' } = {}) => {
  const c = (text) => [{ file: js, before, occurrence: 1, after: text }];
  return flow({
    files: { 'a.css': { text: '.x { top: 0; }\n.y { left: 0; }\n', edits: [swap([7], 'top: 0;', 'top: 1px;'), swap([8], 'left: 0;', 'left: 1px;')] }, [js]: { text: `function send() {\n  ${before}\n}\n`, edits: [swap(numbers, before, after)] } },
    changes: { 7: c(a7), 8: c(a8) },
    found: [item(7, { file: 'a.css', weight: w7, fix_before: 'top: 0;', fix_after: 'top: 1px;' }), item(8, { file: 'a.css', weight: w8, rule_id: rule8, fix_before: 'left: 0;', fix_after: 'left: 1px;' })],
  });
};
test('同じ規則の後始末は、重さが「直す」の案、同じ重さなら番号の小さい案だけを書けば 0。もう片方の案だけを書くと 1', { skip: AJV_SKIP }, () => {
  is(tidy(), 0);
  is(tidy({ after: CAT }), 1);
  is(tidy({ w7: 'できれば直す', w8: '直す', after: CAT }), 0);
  is(tidy({ w7: 'できれば直す', w8: '直す' }), 1);
  is(tidy({ w8: '直す' }), 0, '同じ重さ');
  is(tidy({ rule8: 'Colors-01' }), 1, '規則が違う');
  // まとめた組に入っていない番号が出ることを見る
  assert.match(is(tidy({ numbers: [7] }), 1).stderr, /番号 8/);
});

test('後始末をまとめた組が、もう片方だけが変える指定か、後始末の呼び出しを持たないと 1', { skip: AJV_SKIP }, () => {
  const more = CAT.replace('unlock();', 'unlock();\n    resetForm();'), inFin = FIN.replace('unlock();', 'unlock();\n    resetForm();');
  is(tidy({ a8: more }), 1);
  is(tidy({ a8: more, after: inFin }), 0);
  // 呼び出しの語が try の中にあっても、後始末にないときは外れとする
  is(tidy({ a8: CAT.replace('unlock();', 'post();') }), 1, '後始末の呼び出し post() が、後始末にない');
  const aim = CAT.replace('post();', 'post("#main");');
  is(tidy({ a8: aim }), 1);
  is(tidy({ a8: aim, after: FIN.replace('post();', 'post("#main");') }), 0);
});

test('使わない案の、新しい catch の投げ直し、後始末のコメント、Promise の後始末の形の違いは 0', { skip: AJV_SKIP }, () => {
  const rethrow = CAT.replace('unlock();', 'unlock();\n    throw e;');
  is(tidy({ a8: rethrow }), 0, '新しい catch の投げ直し');
  is(tidy({ a8: CAT.replace('unlock();', '// 送信の後始末をする\n    unlock(); /* 解除する */') }), 0, '後始末のコメント');
  const fin = 'post().finally(() => {\n    unlock();\n  });', cat = 'post().catch((e) => {\n    unlock();\n    throw e;\n  });';
  is(tidy({ a7: fin, a8: cat, after: fin }), 0, 'finally の案を使う');
  is(tidy({ w7: 'できれば直す', w8: '直す', a7: fin, a8: cat, after: cat }), 0, 'catch の案を使う');
  is(tidy({ a7: fin, a8: cat.replace('unlock();', 'reset();'), after: fin }), 1, 'Promise の後始末の呼び出しがない');
});

test('使わない案の呼び出しか、前からある catch に足す投げ直しが、書いた組にないと 1', { skip: AJV_SKIP }, () => {
  const rethrow = CAT.replace('unlock();', 'unlock();\n    throw e;');
  is(tidy({ a8: rethrow.replace('unlock();', 'reset();') }), 1, '後始末の呼び出しがない');
  is(tidy({ a8: rethrow.replace('post();', 'post();\n    track();') }), 1, '後始末のほかの呼び出しがない');
  const before = 'try {\n    post();\n  } catch (e) {\n    note(e);\n  }';
  const a7 = `${before} finally {\n    unlock();\n  }`;
  const a8 = a7.replace('note(e);', 'note(e);\n    throw e;');
  is(tidy({ before, a7, a8, after: a7 }), 1, '前からある catch の投げ直しがない');
  const bare = 'post().catch((e) => note(e));';
  const b7 = 'post().catch((e) => { note(e); }).finally(() => { unlock(); });';
  is(tidy({ before: bare, a7: b7, a8: 'post().catch((e) => { note(e); unlock(); throw e; });', after: b7 }), 1, '{ } のない catch の投げ直しがない');
});

test('タグの属性の { } に片方だけの括弧の正規表現があっても、後ろの属性は書くだけの名前に数えない', { skip: AJV_SKIP }, () => {
  const before = 'export const A = () => <input />;';
  const change = (re) => `onChange={(e) => e.target.value.replace(${re}, '')}`;
  for (const attr of [change('/\\(/'), change('/\\)/g'), change('/[({]/'), 'title={<b>http://example.com </b>}', 'title={<b>a</b> /* ( */}']) {
    const after = `export const A = () => <input ${attr} role="searchbox" />;`;
    const r = run(build({ name: 'a.jsx', content: `${before}\n`, numbers: [1], edits: [{ numbers: [1], quote: before, occurrence: 1, before, after }] }));
    assert.equal(r.status, 0, `${attr}: ${r.stderr}`);
  }
});

test('正規表現の中の // の後ろの呼び出し、中の文を変えた前からある catch の投げ直し、条件つきの投げ直しは、書いた組にないと 1', { skip: AJV_SKIP }, () => {
  const url = 'post = /^https?:\\/\\//;';
  is(tidy({ a8: CAT.replace('unlock();', `unlock();\n    ${url} reset();`), after: FIN.replace('unlock();', `unlock();\n    ${url}`) }), 1, '正規表現の後ろの呼び出しがない');
  const before = 'try {\n    post();\n  } catch (e) {\n    note(e);\n  }';
  const a7 = `${before} finally {\n    unlock();\n  }`;
  is(tidy({ before, a7, a8: a7.replace('note(e);', 'note(e.message);\n    throw e;'), after: a7.replace('note(e);', 'note(e.message);') }), 1, '中の文を変えた catch の投げ直しがない');
  is(tidy({ a8: CAT.replace('unlock();', 'unlock();\n    if (x)\n      throw e;'), after: FIN.replace('unlock();', 'unlock();\n    if (x) {}') }), 1, '条件つきの投げ直しがない');
  is(tidy({ a8: CAT.replace('unlock();', 'unlock()\n    throw e') }), 0, 'セミコロンのない投げ直し');
});

test('使わない案の後始末の代入、if の後ろの呼び出し、誤りを伝える投げ直しが、書いた組にないと 1', { skip: AJV_SKIP }, () => {
  const fin = (before, body) => `try {\n    ${before}\n  } finally {\n    ${body}\n  }`, cat = (before, body) => `try {\n    ${before}\n  } catch (e) {\n    ${body}\n  }`;
  const busy = 'post(busy, false);', chain = (name, args, body) => `post(busy, false).${name}((${args}) => {\n    ${body}\n  });`;
  is(tidy({ before: busy, a7: chain('finally', '', 'unlock();'), a8: chain('catch', 'e', 'unlock();\n    busy = false;'), after: chain('finally', '', 'unlock();') }), 1, 'Promise の後始末の代入がない');
  is(tidy({ before: busy, a7: chain('finally', '', 'busy = false;'), a8: chain('catch', 'e', 'busy = false;\n    throw e;'), after: chain('finally', '', 'busy = false;') }), 0, '同じ代入がある');
  const kept = 'const r = post(busy, false);';
  is(tidy({ before: kept, a7: fin(kept, 'unlock();'), a8: cat(kept, 'unlock();\n    busy = false;'), after: fin(kept, 'unlock();') }), 1, 'try の後始末の代入がない');
  const reset = 'if (busy) reset();\n    post();';
  is(tidy({ before: reset, a7: fin(reset, 'unlock();'), a8: cat(reset, 'unlock();\n    if (busy) reset();'), after: fin(reset, 'unlock();') }), 1, 'if の後ろの呼び出しがない');
  is(tidy({ a7: CAT, a8: CAT.replace('unlock();', 'unlock();\n    throw e;'), after: CAT }), 1, '書いた組の catch が誤りを伝えない');
});

// { } のない後始末の 3 つの形
const BARE = {
  '式の矢印': 'post().finally(() => hide());',
  '関数の名前': 'post().finally(hide);',
  'then の 2 つの処理': 'post().then((r) => { hide(); return r; }, (e) => { hide(); throw e; });',
};
const BRACED = ['post().finally(() => {\n    hide();\n  });', 'post().catch((e) => {\n    hide();\n    throw e;\n  });'];
test('{ } のない後始末は、使う案だけを書けば 0。使わない案と同じ組のどちらに書いてもよい', { skip: AJV_SKIP }, () => {
  for (const [name, form] of Object.entries(BARE)) {
    for (const other of [...BRACED, ...Object.values(BARE)]) {
      if (other === form) continue;
      is(tidy({ a7: form, a8: other, after: form }), 0, `使う案が${name}、使わない案が ${other}`);
      is(tidy({ a7: other, a8: form, after: other }), 0, `使わない案が${name}、使う案が ${other}`);
    }
  }
});
test('{ } のない後始末でも、使わない案の後始末の呼び出しが書いた組にないと 1', { skip: AJV_SKIP }, () => {
  for (const [name, form] of Object.entries(BARE)) {
    const other = form.replaceAll('hide', 'reset');
    is(tidy({ a7: form, a8: other, after: form }), 1, `${name}どうし`);
    for (const b of BRACED) {
      is(tidy({ a7: form, a8: b.replace('hide', 'reset'), after: form }), 1, `使う案が${name}`);
      is(tidy({ a7: b, a8: other, after: b }), 1, `使わない案が${name}`);
    }
  }
  const then = BARE['then の 2 つの処理'];
  const typed = then.replace('(e) =>', '(e: unknown) =>');
  is(tidy({ a7: typed, a8: BRACED[0], after: typed, js: 'a.ts' }), 0, '型を書いた then');
  const some = then.replace('throw e; }', 'if (x)\n throw e; }');
  is(tidy({ a7: some, a8: BRACED[0], after: some }), 1, '誤りを条件つきで渡す then は後始末の形にしない');
  is(tidy({ a7: then.replace('(e) => { hide(); throw e; }', '(e) => { hide(); }'), a8: BRACED[0], after: then.replace('(e) => { hide(); throw e; }', '(e) => { hide(); }') }), 1, '誤りを渡さない then は後始末の形にしない');
});
test('直す前から { } のない後始末があるときに、{ } 付きに広げて呼び出しを足す案も 0', { skip: AJV_SKIP }, () => {
  for (const [name, form] of Object.entries(BARE)) {
    const wide = 'post().finally(() => {\n    hide();\n    unlock();\n  });';
    const other = form.replace(/;$/, '.catch((e) => {\n    unlock();\n    throw e;\n  });');
    is(tidy({ before: form, a7: wide, a8: other, after: wide }), 0, name);
  }
});

test('2 行の順を入れ替える 2 件の指摘を 1 つの範囲にまとめた組は 0。元の順のまま、片方の行だけ、動かした行が 2 か所に残る組は 1', { skip: AJV_SKIP }, () => {
  const show = 'showMessage(result.text);', busy = '$(area).busy("off");', busy7 = "$(area).busy('off');";
  const before = `${show}\n  ${busy}`;
  // 指摘 7 と 8 は、どちらも showMessage の行の位置に busy の行を書き、busy の行の位置に showMessage の行を書く。指摘 7 は引用符の種類だけが違う
  const found = [[7, busy7], [8, busy]].map(([number, line]) => item(number, { file: 'a.js', fix_before: show, fix_after: line }));
  const changes = Object.fromEntries([7, 8].map((n) => [n, [{ file: 'a.js', before: busy, occurrence: 1, after: show }]]));
  const r = (after) => flow({ files: { 'a.js': { text: `function send() {\n  ${before}\n}\n`, edits: [swap([7, 8], before, after)] } }, changes, found });
  is(r(`${busy7}\n  ${show}`), 0, '入れ替えた 2 行');
  for (const [name, after] of [['元の順のまま', `${show}\n  ${busy7}`], ['showMessage の行だけ', show], ['busy の行だけ', busy7], ['busy の行が前と後ろの両方', `${busy7}\n  ${show}\n  ${busy7}`]]) {
    // 別の理由の 1 と区別するために、外れの行を見る
    assert.match(is(r(after), 1, name).stderr, /files の直しの組に書かれていない/);
  }
});

// 入れ子の段の数に上限を置くと、深い入れ子の外れを見落とすか、正しい直しを止めるので、8 段と 20 段で確かめる
const nest = (n, open, inner, close) => open.repeat(n) + inner + close.repeat(n);
for (const n of [8, 20]) {
  test(`後始末の括弧と { } が ${n} 段でも、同じ後始末は 0、呼び出しの抜けは 1`, { skip: AJV_SKIP }, () => {
    const call = (f) => `${f}(${nest(n, 'f(', 'x', ')')})`, block = (f) => nest(n, 'if (a) {\n', `${f}();\n`, '}\n');
    const forms = {
      '式の矢印': (f) => `post().finally(() => ${call(f)});`,
      'then の 2 つの処理': (f) => `post().then((r) => { ${block(f)} return r; }, (e) => { ${block(f)} throw e; });`,
      'finally の { }': (f) => `try {\n post();\n} finally {\n${block(f)}}`,
      '条件の括弧': (f) => `try {\n post();\n} finally {\n if (${nest(n, '(', 'a', ')')}) ${f}();\n}`,
    };
    const same = { '式の矢印': `post().catch((e) => {\n ${call('hide')};\n throw e;\n});`, 'then の 2 つの処理': `post().finally(() => {\n${block('hide')}});` };
    for (const [name, form] of Object.entries(forms)) {
      const a8 = same[name] ?? form('hide').replace('finally', 'catch (e)');
      is(tidy({ a7: form('hide'), a8, after: form('hide') }), 0, name);
      is(tidy({ a7: form('hide'), a8: a8.replaceAll('hide', 'reset'), after: form('hide') }), 1, `${name}の呼び出しの抜け`);
    }
  });
  test(`タグの属性の { } が ${n} 段でも、つり合いと属性の名前を読み、外れは 5`, { skip: AJV_SKIP }, () => {
    const data = `data={${nest(n, '{ a: ', 'x > 1', ' }')}}`, tsx = `export function A({ x }: P) {\n  post();\n  return <div ${data} className="a">本文</div>;\n}\n`;
    const r = (before, after) => flow({ files: { 'a.tsx': { text: tsx, edits: [swap([1], before, after)] } } });
    is(r('className="a"', 'className="a" title="数量"'), 0);
    is(r('className="a"', 'className="a" hidden'), 0);
    // つり合いの行が出ることを見る
    redo(r('className="a">', 'className="a" />'), /タグの開きと閉じのつり合いが変わる: div\(前 0、後 -1\)/);
    // 書くだけの名前の行が出ることを見る
    redo(r('post();', 'isBusy = true;\n  post();'), /名前 isBusy を書く/);
  });
}
