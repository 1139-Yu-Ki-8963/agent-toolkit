#!/usr/bin/env node
// 目的: compare-findings.mjs が、今の回のまとめた指摘と前の回の一覧を指紋で突き合わせて、前の回と比べた状態(新しく出た、変わらない、変わった、なくなった)と、直さないと決めた箇所の一覧との突き合わせを付けることを確かめる。直さないと決めた記録が、コードが変わらない限り、調べ直しを重ねても残り、引用がなくなったときだけ消えることも確かめる。前の回の指摘の当て方(指紋の 3 回りの順、直した記録にある番号の扱い、引用の id と name などの値での当て方)も確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の compare-findings.mjs ほか、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileQuote } from '../../../共通/scripts/fingerprint.mjs';
import { displayOf, fingerprintHash, fingerprintIn } from '../list-sarif.mjs';
import { compareRounds, pairByFingerprint, pairUnfixed } from '../compare-findings.mjs';
import { world, round, finding, checkAndWrite, run, resultsOf, readJson, DESIGN_LINES, checkList } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('compare'); worlds.push(w); return w; };
const byLine = (results, line) => results.find((r) => r.locations?.[0]?.physicalLocation.region.startLine === line);
const recordsFile = (w) => path.join(w.proj, 'ui-check-results', '直さないと決めた箇所の一覧.json');
const writeRecords = (w, rec) => { fs.mkdirSync(path.dirname(recordsFile(w)), { recursive: true }); fs.writeFileSync(recordsFile(w), JSON.stringify(rec)); };
const record = (n, line, rule, extra = {}) => {
  const quote = `x${line}: v${line};`;
  return { 指摘の番号: n, 引用: quote, 規則: rule, 理由: '決まりの外', 指紋: fileQuote('a.css', quote), 決めた日: '2026-12-01', ファイル: 'a.css', 行: line, ...extra };
};

test('最初の突き合わせは、すべて新しく出たで、番号は 1 から付き、直さない記録との照合はなしになる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3), finding(w, 'Layout-01', 5)]);
  assert.equal(out.status, 0, out.stderr);
  const rs = resultsOf(r.listFile);
  assert.deepEqual(rs.map((x) => x.properties.number), [1, 2]);
  assert.ok(rs.every((x) => x.properties['前の回との比較'] === '新しく出た' && x.properties['直さない記録との照合'] === 'なし'));
  assert.deepEqual(out.compare.new, [1, 2]);
  assert.equal(out.compare.remaining_count, 2);
});

test('前の回と指紋が同じ結果は、変わらないか変わった(規則か重さが違う)で、番号を前のまま持つ。同じ指紋で説明の文だけが違っても、変わらない', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 5), finding(w, 'Colors-02', 7)]);
  const r2 = round(w, { recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 3, { problem: '言い換えた問題' }), finding(w, 'Layout-01', 5), finding(w, 'Colors-01', 7)]);
  assert.equal(out.status, 0, out.stderr);
  const rs = resultsOf(r2.listFile);
  assert.equal(byLine(rs, 3).properties['前の回との比較'], '変わらない');
  assert.equal(byLine(rs, 5).properties['前の回との比較'], '変わった');
  assert.equal(byLine(rs, 7).properties['前の回との比較'], '変わった');
  // 書いた順によらず、同じ集まりかを比べるため、並べ替える。
  assert.deepEqual(rs.map((x) => x.properties.number).sort(), [1, 2, 3]);
  assert.equal(byLine(rs, 5).properties['前の回の番号'], 2);
  assert.equal(displayOf(byLine(rs, 5).properties).note, '規則か重さが変わった');
});

test('前の回にあって今回ない結果は、なくなったで、前の回の写しを残し、範囲の外、規則が消えた、直した記録にある、残っているの印を付ける', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w, { pairs: ['a.css', 'b.css'] });
  const f = (id, line, file) => finding(w, id, line, file ? { file, quote: `y${line}: w${line};` } : {});
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3), f('Colors-01', 2, 'b.css'), finding(w, 'Layout-01', 7), finding(w, 'Motion-01', 9), finding(w, 'Components-01', 11), finding(w, 'Colors-01', 14)]);
  const before = resultsOf(r1.listFile);
  const num = (line, file = 'a.css') => before.find((x) => x.locations[0].physicalLocation.artifactLocation.uri === file && x.locations[0].physicalLocation.region.startLine === line).properties.number;
  // 直しのスキルが、Layout-01 の指摘を直したと記録する
  fs.writeFileSync(path.join(w.results, '直した行.json'), JSON.stringify({ target: r1.listFile, fixed_numbers: [num(7)], files: [{ path: path.join(w.proj, 'a.css'), file: 'a.css', lines: [[7, 7]] }] }));
  // Components-01 の規則を DESIGN.md から消す
  fs.writeFileSync(w.design, DESIGN_LINES.filter((l) => !l.includes('Components-01')).join('\n'));
  const r2 = round(w, { pairs: ['a.css'], recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 12)]);
  assert.equal(out.status, 0, out.stderr);
  const rs = resultsOf(r2.listFile);
  const gone = rs.filter((x) => x.properties['前の回との比較'] === 'なくなった');
  const label = (n) => displayOf(rs.find((x) => x.properties.number === n).properties).label;
  assert.equal(gone.length, 5);
  assert.equal(label(num(2, 'b.css')), '範囲の外');
  assert.equal(label(num(7)), '直った');
  assert.equal(label(num(9)), '残っている');
  assert.equal(displayOf(rs.find((x) => x.properties.number === num(9)).properties).note, '直していないが、今回の突き合わせでは見つからなかった');
  assert.equal(label(num(11)), '規則が消えた');
  assert.equal(label(num(14)), '残っている');
  const added = byLine(rs, 12);
  assert.equal(added.properties['前の回との比較'], '新しく出た');
  assert.ok(added.properties.number > 6, '新しい番号は、前の回の最大の番号の続き');
  assert.equal(added.properties['直しで書き換えた行'], false);
  assert.equal(checkList(r2.listFile, w.design, w.proj).status, 0, '消えた規則の結果があっても、一覧は確かめに合う');
});

test('直した行と重なる新しい結果は、直しで書き換えた行になり、件数の new_on_fixed_lines に入る', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
  fs.writeFileSync(path.join(w.results, '直した行.json'), JSON.stringify({ target: r1.listFile, fixed_numbers: [1], files: [{ path: path.join(w.proj, 'a.css'), file: 'a.css', lines: [[12, 13]] }] }));
  const r2 = round(w, { recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 12), finding(w, 'Colors-01', 15)]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.compare.new_on_fixed_lines, [2]);
  assert.deepEqual(out.compare.new_on_other_lines, [3]);
  assert.equal(displayOf(byLine(resultsOf(r2.listFile), 12).properties).label, '新しく出た(直しで書き換えた行)');
});

test('直さないと決めた記録は、コードが変わらない限り、調べ直しを 2 回重ねても残り、引用がファイルからなくなった回に、当たらなくなった記録として出て、一覧から消える', { skip: AJV_SKIP }, () => {
  const w = mk();
  writeRecords(w, { 記録: [record(1, 8, 'Layout-01')], 場所の決まらない記録: [{ 指摘の番号: 2, 引用: 'file:///a.html の 右上のボタン', 規則: 'Colors-01', 理由: '画面の外', 指紋: fileQuote('', 'file:///a.html の 右上のボタン'), 決めた日: '2026-12-01' }] });
  const r1 = round(w);
  assert.equal(checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]).status, 0);
  for (let i = 0; i < 2; i++) {
    const r = round(w, { recheck: true });
    const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(resultsOf(r.listFile).filter((x) => x.properties['前の回との比較'] === 'なくなった'), []);
    assert.deepEqual(readJson(r.listFile).runs[0].properties.当たらなくなった直さない記録, []);
    const rec = readJson(recordsFile(w));
    assert.equal(rec.記録.length, 1, `${i + 1} 回目の調べ直しのあとも、記録が残る`);
    assert.equal(rec.場所の決まらない記録.length, 1);
  }
  // 8 行目の文を、ファイルから消す
  w.writeFile('a.css', fs.readFileSync(path.join(w.proj, 'a.css'), 'utf8').replace('x8: v8;', 'changed;'));
  const r = round(w, { recheck: true });
  const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
  assert.equal(out.status, 0, out.stderr);
  const gone = readJson(r.listFile).runs[0].properties.当たらなくなった直さない記録;
  assert.equal(gone.length, 1);
  assert.equal(gone[0].指摘の番号, 1);
  const rec = readJson(recordsFile(w));
  assert.deepEqual(rec.記録, []);
  assert.equal(rec.場所の決まらない記録.length, 1, '場所の決まらない記録は、消さない');
});

test('指紋が記録と同じ結果は、規則が同じなら直さないと決めた、違えば別の決まりの指摘になり、どちらも選べる表示にならない', { skip: AJV_SKIP }, () => {
  const w = mk();
  writeRecords(w, { 記録: [record(1, 8, 'Layout-01')], 場所の決まらない記録: [] });
  const r = round(w);
  const out = checkAndWrite(w, r, [finding(w, 'Layout-01', 8), finding(w, 'Colors-01', 8, { fix_after: '違う直し' })]);
  assert.equal(out.status, 0, out.stderr);
  const rs = resultsOf(r.listFile);
  const same = rs.find((x) => x.ruleId === 'Layout-01');
  const other = rs.find((x) => x.ruleId === 'Colors-01');
  assert.equal(same.properties['直さない記録との照合'], '直さないと決めた');
  assert.equal(other.properties['直さない記録との照合'], '別の決まりの指摘');
  assert.equal(displayOf(other.properties).label, '直さないと決めた箇所への、別の決まりの指摘');
  assert.equal(out.compare.remaining_count, 0);
});

test('同じ箇所を 2 つの規則が指摘すると、指紋が同じ結果が 2 件並び、調べ直しで、それぞれ規則を見て前の回の番号に当たる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 6, { fix_after: 'a' }), finding(w, 'Layout-01', 6, { fix_after: 'b' })]);
  const first = resultsOf(r1.listFile);
  assert.equal(first.length, 2);
  assert.equal(first[0].partialFingerprints['fileQuote/v1'], first[1].partialFingerprints['fileQuote/v1']);
  const r2 = round(w, { recheck: true });
  checkAndWrite(w, r2, [finding(w, 'Layout-01', 6, { fix_after: 'b' }), finding(w, 'Colors-01', 6, { fix_after: 'a' })]);
  const second = resultsOf(r2.listFile);
  // 書いた順によらず、同じ集まりかを比べるため、並べ替える。
  assert.deepEqual(second.map((x) => [x.ruleId, x.properties.number, x.properties['前の回との比較']]).sort(), first.map((x) => [x.ruleId, x.properties.number, '変わらない']).sort());
});

test('前の回の一覧が形に合わないときは、終了コード 1 と理由の 2 行で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
  fs.writeFileSync(r1.listFile, JSON.stringify([{ number: 1 }]));
  const r2 = round(w, { recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 3)]);
  assert.equal(out.step, 'compare');
  assert.equal(out.status, 1);
  assert.match(out.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('直さないと決めた箇所の一覧が前の版の形(配列)のときは、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  writeRecords(w, [record(1, 8, 'Layout-01')]);
  const out = checkAndWrite(w, round(w), [finding(w, 'Colors-01', 3)]);
  assert.equal(out.step, 'compare');
  assert.equal(out.status, 1);
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run('compare-findings.mjs');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('直した行.json が直した行の形に合わないときは、終了コード 1 で止まる(読む直前の形の確かめ)', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
  fs.writeFileSync(path.join(w.results, '直した行.json'), JSON.stringify({ target: r1.listFile, fixed_numbers: ['1'], files: [] }));
  const r2 = round(w, { recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 3)]);
  assert.equal(out.step, 'compare');
  assert.equal(out.status, 1);
  assert.match(out.stderr, /直した行の形に合わない/);
});

// ここから、前の回の指摘の当て方。架空の結果 1 件(指紋は、ファイルと引用から作る)
const result = (number, ruleId, quote, { file = 'form.html', related = [], ...props } = {}) => ({
  ruleId, level: 'error', message: { text: '問題' },
  locations: [{ physicalLocation: { artifactLocation: { uri: file }, region: { snippet: { text: quote }, startLine: 1, endLine: 1 } } }],
  partialFingerprints: { 'fileQuote/v1': fileQuote(file, quote) },
  properties: { number, ...(related.length > 0 ? { related_rules: related } : {}), ...props },
});
const wrapCur = (list) => list.map((res) => ({ f: {}, res }));
const numbers = (matched) => matched.map((p) => p?.properties.number ?? null);
const fixedNumbers = (...n) => ({ numbers: new Set(n), files: [] });
const byPrint = (cur, prev, fixed = null) => numbers(pairByFingerprint(wrapCur(cur), prev, new Set(), fixed));
const byPart = (cur, prev, fixed = null) => numbers(pairUnfixed(wrapCur(cur), cur.map(() => null), prev, new Set(), fixed));
// 直した行.json を書く
const writeFixed = (w, r, file, fixed, lines) => fs.writeFileSync(path.join(w.results, '直した行.json'), JSON.stringify({ target: r.listFile, fixed_numbers: fixed, files: [{ path: path.join(w.proj, file), file, lines }] }));

// 直した行.json の新しい形の 1 件(番号と指紋と規則)
const point = (r, number) => { const e = resultsOf(r.listFile).find((x) => x.properties.number === number); return { number, fingerprint: fingerprintIn(e), ruleId: e.ruleId }; };

test('直した指摘と同じ行に別の規則の指摘が出ても、直した指摘は直ったで、別の規則の指摘は新しい番号になる。直した行.json は、新しい形でも前の形(番号だけ)でも、同じ結果になる', { skip: AJV_SKIP }, () => {
  for (const fixedOf of [() => 1, (r) => point(r, 1)]) {
    const w = mk();
    const r1 = round(w);
    checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
    writeFixed(w, r1, 'a.css', [fixedOf(r1)], [[3, 3]]);
    const r2 = round(w, { recheck: true });
    const out = checkAndWrite(w, r2, [finding(w, 'Layout-01', 3)]);
    assert.equal(out.status, 0, out.stderr);
    const rs = resultsOf(r2.listFile);
    assert.deepEqual(rs.map((x) => [x.properties.number, x.ruleId, displayOf(x.properties).label]), [[1, 'Colors-01', '直った'], [2, 'Layout-01', '新しく出た(直しで書き換えた行)']]);
    assert.deepEqual(out.compare.fixed, [1]);
    assert.deepEqual(out.compare.remaining, []);
  }
});

test('直した行.json の番号と指紋と規則が、前の回の一覧の同じ指摘を指さないときは、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 5)]);
  writeFixed(w, r1, 'a.css', [{ ...point(r1, 1), number: 2 }], [[3, 3]]);
  const out = checkAndWrite(w, round(w, { recheck: true }), [finding(w, 'Colors-01', 5)]);
  assert.equal(out.step, 'compare');
  assert.equal(out.status, 1);
  assert.match(out.stderr, /^理由: .+直した指摘が、前の回の一覧 .+とつながらない.+\nユーザーが次にすること: .+/);
});

test('前の回の一覧と直さない記録が、前の版の指紋の名前(どの作り方も fileQuote/v1)でも、画面の指摘と行だけの指摘が前の番号に当たり、直さない記録にも当たる', () => {
  const w = mk();
  const f = (over) => ({ number: 1, rule_id: 'Colors-01', rule_line: 10, rule_viewpoint: 'Colors-01: 規則の文', weight: '直す', file: 'a.css', line: 3, line_end: 3, quote: '', occurrence: 1, problem: '問題', fix_before: '', fix_after: 'x', fix_reason: '理由', decision_needed: false, kind: 'replace', checked_by: ['code'], single: false, ...over });
  const screen = (area) => f({ file: '', line: 0, url: 'http://localhost:3000/', photo_area: area, width: [375], photo: ['p.png'], file_guessed: false });
  const findings = [f({ quote: 'x3: v3;' }), { ...screen('右上のボタン'), number: 2 }, { ...f({ line: 7 }), number: 3 }, { ...screen('左下の欄'), number: 4 }];
  const go = (previous, records) => compareRounds({ findings, previous, records, fixedRecord: null, tmp: w.base, root: w.proj, design: new Set(['Colors-01']), checked: new Set(['a.css']), urls: ['http://localhost:3000/'], resultsDir: w.results });
  const none = { 記録: [], 場所の決まらない記録: [] };
  const first = go(null, none);
  assert.deepEqual(first.results.map((x) => Object.keys(x.partialFingerprints)[0]), ['fileQuote/v1', 'screenPlace/v1', 'fileLine/v1', 'screenPlace/v1']);
  const oldName = (x) => `fileQuote/v1:${fingerprintHash(fingerprintIn(x))}`;
  const old = structuredClone(first.results).map((x) => ({ ...x, partialFingerprints: { 'fileQuote/v1': oldName(x) } }));
  const records = { ...none, 場所の決まらない記録: [{ 指摘の番号: 4, 引用: 'http://localhost:3000/ の 左下の欄', 規則: 'Colors-01', 理由: '理由', 指紋: oldName(first.results[3]), 決めた日: '2026-12-01' }] };
  const second = go({ runs: [{ tool: { driver: { rules: first.rules } }, results: old }] }, records);
  assert.deepEqual(second.results.map((x) => [x.properties.number, x.properties['前の回との比較'], x.properties['直さない記録との照合']]), [[1, '変わらない', 'なし'], [2, '変わらない', 'なし'], [3, '変わらない', 'なし'], [4, '変わらない', '直さないと決めた']]);
  assert.deepEqual(second.results.map((x) => fingerprintIn(x)), first.results.map((x) => fingerprintIn(x)), '今の回の一覧は、新しい名前で書く');
});

test('直した記録にある指摘と、指紋も規則も同じ指摘が今の回にあれば、残っているで、番号を前のまま持つ', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
  writeFixed(w, r1, 'a.css', [1], [[3, 3]]);
  const r2 = round(w, { recheck: true });
  const out = checkAndWrite(w, r2, [finding(w, 'Colors-01', 3)]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(resultsOf(r2.listFile).map((x) => [x.properties.number, displayOf(x.properties).label]), [[1, '残っている']]);
  assert.deepEqual(out.compare.fixed, []);
});

test('直していない指摘は、同じ行の別の属性が変わって指紋が変わっても、前の番号のままで、変わらないになる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const before = '<input id="mail" name="mail" type="email" class="h-8 text-sm">';
  const now = '<input id="mail" name="mail" type="email" class="h-12 text-sm">';
  w.writeFile('form.html', `<form>\n${before}\n</form>\n`);
  const at = (id, quote) => finding(w, id, 2, { file: 'form.html', quote, fix_after: `fixed ${id}` });
  const r1 = round(w, { pairs: ['form.html'] });
  assert.equal(checkAndWrite(w, r1, [at('Layout-01', before), at('Colors-01', before)]).status, 0);
  const num = (id) => resultsOf(r1.listFile).find((x) => x.ruleId === id).properties.number;
  const [fixedNumber, left] = [num('Layout-01'), num('Colors-01')];
  // 直しのスキルが、Layout-01 の指摘だけを直し、同じ行の class を書き換える
  w.writeFile('form.html', `<form>\n${now}\n</form>\n`);
  writeFixed(w, r1, 'form.html', [fixedNumber], [[2, 2]]);
  const r2 = round(w, { pairs: ['form.html'], recheck: true });
  const out = checkAndWrite(w, r2, [at('Colors-01', now)]);
  assert.equal(out.status, 0, out.stderr);
  const rs = resultsOf(r2.listFile);
  assert.equal(rs.length, 2);
  const same = rs.find((x) => x.ruleId === 'Colors-01');
  assert.equal(same.properties.number, left);
  assert.equal(same.properties['前の回との比較'], '変わらない');
  assert.deepEqual(out.compare.fixed, [fixedNumber]);
  assert.deepEqual(out.compare.new, []);
});

test('指紋が同じ指摘は、並びの順によらず、規則が同じものを、まとめた規則が同じものより先に当てる', () => {
  const prev = [result(1, 'Colors-01', 'q')];
  const same = result(1, 'Colors-01', 'q');
  const related = result(2, 'Layout-01', 'q', { related: ['Colors-01'] });
  assert.deepEqual(byPrint([related, same], prev), [null, 1]);
  assert.deepEqual(byPrint([same, related], prev), [1, null]);
});

test('指紋が同じ指摘は、並びの順によらず、まとめた規則が同じものを、規則が違うものより先に当てる', () => {
  const prev = [result(1, 'Colors-01', 'q', { related: ['Motion-01'] })];
  const related = result(1, 'Layout-01', 'q', { related: ['Motion-01'] });
  const other = result(2, 'Components-01', 'q');
  assert.deepEqual(byPrint([other, related], prev), [null, 1]);
  assert.deepEqual(byPrint([related, other], prev), [1, null]);
});

test('指紋が同じ前の回の指摘が 3 件あるとき、3 回りの順で 1 件ずつ当たり、1 度当てた前の回の指摘は 2 度使わない', () => {
  const prev = [result(1, 'Colors-01', 'q'), result(2, 'Layout-01', 'q', { related: ['Motion-01'] }), result(3, 'Typography-01', 'q')];
  const same = result(1, 'Colors-01', 'q');
  const related = result(2, 'Motion-01', 'q');
  const other = result(3, 'Components-01', 'q');
  assert.deepEqual(byPrint([other, related, same], prev), [3, 2, 1]);
  assert.deepEqual(byPrint([same, related, other], prev), [1, 2, 3]);
  assert.deepEqual(byPrint([same, same], [prev[0]]), [1, null]);
});

test('直した記録にある番号の指摘には、指紋が同じでも規則が違う指摘を当てず、規則が同じか、まとめた規則が同じ指摘は当てる', () => {
  const prev = [result(1, 'Colors-01', 'q', { related: ['Motion-01'] })];
  assert.deepEqual(byPrint([result(1, 'Layout-01', 'q')], prev, fixedNumbers(1)), [null]);
  assert.deepEqual(byPrint([result(1, 'Layout-01', 'q')], prev, fixedNumbers(2)), [1], '直した記録にない番号には当てる');
  assert.deepEqual(byPrint([result(1, 'Layout-01', 'q')], prev, null), [1], '直した記録がないときも当てる');
  assert.deepEqual(byPrint([result(1, 'Colors-01', 'q')], prev, fixedNumbers(1)), [1]);
  assert.deepEqual(byPrint([result(1, 'Motion-01', 'q')], prev, fixedNumbers(1)), [1]);
});

test('2 段目は、同じ name のラジオボタンを、並びの順によらず value で分けて当てる', () => {
  const radio = (n, value, cls) => result(n, 'Colors-01', `<input type="radio" name="plan" value="${value}" class="${cls}">`);
  const prev = [radio(1, 'light', 'a'), radio(2, 'full', 'a')];
  assert.deepEqual(byPart([radio(1, 'full', 'b'), radio(2, 'light', 'b')], prev), [2, 1]);
  assert.deepEqual(byPart([radio(1, 'other', 'b')], prev), [null]);
});

test('2 段目は、type が違う部品には当てず、属性の並びと引用符の違いは同じ値として当てる', () => {
  const prev = [result(1, 'Colors-01', '<input type="text" id="tel" class="a">')];
  assert.deepEqual(byPart([result(1, 'Colors-01', '<input type="tel" id="tel" class="b">')], prev), [null]);
  assert.deepEqual(byPart([result(1, 'Colors-01', "<input class='b' id='tel' type=text>")], prev), [1]);
});

test('2 段目は、直した記録にある番号の指摘には当てない', () => {
  const prev = [result(1, 'Colors-01', '<input id="mail" class="a">')];
  const cur = [result(1, 'Colors-01', '<input id="mail" class="b">')];
  assert.deepEqual(byPart(cur, prev, fixedNumbers(1)), [null]);
  assert.deepEqual(byPart(cur, prev, fixedNumbers(2)), [1]);
  assert.deepEqual(byPart(cur, prev, null), [1], '直した記録がないときも当てる');
});

test('2 段目は、規則が違う指摘と、ファイルが違う指摘には当てない', () => {
  const prev = [result(1, 'Colors-01', '<input id="mail" class="a">')];
  const now = '<input id="mail" class="b">';
  assert.deepEqual(byPart([result(1, 'Layout-01', now)], prev), [null]);
  assert.deepEqual(byPart([result(1, 'Layout-01', now, { related: ['Colors-01'] })], prev), [null], 'まとめた規則は見ない');
  assert.deepEqual(byPart([result(1, 'Colors-01', now, { file: 'other.html' })], prev), [null]);
});

test('2 段目は、空でない id も name も持たない引用には当てない', () => {
  const pair = (attrs) => byPart([result(1, 'Colors-01', `<input ${attrs} class="b">`)], [result(1, 'Colors-01', `<input ${attrs} class="a">`)]);
  assert.deepEqual(pair('type="radio" value="light"'), [null]);
  assert.deepEqual(pair('id="" name=" " type="text"'), [null]);
  assert.deepEqual(pair('id="" name="mail"'), [1]);
  assert.deepEqual(byPart([result(1, 'Colors-01', 'color: blue;')], [result(1, 'Colors-01', 'color: red;')]), [null]);
});

test('2 段目は、data-id と data-name のような別の属性の名前の一部と、別の属性の値の中の文を、id と name に数えない', () => {
  const pair = (attrs) => byPart([result(1, 'Colors-01', `<div ${attrs} class="b">`)], [result(1, 'Colors-01', `<div ${attrs} class="a">`)]);
  assert.deepEqual(pair('data-id="x"'), [null]);
  assert.deepEqual(pair('data-name="x"'), [null]);
  assert.deepEqual(pair('title="例: name=x と id=y"'), [null]);
  assert.deepEqual(pair('onClick={() => { open({ id: 1 }); name = 2; }}'), [null]);
  // 比べる式(===)は、属性ではない
  assert.deepEqual(byPart([result(1, 'Colors-01', "{open && name === 'b' && <p className=\"b\">}")], [result(1, 'Colors-01', "{open && name === 'a' && <p className=\"a\">}")]), [null]);
  // data-id の値が違っても、id が同じなら当てる
  assert.deepEqual(byPart([result(1, 'Colors-01', '<div id="card" data-id="2">')], [result(1, 'Colors-01', '<div id="card" data-id="1">')]), [1]);
});

test('2 段目は、JSX の式の値を持つ id と name も読む', () => {
  const field = (n, id, cls) => result(n, 'Colors-01', `<input className="${cls}" onChange={(e) => { set({ v: e.target.value }); }} id={\`row-\${${id}}\`} />`);
  assert.deepEqual(byPart([field(1, 'b', 'y'), field(2, 'a', 'y')], [field(1, 'a', 'x'), field(2, 'b', 'x')]), [2, 1]);
});

test('2 段目は、引用がない指摘の、引用の代わりの文を読まない', () => {
  const url = 'http://localhost:3000/';
  const screen = (n, width) => result(n, 'Colors-01', `${url} の input[type=text] name=mail ${width}`, { 画面: { url } });
  assert.deepEqual(byPart([screen(1, 320)], [screen(1, 640)]), [null]);
  const insert = (n, cls) => { const line = `<input id="mail" class="${cls}">`; return result(n, 'Colors-01', line, { kind: 'insert', insert_after: line }); };
  assert.deepEqual(byPart([insert(1, 'b')], [insert(1, 'a')]), [null]);
});

test('2 段目は、1 段目で当たった今の回の指摘を変えず、1 度当てた前の回の指摘を 2 度使わない', () => {
  const prev = [result(1, 'Colors-01', '<input id="mail" class="a">'), result(2, 'Colors-01', '<input id="mail" class="b">')];
  const cur = wrapCur([result(1, 'Colors-01', '<input id="mail" class="c">'), prev[0], result(3, 'Colors-01', '<input id="mail" class="d">')]);
  const used = new Set();
  const matched = pairByFingerprint(cur, prev, used, null);
  assert.deepEqual(numbers(matched), [null, 1, null]);
  assert.deepEqual(numbers(pairUnfixed(cur, matched, prev, used, null)), [2, 1, null]);
});
