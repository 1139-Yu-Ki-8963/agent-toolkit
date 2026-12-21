#!/usr/bin/env node
// 目的: list-sarif.mjs の、指紋の作り方(コードの指摘は、ファイルと引用から。引用のない画面の指摘は、URL と写真の中の場所かセレクタから)、まとめた指摘から SARIF の結果への変換と、表示用の指摘への戻し、表示の名前の決め方(前の回との比較と直さない記録との照合の組み合わせ)、一覧の版を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の list-sarif.mjs と fingerprint.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileQuote } from '../fingerprint.mjs';
import { displayOf, fingerprintOf, listVersion, listView, relUri, resultFromFinding, rulesOfFinding, today, NEW_FIXED, NEW_OTHER, OTHER } from '../list-sarif.mjs';

const code = { number: 4, rule_id: 'Colors-01', rule_line: 12, rule_viewpoint: 'Colors-01: 規則の文', weight: '直す', file: 'src/a.css', line: 3, line_end: 3, quote: 'color:  red;', occurrence: 1, problem: '問題', fix_before: 'color:  red;', fix_after: 'color: blue;', fix_reason: '理由', decision_needed: false, kind: 'replace', checked_by: ['code'], single: false };

test('指紋は、ファイルと空白をそろえた引用から作り、規則の番号を入れない', () => {
  assert.equal(fingerprintOf(code), fileQuote('src/a.css', 'color: red;'));
  assert.equal(fingerprintOf({ ...code, rule_id: 'Layout-01' }), fingerprintOf(code));
});

test('引用のない画面の指摘は、URL と写真の中の場所(なければセレクタ)から指紋を作る', () => {
  const screen = { ...code, file: '', quote: '', url: 'http://localhost:3000/', photo_area: '右上のボタン', selector: '', width: [375], photo: ['p.png'], file_guessed: false };
  assert.equal(fingerprintOf(screen), fileQuote('', 'http://localhost:3000/ の 右上のボタン'));
  assert.equal(fingerprintOf({ ...screen, photo_area: undefined, selector: '.btn' }), fileQuote('', 'http://localhost:3000/ の .btn'));
  const r = resultFromFinding(screen, '/p');
  assert.equal(r.locations, undefined);
});

test('推し量ったファイルの画面の指摘の指紋は、推し量ったファイルが変わっても同じで、行を持たない引用のない指摘は、startLine を持たない', () => {
  const screen = { ...code, quote: 'color: red;', url: 'http://localhost:3000/', photo_area: '右上のボタン', selector: '', width: [375], photo: ['p.png'], file_guessed: true };
  assert.equal(fingerprintOf(screen), fingerprintOf({ ...screen, file: 'src/other.css', line: 9 }));
  assert.equal(fingerprintOf(screen), fileQuote('', 'http://localhost:3000/ の 右上のボタン'));
  const none = resultFromFinding({ ...screen, file_guessed: false, quote: '', line: 5 }, '/p');
  assert.equal(none.locations[0].physicalLocation.region.startLine, undefined);
});

test('結果は、プロジェクトの下のファイルを相対パスと uriBaseId で、外のファイルを絶対パスで持ち、行が決まらない指摘は startLine を持たない', () => {
  assert.equal(relUri('/p/src/a.css', '/p'), 'src/a.css');
  assert.equal(relUri('/other/a.css', '/p'), '/other/a.css');
  const inside = resultFromFinding({ ...code, file: '/p/src/a.css' }, '/p');
  assert.deepEqual(inside.locations[0].physicalLocation.artifactLocation, { uri: 'src/a.css', uriBaseId: '%SRCROOT%' });
  const outside = resultFromFinding({ ...code, file: '/other/a.css' }, '/p');
  assert.deepEqual(outside.locations[0].physicalLocation.artifactLocation, { uri: '/other/a.css' });
  const noLine = resultFromFinding({ ...code, line: 0, line_end: 0 }, '/p');
  assert.equal(noLine.locations[0].physicalLocation.region.startLine, undefined);
  assert.equal(noLine.locations[0].physicalLocation.region.snippet.text, 'color:  red;');
});

test('直したあとの見た目と、変更の組の 2 件目からの変更と、照合する人で分かれた理由は、結果の properties に書かれ、表示用の指摘に戻る', () => {
  const ch = { file: 'src/b.css', before: '.t { text-align: center; }', after: '' };
  const f = { ...code, fix_after: '', after_look: '見出しの文字は中央寄せのまま', other_changes: [[ch]], split: true, split_yes: '外れる。', split_no: '対象の外。' };
  const r = resultFromFinding(f, '/p');
  assert.equal(r.properties.fix_after, '');
  assert.equal(r.properties.after_look, '見出しの文字は中央寄せのまま');
  assert.deepEqual(r.properties.other_changes, [[{ file: 'src/b.css', before: '.t { text-align: center; }', occurrence: 1, after: '' }]]);
  assert.deepEqual(r.properties['照合する人で分かれた'], { 当たる: '外れる。', 当たらない: '対象の外。' });
  r.properties['前の回との比較'] = '新しく出た';
  r.properties['直さない記録との照合'] = 'なし';
  const [v] = listView({ runs: [{ tool: { driver: { rules: rulesOfFinding(code) } }, results: [r] }] });
  assert.deepEqual([v.after_look, v.other_changes[0][0].file, v.split, v.split_yes, v.split_no], ['見出しの文字は中央寄せのまま', 'src/b.css', true, '外れる。', '対象の外。']);
  // 持たない指摘は、これらの欄を結果に書かない。
  const plain = resultFromFinding(code, '/p');
  assert.deepEqual(['after_look', 'other_changes', '照合する人で分かれた'].filter((k) => k in plain.properties), []);
});

test('まとめた指摘から作った結果を、表示用の指摘に戻すと、ファイル、行、引用、案、規則の文が同じになる(kind が insert の引用は空に戻る)', () => {
  const r = resultFromFinding(code, '/p');
  r.properties['前の回との比較'] = '新しく出た';
  r.properties['直さない記録との照合'] = 'なし';
  const sarif = { runs: [{ tool: { driver: { rules: rulesOfFinding(code) } }, results: [r] }] };
  const [v] = listView(sarif);
  assert.deepEqual([v.number, v.file, v.line, v.quote, v.fix_after, v.rule_quote, v.rule_line, v.display], [4, 'src/a.css', 3, 'color:  red;', 'color: blue;', '規則の文', 12, NEW_OTHER]);
  const ins = resultFromFinding({ ...code, kind: 'insert', quote: '', fix_before: '', insert_after: '.a {', fix_after: '.b {}' }, '/p');
  ins.properties['前の回との比較'] = '新しく出た';
  ins.properties['直さない記録との照合'] = 'なし';
  const [w] = listView({ runs: [{ tool: { driver: { rules: rulesOfFinding(code) } }, results: [ins] }] });
  assert.equal(w.quote, '');
  assert.equal(w.insert_after, '.a {');
});

test('表示の名前は、直さない記録との照合、前の回との比較、各印の順に決まる', () => {
  const d = (p) => displayOf({ '直さない記録との照合': 'なし', ...p });
  assert.equal(d({ '直さない記録との照合': '別の決まりの指摘', '前の回との比較': '新しく出た' }).label, OTHER);
  assert.equal(d({ '直さない記録との照合': '直さないと決めた', '前の回との比較': 'なくなった' }).label, '直さないと決めた');
  assert.equal(d({ '前の回との比較': '新しく出た', '直しで書き換えた行': true }).label, NEW_FIXED);
  assert.equal(d({ '前の回との比較': '新しく出た', '直しで書き換えた行': false }).label, NEW_OTHER);
  assert.deepEqual(d({ '前の回との比較': '変わらない' }), { label: '残っている', note: '' });
  assert.deepEqual(d({ '前の回との比較': '変わった' }), { label: '残っている', note: '規則か重さが変わった' });
  assert.equal(d({ '前の回との比較': 'なくなった', 範囲の外: true, 規則が消えた: true }).label, '範囲の外');
  assert.equal(d({ '前の回との比較': 'なくなった', 規則が消えた: true, 直した記録にある: true }).label, '規則が消えた');
  assert.equal(d({ '前の回との比較': 'なくなった', 直した記録にある: true }).label, '直った');
  assert.deepEqual(d({ '前の回との比較': 'なくなった' }), { label: '残っている', note: '直していないが、今回の突き合わせでは見つからなかった' });
});

test('一覧の版は sha256 の 16 進 64 桁で、今日の日付は環境変数で決められる', () => {
  assert.match(listVersion(Buffer.from('a')), /^[0-9a-f]{64}$/);
  assert.notEqual(listVersion(Buffer.from('a')), listVersion(Buffer.from('b')));
  assert.equal(today({ CHECKING_UI_AGAINST_DESIGN_MD_TODAY: '2026-12-04' }), '2026-12-04');
  assert.match(today({}), /^\d{4}-\d{2}-\d{2}$/);
});
