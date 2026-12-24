#!/usr/bin/env node
// 目的: list-report.mjs と write-recommendations.mjs と write-list-files.mjs が、一覧の JSON(SARIF)と一時フォルダのファイルから、雛形の章が並ぶ画面と、画面「直す指摘を選ぶ」を持つ 1 ファイルの HTML を書き(Markdown のファイルは書かない)、勧める案の理由と画面で確かめていない規則の理由を決めた文で書くことと、HTML の script を動かして作った「チャットに貼る文」を、このスキルの parse-answer.mjs と fixing-ui-against-design-md の select-findings.js がそのまま読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の list-report.mjs ほか、helper.mjs が流すスクリプト、同じ親のフォルダの下の fixing-ui-against-design-md の scripts/select-findings.js(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { identitiesOf } from '../list-sarif.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { renderHtml, buildModel, recommendReason, unverifiedRules } from '../list-report.mjs';
import { listVersion } from '../list-sarif.mjs';
import { SCRIPTS, world, round, run, finding, checkAndWrite, renderAll, readJson } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('list-report'); worlds.push(w); return w; };
// 共通の切り替えの JS(assets/skill-output-theme.js)の script。画面「直す指摘を選ぶ」の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
// 章の見出しだけを、並びのまま取り出すため
const chapters = (html) => [...html.matchAll(/<section id="ch\d+"><h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
const FIRST_CHAPTERS = ['突き合わせの入力', '件数のまとめ', '指摘', '合格', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点', '当たらなくなった直さない記録'];
const RECHECK_CHAPTERS = ['突き合わせの入力', '件数のまとめ', '直った', '範囲の外', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '規則が消えた', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)', '残っている', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点', '当たらなくなった直さない記録'];
const FIXING = path.join(path.dirname(fs.realpathSync(path.join(SCRIPTS, '..'))), 'fixing-ui-against-design-md', 'scripts', 'select-findings.js');
const slash = (p) => p.split(path.sep).join('/');

// 一覧の HTML の script を、DOM の小さな偽物で動かす。clipboard は、navigator.clipboard の代わりにするもの(ないときは、使えないブラウザ)
function openPage(w, html, clipboard) {
  // 共通の切り替えの script を除いた、画面「直す指摘を選ぶ」の script の中身を取り出すため
  const code = [...withoutTheme(html).matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)][0][1];
  // 画面に渡したデータの JSON を取り出すため
  const data = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1];
  const els = {};
  const radios = {};
  const mkEl = () => ({ attrs: {}, children: [], on: {}, value: '', checked: false, className: '', textContent: '', setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') els[v] = this; if (k === 'value') this.value = v; if (this.attrs.type === 'radio' && this.attrs.name && this.attrs.value) (radios[this.attrs.name] ??= []).push(this); }, getAttribute(k) { return this.attrs[k]; }, appendChild(x) { this.children.push(x); return x; }, addEventListener(e, f) { this.on[e] = f; }, focus() { this.focused = true; }, select() { this.selected = true; }, removeChild() {} });
  for (const id of ['form', 'msg', 'copy', 'paste']) els[id] = mkEl();
  els.data = { textContent: data };
  const doc = {
    getElementById: (id) => els[id],
    createElement: () => mkEl(),
    createTextNode: (t) => ({ t }),
    querySelectorAll: (sel) => (sel === 'main section' ? [{ id: 'select', className: '' }] : []),
    // 選ばれたラジオを、名前(d<番号>)で探すため
    querySelector: (sel) => (radios[sel.match(/name="(d\d+)"/)[1]] ?? []).find((x) => x.checked) ?? null,
    body: mkEl(),
  };
  const modFile = path.join(w.base, `app-module-${fs.readdirSync(w.base).length}.cjs`);
  fs.writeFileSync(modFile, `module.exports = function (document, window, location, navigator) {\n${code}\n};\n`);
  createRequire(import.meta.url)(modFile)(doc, { addEventListener() {} }, { hash: '' }, { clipboard });
  return { els, radios, data: JSON.parse(data), choose: (n, value) => radios[`d${n}`].forEach((x) => { x.checked = x.attrs.value === value; }), copy: async () => { els.copy.on.click(); await new Promise((done) => { setImmediate(done); }); return els.paste.value; } };
}

// 貼る文を、このスキルの make-fix-request.mjs と、fixing-ui-against-design-md の select-findings.js の両方に渡し、読んだ番号を返す
function readBoth(w, listFile, text) {
  const file = path.join(w.base, '答え.txt');
  fs.writeFileSync(file, text);
  const mine = run('make-fix-request.mjs', w.results, '--answer-file', file);
  assert.equal(mine.status, 0, mine.stdout + mine.stderr);
  const approval = readJson(path.join(path.dirname(listFile), '直す指摘の選択.json')).承認.at(-1);
  const out = path.join(w.base, '選んだ指摘.json');
  const theirs = spawnSync(process.execPath, [FIXING, listFile, file, out], { encoding: 'utf8' });
  assert.equal(theirs.status, 0, theirs.stdout + theirs.stderr);
  const got = readJson(out);
  // 2 つの読む側が、直す番号、案、直さない番号と理由を同じに読んだことを確かめる
  assert.deepEqual(got.fix, approval.fix.map((x) => x.number));
  // 承認の件が持つ指紋と規則は、選んだ指摘.json の skip が持たない欄なので、番号と理由だけを比べる
  assert.deepEqual(got.skip, approval.skip.map(({ number, reason }) => ({ number, reason })));
  assert.deepEqual(got.plans, Object.fromEntries(approval.fix.filter((x) => x.plan).map((x) => [x.number, x.plan])));
  return approval;
}

function firstRound(w, extra = []) {
  const r = round(w);
  const choice = finding(w, 'Colors-01', 5, { decision_needed: true, fix_after: ['案 1 の文', '案 2 の文'], fix_before: 'x5: v5;' });
  const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3), choice, ...extra]);
  assert.equal(out.status, 0, out.stderr);
  const done = renderAll(w, r);
  assert.equal(done.status, 0, done.stderr);
  return r;
}

test('最初の突き合わせの HTML は、雛形の章が並び、決めてもらうことの勧める案と理由を持ち、Markdown のファイルを書かない', { skip: AJV_SKIP }, () => {
  const w = mk();
  firstRound(w);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  assert.deepEqual(chapters(html), FIRST_CHAPTERS);
  // 重さ「直す」の見出しがあることを確かめるため
  assert.match(html, /<h3>2\. 直す<\/h3>/);
  // 勧める案の行があることを確かめるため
  assert.match(html, /勧める案と理由: 案 1。/);
  // 0 件の章が「なし」になることを確かめるため
  assert.match(html, /<h2>当たらなくなった直さない記録<\/h2><p>なし<\/p>/);
  assert.deepEqual(fs.readdirSync(w.results).filter((n) => n.endsWith('.md')), []);
});

test('調べ直しの HTML は、章が雛形の並びで、直さないと決めた箇所への別の決まりの指摘と、なくなった結果の表示を、章と件数の行に出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  firstRound(w);
  fs.mkdirSync(path.join(w.proj, 'ui-check-results'), { recursive: true });
  const r2 = round(w, { recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 12)]);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(renderAll(w, r2).status, 0);
  const html = fs.readFileSync(path.join(r2.target, '調べ直しの結果.html'), 'utf8');
  assert.deepEqual(chapters(html), RECHECK_CHAPTERS);
  // 書き換えていない行の件数の行を確かめるため
  assert.match(html, /新しく出た\(書き換えていない行\): 1 件/);
  // 残りの件数の行を確かめるため
  assert.match(html, /残り: 3 件/);
  // 前の回の写しの表示を確かめるため
  assert.match(html, /、直していないが、今回の突き合わせでは見つからなかった/);
});

test('HTML は、画面「直す指摘を選ぶ」と「チャットに貼る文をコピー」のボタンと読むだけの欄を持ち、ファイルを保存する処理を持たず、外を読む要素を持たず、script が node --check を通り、一覧の版は一覧のバイトの sha256(64 桁)である', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  // 選ぶ画面の見出しがあることを確かめるため
  assert.match(html, /id="select"[^>]*><h2>直す指摘を選ぶ<\/h2>/);
  assert.ok(html.includes('<button class="so-btn-primary" id="copy" type="button">チャットに貼る文をコピー</button>'));
  // 欄を手で書き換えられないことを確かめるため
  assert.match(html, /<textarea id="paste"[^>]* readonly[^>]*><\/textarea>/);
  for (const word of ['showSaveFilePicker', 'createObjectURL', 'new Blob', 'download', 'approvals', '保存', '直す指摘の選択.json']) assert.ok(!withoutTheme(html).includes(word), word);
  // 外のスタイルシートを読む要素がないことを確かめるため
  assert.equal((html.match(/<link\b/gi) ?? []).length, 0);
  // 外の script を読む要素がないことを確かめるため
  assert.equal((html.match(/<script\b[^>]*\bsrc\s*=/gi) ?? []).length, 0);
  assert.ok(html.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  // データの JSON でない script だけを取り出すため
  const scripts = [...withoutTheme(html).matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  const file = path.join(w.base, 'app.js');
  fs.writeFileSync(file, scripts[0]);
  assert.equal(spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).status, 0);
  // 画面に渡したデータの JSON を取り出すため
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.listName, '指摘の一覧.json');
  assert.equal(data.listVersion, listVersion(fs.readFileSync(r.listFile)));
  assert.equal(data.resultsDir, slash(w.results));
  // 一覧の版が 16 進 64 桁であることを確かめるため
  assert.match(data.listVersion, /^[0-9a-f]{64}$/);
  assert.equal(data.findings.length, 2);
  assert.equal(data.findings[1].recommended, 1);
});

test('HTML の script は、選んだ結果から貼る文を作り、クリップボードに写し、直さない理由の丸括弧をかぎ括弧に替える', { skip: AJV_SKIP }, async () => {
  const w = mk();
  const r = firstRound(w, [finding(w, 'Colors-01', 7)]);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  const copied = [];
  const p = openPage(w, html, { writeText: (s) => { copied.push(s); return Promise.resolve(); } });
  const byLine = Object.fromEntries(readJson(r.listFile).runs[0].results.map((x) => [x.locations[0].physicalLocation.region.startLine, x.properties.number]));
  const [plain, plan, other] = [byLine[3], byLine[5], byLine[7]];
  p.choose(plan, 'skip');
  assert.equal(await p.copy(), '');
  assert.ok(p.els.msg.textContent.includes(`直さない指摘 ${plan} の理由が空です`));
  assert.equal(copied.length, 0);
  p.els[`r${plan}`].value = '(あとで) 3 件。\n⁽全部⁾ 直す';
  const head = `${slash(w.results)} の指摘を直して。\n一覧の版: ${listVersion(fs.readFileSync(r.listFile)).slice(0, 12)}\n`;
  // 貼る文の番号が、小さい順に並ぶことを確かめるため
  const both = [plain, other].sort((a, b) => a - b).join('、');
  assert.equal(await p.copy(), `${head}${both} を直して。\n${plan} は直さない(「あとで」 3 件。 「全部」 直す)。`);
  assert.deepEqual(copied, [p.els.paste.value]);
  assert.ok(p.els.msg.textContent.startsWith('コピーしました'));
  // 選び直すと、前の文を貼らないように、欄を空にする
  p.els.form.on.change();
  assert.equal(p.els.paste.value, '');
  p.choose(plan, 'fix');
  p.els[`p${plan}`].value = '1';
  assert.equal(await p.copy(), `${head}${both} を直して。\n${plan} は案 1。`);
  // すべてを直さないときは、直す番号の行を出さない
  for (const n of [plain, plan, other]) { p.choose(n, 'skip'); p.els[`r${n}`].value = 'あとで'; }
  // 直さない番号の行が、小さい順に並ぶことを確かめるため
  assert.equal(await p.copy(), `${head}${[plain, plan, other].sort((a, b) => a - b).map((n) => `${n} は直さない(あとで)。`).join('\n')}`);
  assert.equal(p.els[`p${plan}`].children.filter((o) => o.selected).length, 1);
});

test('クリップボードを使えないときと、写すのを断られたときは、欄の文を選んだ状態にして、手でコピーするよう出す', { skip: AJV_SKIP }, async () => {
  const w = mk();
  firstRound(w);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  for (const clipboard of [undefined, { writeText: () => Promise.reject(new Error('断られた')) }, { writeText: () => { throw new Error('使えない'); } }]) {
    const p = openPage(w, html, clipboard);
    const text = await p.copy();
    assert.ok(text.startsWith(slash(w.results)));
    assert.deepEqual([p.els.paste.focused, p.els.paste.selected], [true, true]);
    assert.ok(p.els.msg.textContent.includes('手でコピー'));
  }
});

test('HTML の script が作った文を、このスキルの読む側と fixing-ui-against-design-md の読む側の両方が、同じに読む(案、値、直さない理由)', { skip: AJV_SKIP || (!fs.existsSync(FIXING) && 'fixing-ui-against-design-md のフォルダがない') }, async () => {
  const w = mk();
  // パスの中に、数字、丸括弧、句点を持つ結果のフォルダにする
  w.results = path.join(w.base, '結果 (12)。3、4 件');
  fs.mkdirSync(w.results);
  const r = firstRound(w, [finding(w, 'Colors-01', 7), finding(w, 'Colors-01', 9, { fix_after: 'x9: v9; maxlength="20"' })]);
  const p = openPage(w, fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8'));
  const numbers = p.data.findings.map((f) => f.number);
  const plan = p.data.findings.find((f) => f.decision_needed).number;
  const valued = p.data.findings.find((f) => f.needs_value === '値').number;
  const skip = numbers.find((n) => n !== plan && n !== valued);
  p.els[`v${valued}`].value = '80';
  p.choose(skip, 'skip');
  p.els[`r${skip}`].value = '1 件だけ（2 を直して。勧める案で) :) 80 で直す';
  p.els[`p${plan}`].value = '2';
  const got = readBoth(w, r.listFile, await p.copy());
  // 読む側は重さの順に並べるので、番号の順にそろえて比べるため
  assert.deepEqual(got.fix.map((x) => x.number).sort((a, b) => a - b), numbers.filter((n) => n !== skip));
  assert.equal(got.fix.find((x) => x.number === plan).plan, 2);
  assert.equal(got.fix.find((x) => x.number === valued).value, 80);
  // 直しのスキルの読む側が、値 80 を案に入れたことを確かめる
  assert.ok(readJson(path.join(w.base, '選んだ指摘の中身.json')).find((x) => x.number === valued).fix_after.includes('80'));
  assert.deepEqual(got.skip, [{ ...identitiesOf(readJson(r.listFile)).find((x) => x.number === skip), reason: '1 件だけ「2 を直して。勧める案で」 :」 80 で直す' }]);
  assert.equal(got.勧める案で, undefined);
});

test('調べ直しの HTML が作る文の 1 行目は、指摘の一覧.json を持つ結果のフォルダで、今回の突き合わせで見つからなかった前の回の写しを選ばせず、両方の読む側が読む', { skip: AJV_SKIP || (!fs.existsSync(FIXING) && 'fixing-ui-against-design-md のフォルダがない') }, async () => {
  const w = mk();
  firstRound(w);
  const r2 = round(w, { recheck: true });
  assert.equal(checkAndWrite(w, r2, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 12)]).status, 0);
  assert.equal(renderAll(w, r2).status, 0);
  const p = openPage(w, fs.readFileSync(path.join(r2.target, '調べ直しの結果.html'), 'utf8'));
  assert.equal(p.data.findings.length, 2);
  const text = await p.copy();
  assert.equal(text.split('\n')[0], `${slash(w.results)} の指摘を直して。`);
  assert.deepEqual(readBoth(w, r2.listFile, text).fix.length, 2);
});

test('値が要る指摘だけの画面は、値を入れないと文を作らず、値を入れると「7 は 80 で直して」の形の文を作る', { skip: AJV_SKIP }, async () => {
  const w = mk();
  const r = firstRound(w);
  const model = buildModel(r.tmp);
  model.list = model.list.slice(0, 1).map((f) => ({ ...f, needs_value: '値' }));
  const p = openPage(w, renderHtml(model));
  const n = p.data.findings[0].number;
  assert.equal(await p.copy(), '');
  assert.ok(p.els.msg.textContent.includes('値'));
  p.els[`v${n}`].value = '0';
  assert.equal(await p.copy(), '');
  p.els[`v${n}`].value = '80';
  assert.equal((await p.copy()).split('\n').at(-1), `${n} は 80 で直して。`);
});

test('ラベルの行の高さは、共通の変数で決める', () => {
  const css = fs.readFileSync(path.join(SCRIPTS, 'list-report.mjs'), 'utf8');
  assert.ok(!css.includes('line-height:44px') && css.includes('label{display:inline-flex;align-items:center;min-height:44px;line-height:var(--so-leading-body)'));
});

test('シンボリックリンク越しに読み込んでも、同じ HTML を作る', { skip: AJV_SKIP }, async () => {
  const w = mk();
  const r = firstRound(w);
  const link = path.join(w.base, 'リンク');
  fs.symlinkSync(SCRIPTS, link, 'dir');
  const linked = await import(pathToFileURL(path.join(link, 'list-report.mjs')).href);
  assert.equal(linked.renderHtml(linked.buildModel(r.tmp)), renderHtml(buildModel(r.tmp)));
});

test('勧める案の理由は、勧める案とほかの案の値が違う最初の観点を書き、どれも同じときは番号の小さい案が先になったと書く', () => {
  const rank = (a, b, rec) => ({ number: 1, recommended: rec, options: [{ option: 1, ...a }, { option: 2, ...b }] });
  const base = { uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null };
  // 理由が、値の違う最初の観点 (a) で始まることを確かめるため
  assert.match(recommendReason(rank({ ...base, uses_known_values: false }, base, 2)), /^\(a\) /);
  // 理由が観点 (b) で始まることを確かめるため
  assert.match(recommendReason(rank(base, { ...base, changes_design_md: true }, 1)), /^\(b\) /);
  // 理由が観点 (c) で始まることを確かめるため
  assert.match(recommendReason(rank({ ...base, ratio: 3, ratio_ok: false }, { ...base, ratio: 7, ratio_ok: true }, 2)), /^\(c\) /);
  // 差がないときの理由の文を確かめるため
  assert.match(recommendReason(rank(base, base, 1)), /^\(a\)、\(b\)、\(c\) で案の差がない/);
});

test('画面で確かめていない規則は、画面のパスがないとき、開いたあとに出る部品、動き、色の比が決まらないときの理由を書く', () => {
  const design = { rules: [{ id: 'Colors-01', section: 'Colors', where: '画面', text: '色', pass_example: '', fail_example: '' }, { id: 'Motion-01', section: 'Motion', where: 'コードと画面', text: '動き', pass_example: '', fail_example: '' }, { id: 'Layout-01', section: 'Layout', where: 'コードと画面', text: 'ホバーしたときの色', pass_example: '', fail_example: '' }] };
  const none = unverifiedRules({ design, input: { '画面のパスの一覧': [] }, measured: [] });
  assert.equal(none.length, 3);
  assert.ok(none.every((t) => t.includes('画面のパスがない')));
  const some = unverifiedRules({ design, input: { '画面のパスの一覧': ['http://localhost:3000'] }, measured: [] });
  assert.ok(some.some((t) => t.startsWith('Motion-01: 動き')));
  assert.ok(some.some((t) => t.includes('開いたあとに出る部品')));
});

test('読めないファイルがあるときは、write-recommendations.mjs が終了コード 2 と標準エラーの 2 行で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  fs.rmSync(path.join(r.tmp, '勧める案.json'));
  const x = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-recommendations.mjs'), r.tmp], { encoding: 'utf8' });
  assert.equal(x.status, 2);
  // 標準エラーが、理由と次にすることの 2 行を持つことを確かめるため
  assert.match(x.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('指摘が 0 件の HTML は、章「指摘」と章「決めてもらうこと」が「なし」で、HTML は選べる指摘 0 件と書き、buildModel が読める', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, []).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  // 指摘が 0 件の章が「なし」になることを確かめるため
  assert.match(html, /<h2>指摘<\/h2><p>なし<\/p>/);
  // 合格の章に、照合したファイルが並ぶことを確かめるため
  assert.match(html, /<h2>合格<\/h2><ul><li>a.css/);
  // 選ぶ画面が 0 件と書くことを確かめるため
  assert.match(html, /選べる指摘は 0 件です/);
  assert.equal(buildModel(r.tmp).list.length, 0);
  assert.equal(renderHtml(buildModel(r.tmp)).includes('<!doctype html>'), true);
});

test('照合する人で分かれた指摘と、直したあとの見た目と、変更の組の 2 件目からの変更と、決まらなかった箇所を、一覧の HTML と選ぶ画面に出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  const abs = path.join(w.proj, 'a.css');
  const f3 = finding(w, 'Colors-01', 3, { fix_after: '', after_look: '見出しの文字は中央寄せのまま', other_changes: [[{ file: 'b.css', before: 'y1: w1;', occurrence: 1, after: 'y1: w9;' }]] });
  const hit = (line, verdict, reason, extra = {}) => ({ rule_id: 'Colors-01', file: abs, line, verdict, reason, ...extra });
  const write = (who, judgments) => fs.writeFileSync(path.join(r.tmp, '照合', `1-${who}.json`), JSON.stringify({ 判定: judgments, 指摘: [] }));
  write(1, [hit(3, '当たる', '色が違う。', { finding: f3 }), hit(7, '決まらない', '規則の文だけでは決まらない。')]);
  write(2, [hit(3, '当たらない', '決まりの対象の外の行。'), hit(7, '当たらない', '対象の外。')]);
  const m = run('merge-findings.js', '--design', w.design, '--root', w.proj, '--out', path.join(r.tmp, 'まとめた指摘.json'), '--dropped', path.join(r.tmp, '外した指摘.json'), '--undecided', path.join(r.tmp, '決まらなかった箇所.json'), path.join(r.tmp, '照合', '1-1.json'), path.join(r.tmp, '照合', '1-2.json'));
  assert.equal(m.status, 0, m.stderr);
  for (const s of ['compare-findings.mjs', 'write-list-json.mjs']) { const x = run(s, r.tmp); assert.equal(x.status, 0, x.stderr); }
  const done = renderAll(w, r);
  assert.equal(done.status, 0, done.stderr);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  // 分かれた指摘の 2 人の理由が、章に出ることを確かめるため
  assert.match(html, /照合する人で分かれた: 1 人は「当たる」\(色が違う。\)、もう 1 人は「当たらない」\(決まりの対象の外の行。\)/);
  // 前の表示の言い方が残っていないことを確かめるため
  assert.doesNotMatch(html, /1 人だけが指摘/);
  // 直したあとの見た目が出ることを確かめるため
  assert.match(html, /直したあとの見た目: 見出しの文字は中央寄せのまま/);
  // 2 件目からの変更が出ることを確かめるため
  assert.match(html, /同じ直しで変えるほかの場所 1: <code class="so-code">b\.css<\/code> の直す前/);
  // 章「決まらなかった箇所」があることを確かめるため
  assert.match(html, /<h2>決まらなかった箇所<\/h2>/);
  // 決まらなかった箇所の、規則、場所、理由が 1 行に出ることを確かめるため
  assert.match(html, /Colors-01 .*a.css:7.* 規則の文だけでは決まらない。/);
  // 選ぶ画面は、分かれた指摘を、ほかの指摘と同じに選べる(直す・直さないを選ぶ行を持つ)。
  assert.match(html, /【照合する人で分かれた】1 人は「当たる」/);
  const list = JSON.parse(fs.readFileSync(r.listFile, 'utf8')).runs[0];
  assert.equal(list.results[0].properties['照合する人で分かれた'].当たらない, '決まりの対象の外の行。');
  assert.equal(list.properties.決まらなかった箇所.length, 1);
  assert.equal(list.results[0].properties.fix_after, '');
});
