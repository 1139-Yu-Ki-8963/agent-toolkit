#!/usr/bin/env node
// 目的: list-report.mjs と write-recommendations.mjs と write-list-files.mjs が、一覧の JSON(SARIF)と一時フォルダのファイルから、雛形の章が並ぶ画面と、画面「直す指摘を選ぶ」を持つ 1 ファイルの HTML を書き(Markdown のファイルは書かない)、勧める案の理由と画面で確かめていない規則の理由を決めた文で書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の list-report.mjs ほか、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { renderHtml, buildModel, recommendReason, unverifiedRules } from '../list-report.mjs';
import { listVersion } from '../list-sarif.mjs';
import { run as checkShape } from '../check-shape.mjs';
import { world, round, run, finding, checkAndWrite, renderAll } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('list-report'); worlds.push(w); return w; };
// 共通の切り替えの JS(assets/skill-output-theme.js)の script。画面「直す指摘を選ぶ」の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
const chapters = (html) => [...html.matchAll(/<section id="ch\d+"><h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
const FIRST_CHAPTERS = ['突き合わせの入力', '件数のまとめ', '指摘', '合格', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点', '当たらなくなった直さない記録'];
const RECHECK_CHAPTERS = ['突き合わせの入力', '件数のまとめ', '直った', '範囲の外', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '規則が消えた', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)', '残っている', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点', '当たらなくなった直さない記録'];
const SELECTION_SHAPE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'references', '直す指摘の選択.schema.json');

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
  assert.match(html, /<h3>2\. 直す<\/h3>/);
  assert.match(html, /勧める案と理由: 案 1。/);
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
  assert.match(html, /新しく出た\(書き換えていない行\): 1 件/);
  assert.match(html, /残り: 3 件/);
  assert.match(html, /、直していないが、今回の突き合わせでは見つからなかった/);
});

test('HTML は、画面「直す指摘を選ぶ」と保存のボタンを持ち、外を読む要素を持たず、script が node --check を通り、一覧の版は一覧のバイトの sha256(64 桁)である', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  assert.match(html, /id="select"[^>]*><h2>直す指摘を選ぶ<\/h2>/);
  assert.match(html, /<button class="so-btn-primary" id="save" type="button">選んだ結果を保存<\/button>/);
  assert.equal((html.match(/<link\b/gi) ?? []).length, 0);
  assert.equal((html.match(/<script\b[^>]*\bsrc\s*=/gi) ?? []).length, 0);
  assert.ok(html.includes('直す指摘の選択.json'));
  assert.ok(html.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  const scripts = [...withoutTheme(html).matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  const file = path.join(w.base, 'app.js');
  fs.writeFileSync(file, scripts[0]);
  assert.equal(spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).status, 0);
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.listName, '指摘の一覧.json');
  assert.equal(data.listVersion, listVersion(fs.readFileSync(r.listFile)));
  assert.match(data.listVersion, /^[0-9a-f]{64}$/);
  assert.equal(data.findings.length, 2);
  assert.equal(data.findings[1].recommended, 1);
});

test('HTML の script は、承認の記録(直す指摘の選択.json)の形のファイルを作り(共通の確かめに合う)、直さない理由の丸括弧をかぎ括弧に替える(DOM の小さな偽物で動かす)', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  const code = [...withoutTheme(html).matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)][0][1];
  const data = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1];
  const els = {};
  const radios = {};
  const mkEl = () => ({ attrs: {}, children: [], value: '', checked: false, className: '', textContent: '', setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') els[v] = this; if (k === 'value') this.value = v; if (this.attrs.type === 'radio' && this.attrs.name && this.attrs.value) (radios[this.attrs.name] ??= []).push(this); }, getAttribute(k) { return this.attrs[k]; }, appendChild(x) { this.children.push(x); return x; }, addEventListener(e, f) { this.on = f; }, click() { this.clicked = true; }, removeChild() {} });
  for (const id of ['form', 'msg', 'save']) els[id] = mkEl();
  els.data = { textContent: data };
  const doc = {
    getElementById: (id) => els[id],
    createElement: () => mkEl(),
    createTextNode: (t) => ({ t }),
    querySelectorAll: (sel) => (sel === 'main section' ? [{ id: 'select', className: '' }] : []),
    querySelector: (sel) => (radios[sel.match(/name="(d\d+)"/)[1]] ?? []).find((x) => x.checked) ?? null,
    body: mkEl(),
  };
  const win = { addEventListener() {}, selectionText: undefined };
  const modFile = path.join(w.base, 'app-module.cjs');
  fs.writeFileSync(modFile, `module.exports = function (document, window, location, URL, Blob) {\n${code}\n};\n`);
  createRequire(import.meta.url)(modFile)(doc, win, { hash: '' }, { createObjectURL: () => 'blob:x' }, class {});
  const choose = (name, value) => radios[name].forEach((x) => { x.checked = x.attrs.value === value; });
  choose('d2', 'skip');
  els.save.on();
  assert.match(els.msg.textContent, /直さない指摘 2 の理由が空です/);
  assert.equal(win.selectionText, undefined);
  els.r2.value = '(あとで) 直す';
  els.save.on();
  const saved = path.join(w.base, '直す指摘の選択.json');
  fs.writeFileSync(saved, win.selectionText);
  assert.equal(checkShape(SELECTION_SHAPE, saved).code, 0, '保存した中身は、直す指摘の選択の形に合う');
  let a = JSON.parse(win.selectionText).承認;
  assert.equal(a.length, 1);
  assert.deepEqual([a[0].fix, a[0].skip], [[{ number: 1 }], [{ number: 2, reason: '「あとで」 直す' }]]);
  assert.equal(a[0].一覧, '指摘の一覧.json');
  assert.equal(a[0].一覧の版, listVersion(fs.readFileSync(r.listFile)));
  assert.match(a[0].承認した日, /^\d{4}-\d{2}-\d{2}$/);
  choose('d2', 'fix');
  els.p2.value = '1';
  els.save.on();
  a = JSON.parse(win.selectionText).承認;
  // 承認の記録は追記だけなので、2 回目の保存は、1 回目の承認の後ろに新しい承認を足した全体を書く
  assert.equal(a.length, 2);
  assert.deepEqual(a[0].skip, [{ number: 2, reason: '「あとで」 直す' }]);
  assert.deepEqual(a[1].fix, [{ number: 1 }, { number: 2, plan: 1 }]);
  els.save.on();
  assert.equal(JSON.parse(win.selectionText).承認.length, 2, '同じ選択を続けて保存しても、承認を重ねない');
  assert.equal(els.p2.children.filter((o) => o.selected).length, 1);
});

test('勧める案の理由は、勧める案とほかの案の値が違う最初の観点を書き、どれも同じときは番号の小さい案が先になったと書く', () => {
  const rank = (a, b, rec) => ({ number: 1, recommended: rec, options: [{ option: 1, ...a }, { option: 2, ...b }] });
  const base = { uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null };
  assert.match(recommendReason(rank({ ...base, uses_known_values: false }, base, 2)), /^\(a\) /);
  assert.match(recommendReason(rank(base, { ...base, changes_design_md: true }, 1)), /^\(b\) /);
  assert.match(recommendReason(rank({ ...base, ratio: 3, ratio_ok: false }, { ...base, ratio: 7, ratio_ok: true }, 2)), /^\(c\) /);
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
  const x = spawnSync(process.execPath, [path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'write-recommendations.mjs'), r.tmp], { encoding: 'utf8' });
  assert.equal(x.status, 2);
  assert.match(x.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('指摘が 0 件の HTML は、章「指摘」と章「決めてもらうこと」が「なし」で、HTML は選べる指摘 0 件と書き、buildModel が読める', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, []).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  assert.match(html, /<h2>指摘<\/h2><p>なし<\/p>/);
  assert.match(html, /<h2>合格<\/h2><ul><li>a.css/);
  assert.match(html, /選べる指摘は 0 件です/);
  assert.equal(buildModel(r.tmp).list.length, 0);
  assert.equal(renderHtml(buildModel(r.tmp)).includes('<!doctype html>'), true);
});

test('突き合わせる人で分かれた指摘と、直したあとの見た目と、変更の組の 2 件目からの変更と、決まらなかった箇所を、一覧の HTML と選ぶ画面に出す', { skip: AJV_SKIP }, () => {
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
  assert.match(html, /突き合わせる人で分かれた: 1 人は「当たる」\(色が違う。\)、もう 1 人は「当たらない」\(決まりの対象の外の行。\)/);
  assert.doesNotMatch(html, /1 人だけが指摘/);
  assert.match(html, /直したあとの見た目: 見出しの文字は中央寄せのまま/);
  assert.match(html, /同じ直しで変えるほかの場所 1: <code class="so-code">b\.css<\/code> の直す前/);
  assert.match(html, /<h2>決まらなかった箇所<\/h2>/);
  assert.match(html, /Colors-01 .*a.css:7.* 規則の文だけでは決まらない。/);
  // 選ぶ画面は、分かれた指摘を、ほかの指摘と同じに選べる(直す・直さないを選ぶ行を持つ)。
  assert.match(html, /【突き合わせる人で分かれた】1 人は「当たる」/);
  const list = JSON.parse(fs.readFileSync(r.listFile, 'utf8')).runs[0];
  assert.equal(list.results[0].properties['照合する人で分かれた'].当たらない, '決まりの対象の外の行。');
  assert.equal(list.properties.決まらなかった箇所.length, 1);
  assert.equal(list.results[0].properties.fix_after, '');
});
