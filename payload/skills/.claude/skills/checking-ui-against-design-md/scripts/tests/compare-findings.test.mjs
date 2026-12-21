#!/usr/bin/env node
// 目的: compare-findings.mjs が、今の回のまとめた指摘と前の回の一覧を指紋で突き合わせて、前の回と比べた状態(新しく出た、変わらない、変わった、なくなった)と、直さないと決めた箇所の一覧との突き合わせを付けることを確かめる。直さないと決めた記録が、コードが変わらない限り、調べ直しを重ねても残り、引用がなくなったときだけ消えることも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の compare-findings.mjs ほか、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileQuote } from '../fingerprint.mjs';
import { displayOf } from '../list-sarif.mjs';
import { world, round, finding, checkAndWrite, run, resultsOf, readJson, DESIGN_LINES } from './helper.mjs';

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
  assert.equal(run('check-list-json.mjs', r2.listFile, w.design, w.proj).status, 0, '消えた規則の結果があっても、一覧は確かめに合う');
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

test('直さないと決めた箇所の一覧が前の版の形(配列)のときは、終了コード 1 で止まる', () => {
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
