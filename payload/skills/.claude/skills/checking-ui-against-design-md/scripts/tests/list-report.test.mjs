#!/usr/bin/env node
// 目的: list-report.mjs と references/勧める案を足す.sql と step 8-4 が、一覧の JSON(SARIF)と一時フォルダのファイルから、雛形の章が並ぶ画面と、画面「直す指摘を選ぶ」を持つ 1 ファイルの HTML を書き(Markdown のファイルは書かない)、勧める案の理由と画面で確かめていない規則の理由を決めた文で書くことと、選ぶ画面に渡した指摘の一覧から selection-screen.js が作る「チャットに貼る文」を、このスキルの parse-reply.js と fixing-ui-against-design-md の select-findings.js がそのまま読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の list-report.mjs ほか、helper.mjs が流すスクリプト、同じ親のフォルダの下の fixing-ui-against-design-md の scripts/決まり/e2eを動かす.json の行 select-findings(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { identitiesOf } from '../list-sarif.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { renderHtml, buildModel, recommendReason } from '../list-report.mjs';
import { listVersion } from '../list-sarif.mjs';
import selectionScreen from '../../../共通/scripts/selection-screen.js';
import { SCRIPTS, world, round, run, finding, checkAndWrite, renderAll, readJson, recommend, writeList } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('list-report'); worlds.push(w); return w; };
// 共通の切り替えの JS(../共通/assets/skill-output-theme.js)の script。画面「直す指摘を選ぶ」の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
// 章の見出しだけを、並びのまま取り出すため
const chapters = (html) => [...html.matchAll(/<section id="ch\d+"><h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
const FIRST_CHAPTERS = ['突き合わせの入力', '件数のまとめ', '指摘', '合格', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点', '当たらなくなった直さない記録'];
const RECHECK_CHAPTERS = ['突き合わせの入力', '件数のまとめ', '直った', '範囲の外', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '規則が消えた', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)', '残っている', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点', '当たらなくなった直さない記録'];
const FIXING = path.join(path.dirname(fs.realpathSync(path.join(SCRIPTS, '..'))), 'fixing-ui-against-design-md', 'scripts', '決まり/e2eを動かす.json');
const RUN_TABLE = fileURLToPath(new URL('../../../共通/scripts/shared/e2eを動かす.mjs', import.meta.url));
const slash = (p) => p.split(path.sep).join('/');

// 一覧の HTML の選ぶ画面に渡した指摘の一覧(config)を取り出し、画面の操作の結果(state)から貼る文を作る。画面の操作そのものは selection-screen.test.js とブラウザで確かめる
function openPage(html) {
  const config = JSON.parse(html.match(/\}\)\((\{"listPlace".*\})\);\n\}\)\(\);/)[1]);
  const state = { checked: {}, plan: {}, value: {}, skip: {} };
  const open = config.items.filter((e) => !e.locked);
  return { config, state, open, numbers: open.map((e) => e.number), build: () => selectionScreen.buildRequestText(config, state) };
}

// 貼る文を、このスキルの make-fix-request.mjs と、fixing-ui-against-design-md の e2eを動かす.json の行 select-findings の両方に渡し、読んだ番号を返す
function readBoth(w, listFile, text) {
  const file = path.join(w.base, '答え.txt');
  fs.writeFileSync(file, text);
  const mine = run('make-fix-request.mjs', w.results, '--answer-file', file);
  assert.equal(mine.status, 0, mine.stdout + mine.stderr);
  const approval = readJson(path.join(path.dirname(listFile), '直す指摘の選択.json')).承認.at(-1);
  const out = path.join(w.base, '選んだ指摘.json');
  // 実際の呼び出しと同じく、表のパスからスキルを決めさせるため、このテストのスキルのフォルダを渡さない
  const { SKILL_DIR, ...env } = process.env;
  const theirs = spawnSync(process.execPath, [RUN_TABLE, FIXING, 'select-findings', listFile, file, out], { encoding: 'utf8', env });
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

test('HTML は、画面「直す指摘を選ぶ」と押せない状態のコピーのボタンと読むだけの欄を持ち、ファイルを保存する処理と外を読む要素を持たず、script が node --check を通り、一覧の版は一覧のバイトの sha256(64 桁)である', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  const html = fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8');
  assert.match(html, /id="select"[^>]*><h2>直す指摘を選ぶ<\/h2>/);
  assert.match(html, /<button type="button" id="fs-copy" disabled>チャットに貼る文をコピー<\/button>/);
  assert.match(html, /<textarea id="fs-text" readonly[^>]*><\/textarea>/);
  assert.doesNotMatch(html, /<input[^>]*data-fs-check[^>]*\schecked/);
  for (const word of ['showSaveFilePicker', 'createObjectURL', 'new Blob', 'download=', 'approvals', '直す指摘の選択.json']) assert.ok(!withoutTheme(html).includes(word), word);
  assert.equal((html.match(/<link\b/gi) ?? []).length, 0);
  assert.equal((html.match(/<script\b[^>]*\bsrc\s*=/gi) ?? []).length, 0);
  assert.ok(html.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  const scripts = [...withoutTheme(html).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  for (const [i, code] of scripts.entries()) {
    const file = path.join(w.base, `app${i}.js`);
    fs.writeFileSync(file, code);
    assert.equal(spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).status, 0);
  }
  const p = openPage(html);
  assert.equal(p.config.version, listVersion(fs.readFileSync(r.listFile)));
  assert.match(p.config.version, /^[0-9a-f]{64}$/);
  assert.equal(p.config.listPlace, slash(w.results));
  assert.equal(p.numbers.length, 2);
  assert.deepEqual(p.build().count, { checked: 0, skipped: 0, left: 2 });
});

test('選ぶ画面の指摘の一覧から作る文を、このスキルの読む側と fixing-ui-against-design-md の読む側の両方が、同じに読む(案、値、直さない理由)', { skip: AJV_SKIP || (!fs.existsSync(FIXING) && 'fixing-ui-against-design-md のフォルダがない') }, () => {
  const w = mk();
  // パスの中に、数字、丸括弧、句点を持つ結果のフォルダにする
  w.results = path.join(w.base, '結果 (12)。3、4 件');
  fs.mkdirSync(w.results);
  const r = firstRound(w, [finding(w, 'Colors-01', 7), finding(w, 'Colors-01', 9, { fix_after: 'x9: v9; maxlength="20"' })]);
  const p = openPage(fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8'));
  const plan = p.open.find((e) => e.options > 0).number;
  const valued = p.open.find((e) => e.needsValue).number;
  const skip = p.numbers.find((n) => n !== plan && n !== valued);
  for (const n of p.numbers) if (n !== skip) p.state.checked[n] = true;
  p.state.plan[plan] = 2;
  p.state.value[valued] = '80';
  p.state.skip[skip] = '1 件だけ（2 を直して。勧める案で) :) 80 で直す';
  const got = readBoth(w, r.listFile, p.build().text);
  assert.deepEqual(got.fix.map((x) => x.number).sort((a, b) => a - b), p.numbers.filter((n) => n !== skip));
  assert.equal(got.fix.find((x) => x.number === plan).plan, 2);
  assert.equal(got.fix.find((x) => x.number === valued).value, 80);
  assert.ok(readJson(path.join(w.base, '選んだ指摘の中身.json')).find((x) => x.number === valued).fix_after.includes('80'));
  assert.deepEqual(got.skip, [{ ...identitiesOf(readJson(r.listFile)).find((x) => x.number === skip), reason: '1 件だけ「2 を直して。勧める案で」 :」 80 で直す' }]);
  assert.equal(got.勧める案で, undefined);
});

test('チェックを入れなかった指摘は、直す番号にも直さない番号にも入らない', { skip: AJV_SKIP || (!fs.existsSync(FIXING) && 'fixing-ui-against-design-md のフォルダがない') }, () => {
  const w = mk();
  const r = firstRound(w, [finding(w, 'Colors-01', 7), finding(w, 'Colors-01', 9)]);
  const p = openPage(fs.readFileSync(path.join(w.results, '指摘の一覧.html'), 'utf8'));
  const picked = p.open.filter((e) => !e.options && !e.needsValue).slice(0, 2).map((e) => e.number);
  for (const n of picked) p.state.checked[n] = true;
  const got = readBoth(w, r.listFile, p.build().text);
  assert.deepEqual(got.fix.map((x) => x.number).sort((a, b) => a - b), picked);
  assert.deepEqual(got.skip, []);
});

test('調べ直しの HTML が作る文の 1 行目は、指摘の一覧.json を持つ結果のフォルダで、今回の突き合わせで見つからなかった前の回の写しを選ばせず、両方の読む側が読む', { skip: AJV_SKIP || (!fs.existsSync(FIXING) && 'fixing-ui-against-design-md のフォルダがない') }, () => {
  const w = mk();
  firstRound(w);
  const r2 = round(w, { recheck: true });
  assert.equal(checkAndWrite(w, r2, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 12)]).status, 0);
  assert.equal(renderAll(w, r2).status, 0);
  const p = openPage(fs.readFileSync(path.join(r2.target, '調べ直しの結果.html'), 'utf8'));
  assert.equal(p.numbers.length, 2);
  for (const n of p.numbers) p.state.checked[n] = true;
  for (const e of p.open) if (e.options > 0) p.state.plan[e.number] = 1;
  const text = p.build().text;
  assert.equal(text.split('\n')[0], `${slash(w.results)} の指摘を直して。`);
  assert.equal(readBoth(w, r2.listFile, text).fix.length, 2);
});

test('値が要る指摘は、値を入れないと文を作らず、値を入れると「7 は 80 で直して」の形の文を作る', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  const model = buildModel(r.tmp);
  model.list = model.list.slice(0, 1).map((f) => ({ ...f, needs_value: '値' }));
  const p = openPage(renderHtml(model));
  const n = p.numbers[0];
  p.state.checked[n] = true;
  assert.equal(p.build().text, '');
  p.state.value[n] = '0';
  assert.equal(p.build().text, '');
  p.state.value[n] = '80';
  assert.equal(p.build().text.split('\n').at(-1), `${n} は 80 で直して。`);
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

test('画面で確かめていない規則は、画面のパスがないとき、開いたあとに出る部品、動き、色の比が決まらないときの理由を書く', { skip: AJV_SKIP }, () => {
  const w = mk();
  const written = (urls) => {
    const r = round(w, { urls });
    assert.equal(checkAndWrite(w, r, []).status, 0);
    const file = path.join(r.tmp, 'DESIGN.mdの規則の一覧.json');
    const design = readJson(file);
    const base = design.rules.find((x) => x.id === 'Colors-01');
    const rule = (id, section, where, text) => ({ ...base, id, section, where, text, pass_example: '', fail_example: '' });
    // 規則の番号は DESIGN.md にある番号でないと確かめに落ちるため、番号は元の一覧から取る
    const ids = design.rules.map((x) => x.id);
    design.rules = [rule(ids[0], 'Colors', '画面', '色'), rule(ids[1], 'Motion', 'コードと画面', '動き'), rule(ids[2], 'Layout', 'コードと画面', 'ホバーしたときの色')];
    fs.writeFileSync(file, JSON.stringify(design));
    const x = writeList(r.tmp);
    assert.equal(x.status, 0, x.stderr);
    return { ids, rows: readJson(r.listFile).runs[0].properties.画面で確かめていない規則 };
  };
  const none = written([]);
  assert.equal(none.rows.length, 3);
  assert.ok(none.rows.every((t) => t.理由 === '画面のパスがない'));
  const some = written(['/a']);
  assert.ok(some.rows.some((t) => t.規則の番号 === some.ids[1] && t.理由.startsWith('動き')));
  assert.ok(some.rows.some((t) => t.理由.includes('開いたあとに出る部品(語「ホバー」)')));
});

test('読めないファイルがあるときは、references/勧める案を足す.sql が終了コード 2 と標準エラーの 2 行で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = firstRound(w);
  fs.rmSync(path.join(r.tmp, '勧める案.json'));
  const x = recommend(r.tmp, r.listFile);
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
  for (const x of [run('compare-findings.mjs', r.tmp), writeList(r.tmp)]) assert.equal(x.status, 0, x.stderr);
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
