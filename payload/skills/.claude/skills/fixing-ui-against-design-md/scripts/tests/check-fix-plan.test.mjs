#!/usr/bin/env node
// 目的: check-fix-plan.mjs が、直しの案の JSON の形、status と reason の選択肢、直しの組の json があるか、fixes の番号が直しの組の numbers にあるか、選んだ指摘との番号の食い違いを見分け、まとめた組の前の文、同じイベントの処理、タグと括弧のつり合い、書くだけの名前で直しの組の書き直しを求め、合格は 0、外れは 1、呼び出しの誤りと読めないファイルは 2、書き直しは 3 で終わり、1 と 2 と 3 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-fix-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-fix-plan.mjs');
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
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('正しい直しの案は 0 で、「合格: 」の 1 行を出す', () => {
  const r = run(make());
  assert.equal(r.status, 0, r.stderr);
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

test('変更の組のすべての変更が、2 つのファイルの直しの組に同じ番号で書かれていれば 0(番号が 2 つのファイルの fixes に入る)', () => {
  const r = run(makeSet({}));
  assert.equal(r.status, 0, r.stderr);
});

test('変更の組の 2 件目からの変更が、直しの組にないと 1 で、その変更の file と直す前の文を出す', () => {
  const r = run(makeSet({ fixesHtml: 'none' }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^番号 7: 変更の組の index\.html の変更\(直す前「<h1>」\)が、files の直しの組に書かれていない/m);
  // after が違う書き方の変更も、書かれていないとする。
  const r2 = run(makeSet({ editsHtml: [{ numbers: [7], quote: '<h1>', occurrence: 1, before: '<h1>', after: '<h1 class="center">' }] }));
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /変更の組の index\.html の変更/);
});

test('直しの組の番号が、そのファイルの fixes にないと 1', () => {
  const r = run(makeSet({ fixesHtml: false }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /番号 7 が、そのファイルの fixes にない/);
});

test('変更の組を書けない指摘は、どのファイルの直しの組にも入れずに unresolved に入れる(片方のファイルだけ書いた状態は 1)', () => {
  const half = makeSet({ unresolved: [{ number: 7, url: '', width: [], where: 'style.css:1', guessed_file: 'なし', reason: '直す前の文も直した後の文もファイルにない' }], fixesHtml: 'none' });
  const r = run(half);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /番号 7 は unresolved に入っているのに、直しの組の json .* に書いてある/);
  assert.match(r.stderr, /files の fixes\(1 回\)と unresolved\(1 回\)/);
});

test('直したあとの見た目が、直しの案の looks にないか、選んだ指摘の looks と違うと 1', () => {
  const r = run(makeSet({ looks: {} }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^looks\.7: 直したあとの見た目が/m);
  assert.equal(run(makeSet({ looks: { 7: '別の見た目' } })).status, 1);
});

test('指摘の行の範囲の中に、直さない同じ文が残るときは、残る箇所を出して 残った箇所.json に書く', () => {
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

test('related_rules で同じ番号を 2 回持つ skip も、選んだ指摘の直さない番号と同じとみなす', () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.skip = [4, 4]; p.skip_rows.push({ ...p.skip_rows[0], rule: 'Colors-02' });
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
});

test('status と reason が選択肢の外、edits のファイルがない、change が空は 1', () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.files[0].status = '書いた'; p.files[0].edits = path.join(d, 'none.json'); p.files[0].fixes[0].change = '';
  p.unresolved[0].reason = 'わからない';
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^files\[0\]\.status: /m);
  assert.match(r.stderr, /^files\[0\]\.edits: 直しの組の json .+ がない/m);
  assert.match(r.stderr, /^files\[0\]\.fixes\[0\]\.change: /m);
  assert.match(r.stderr, /^unresolved\[0\]\.reason: /m);
  twoLines(r);
});

test('選んだ指摘の直す番号が抜けたか 2 回あるか、ほかの番号があるときは 1', () => {
  const r = run(make(null, { fix: [1, 3, 12, 5], skip: [{ number: 4, reason: '' }], plans: {} }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^番号 5: 選んだ指摘の直す番号が、files の fixes\(0 回\)と unresolved\(0 回\)に入った回数が決まりと違う/m);
  const r2 = run(make(null, { fix: [1], skip: [{ number: 4, reason: '' }], plans: {} }));
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /^番号 3: 選んだ指摘の直す番号にない番号/m);
});

test('skip と no_recommended が選んだ指摘と違うか、直さない番号の行がないときは 1', () => {
  const r = run(make(null, { fix: [1, 3, 12], skip: [{ number: 4, reason: '' }, { number: 7, reason: '' }], plans: {}, no_recommended: [3] }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^skip: /m);
  assert.match(r.stderr, /^no_recommended: /m);
  assert.match(r.stderr, /^skip_rows: 直さない番号 7 の行がない/m);
});

test('skip_rows の件が、規則か理由を持たないときは 1', () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.skip_rows[0].rule = '';
  p.skip_rows[0].reason = '';
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^skip_rows\[0\]\.rule: /m);
  assert.match(r.stderr, /^skip_rows\[0\].reason: /m);
});

test('欄が配列でないときは 1', () => {
  const r = run(make({ folder: '/a', project: '/b', files: {}, unresolved: [], skip: [], no_recommended: [], skip_rows: null }, { fix: [], skip: [], plans: {} }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^files: 欄「files」が配列でない/m);
  assert.match(r.stderr, /^skip_rows: 欄「skip_rows」が配列でない/m);
});

test('JSON として読めない直しの案と、引数の誤りは 2', () => {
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

test('fixes の番号が、直しの組のどの numbers にもないときは 1', () => {
  const d = build({ name: 'login.html', content: HTML, numbers: [1, 7], edits: [{ numbers: [1], quote: BTN, occurrence: 1, before: BTN, after: BTN.replace('btn', 'btn2') }] });
  const r = run(d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^files\[0\]\.fixes\[1\]\.number: 番号 7 が、直しの組の json .+ のどの組の numbers にもない/m);
});

test('まとめた組の前の文が、指摘の直す前の文を含まないときは 3 で、広げると 0', () => {
  const befores = { 1: { line: 2, before: BTN }, 2: { line: 3, before: LINK } };
  const short = { numbers: [1, 2], quote: BTN, occurrence: 1, before: `${BTN}\n  <a href="#" class="link">`, after: `${BTN}\n  <a href="#" class="link2">` };
  let r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], befores, edits: [short] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^まとめ直す: .+ の 1 件目\(番号 1、2、2〜3 行目\)の前の文が、指摘 2 の直す前の文「<a href="#" class="link">戻る<\/a>」を含まない\(直し方: /m);
  twoLines(r);
  const wide = { ...short, before: `${BTN}\n  ${LINK}`, after: `${BTN}\n  ${LINK.replace('link', 'link2')}` };
  r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], befores, edits: [wide] }));
  assert.equal(r.status, 0, r.stderr);
});

test('前の文の行の範囲の外にある番号を追加しただけの組は、外れにしない', () => {
  const befores = { 1: { line: 2, before: BTN }, 2: { line: 30, before: 'ずっと下の行にある別の文' } };
  const r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], befores, edits: [{ numbers: [1, 2], quote: BTN, occurrence: 1, before: BTN, after: BTN.replace('btn', 'btn2') }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('同じイベントの処理を 2 か所以上に持ち、前の文より多いときは 3。新しく 1 か所に追加するのは 0', () => {
  const twice = { numbers: [1, 2], quote: BTN, occurrence: 1, before: BTN, after: '<button class="btn" onclick="go()" onclick="go()">送信</button>' };
  let r = run(build({ name: 'login.html', content: HTML, numbers: [1, 2], edits: [twice] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^まとめ直す: .+の後の文が、同じイベントの処理 onclick="go\(\)" を 2 か所に持つ/m);
  const plain = '<button class="btn">送信</button>';
  r = run(build({ name: 'plain.html', content: HTML.replace(BTN, plain), numbers: [1, 2], edits: [{ numbers: [1, 2], quote: plain, occurrence: 1, before: plain, after: BTN }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('HTML のタグの開きと閉じのつり合いが変わるときは 3。前の文の断片が残るときも 3', () => {
  const page = '<div class="old">本文</div>\n';
  let r = run(build({ name: 'a.html', content: page, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">', after: '<section class="new">' }] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、a\.html のタグの開きと閉じのつり合いが変わる: div\(前 0、後 -1\)/m);
  twoLines(r);
  r = run(build({ name: 'b.html', content: page, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">本', after: '<div class="new">本文</div>' }] }));
  assert.equal(r.status, 3);
  r = run(build({ name: 'c.html', content: page, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">', after: '<div class="new">' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('一覧になかった拡張子(.erb、.php)でも、.html と同じにタグのつり合いを見て、テンプレートの区切りの中のタグは数えない', () => {
  const erb = '<div class="old"><%= "<div>" %>本文</div>\n';
  let r = run(build({ name: 'a.erb', content: erb, numbers: [1], edits: [{ numbers: [1], quote: '<div class="old">', occurrence: 1, before: '<div class="old">', after: '<section class="new">' }] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、a\.erb のタグの開きと閉じのつり合いが変わる: div\(前 0、後 -1\)/m);
  r = run(build({ name: 'b.erb', content: erb, numbers: [1], edits: [{ numbers: [1], quote: '<%= "<div>" %>', occurrence: 1, before: '<%= "<div>" %>', after: '<%= "<p>" %>' }] }));
  assert.equal(r.status, 0, r.stderr);
  const php = '<div class="old"><?php echo "<span>" ?>本文</div>\n';
  r = run(build({ name: 'c.php', content: php, numbers: [1], edits: [{ numbers: [1], quote: '<?php echo "<span>" ?>', occurrence: 1, before: '<?php echo "<span>" ?>', after: '<?php echo "<span>" ?></span>' }] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /c\.php のタグの開きと閉じのつり合いが変わる: span\(前 0、後 -1\)/m);
});

test('JavaScript の括弧のつり合いが変わるときは 3。try と finally で包む直しは 0', () => {
  const js = 'function save() {\n  post();\n  done();\n}\n';
  let r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();', after: 'try { post();' }] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、save\.js の括弧の開きと閉じのつり合いが変わる: \{\}\(前 0、後 1\)/m);
  r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();\n  done();', after: 'try {\n    post();\n  } finally {\n    done();\n  }' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('直しが新しく持ち込んだ名前が、書くだけで読まれないときは 3', () => {
  const js = 'function save() {\n  post();\n}\n';
  let r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();', after: 'const unused = 1;\n  post();' }] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、save\.js で、直しが新しく持ち込んだ名前 unused を書く\(代入する\)だけで、一度も読まない\(直し方: 同じ印や値を、別の直しと同じ名前で書く。名前を宣言して使う\)/m);
  r = run(build({ name: 'save.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'post();', occurrence: 1, before: 'post();', after: 'const used = 1;\n  post(used);' }] }));
  assert.equal(r.status, 0, r.stderr);
});

test('別の直しが読む名前 busy と違う名前 isBusy に代入するだけの直しは 3。busy に代入する直しは 0', () => {
  const js = 'function update() {\n  start();\n  finish();\n}\n';
  const first = { numbers: [1], quote: 'start();', occurrence: 1, before: 'start();', after: 'let busy = false;\n  if (busy) return;\n  start();' };
  const mk = (after) => build({ name: 'update.js', content: js, numbers: [1, 2], edits: [first, { numbers: [2], quote: 'finish();', occurrence: 1, before: 'finish();', after }] });
  let r = run(mk('finish();\n  isBusy = false;'));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^書き直す: .+ の直しを当てると、update\.js で、直しが新しく持ち込んだ名前 isBusy を書く\(代入する\)だけで、一度も読まない/m);
  assert.ok(!/名前 busy /.test(r.stderr), r.stderr);
  r = run(mk('finish();\n  busy = false;'));
  assert.equal(r.status, 0, r.stderr);
});

test('unresolved の reason「直した後の文がつり合いを崩す」を受け付ける', () => {
  const d = build({ name: 'a.html', content: '<p>x</p>\n', numbers: [], edits: [], plan: { files: [], unresolved: [{ number: 5, url: '', width: [], where: 'a.html:2', guessed_file: 'なし', reason: '直した後の文がつり合いを崩す' }] } });
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [5], skip: [], plans: {} }));
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
});

test('括弧の名前を取り違えない: ] だけが増える直しは [] の差を出し、() の差を出さない', () => {
  const js = 'const x = foo(arr[0]);\nlog(x);\n';
  const r = run(build({ name: 'a.js', content: js, numbers: [1], edits: [{ numbers: [1], quote: 'foo(arr[0]);', occurrence: 1, before: 'const x = foo(arr[0]);', after: 'const x = foo(arr[0);' }] }));
  assert.equal(r.status, 3);
  assert.match(r.stderr, /括弧の開きと閉じのつり合いが変わる: \[\]\(前 0、後 1\)/);
  assert.ok(!/変わる: \(\)/.test(r.stderr), r.stderr);
});
