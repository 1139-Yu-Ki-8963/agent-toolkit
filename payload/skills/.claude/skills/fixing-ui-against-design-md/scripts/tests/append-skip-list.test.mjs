#!/usr/bin/env node
// 目的: append-skip-list.mjs が、直しの案の skip_rows の件を、指摘の一覧の指紋(そのまま写す)と場所と引用と決めた日つきで、直さないと決めた箇所の一覧に追加し(前の件を残し、流す前の一覧にある件と指紋と規則が同じ件は追加せず、今回の指摘どうしは番号ごとに追加する。直しで動いた件の行を合わせ、書き換わった件には書き換えたあとの件を足す。場所の決まらない指摘は「場所の決まらない記録」に置く)、書く前に共通の確かめ(形、番号が一覧と DESIGN.md にあること、引用が画面のファイルのその行にあること)に外れた追加を 1 で止め、追加する件が 0 件のときは書かず、確かめ用のフォルダを残さず、呼び出しの誤りは 2 で、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の append-skip-list.mjs と、sarif-fixture.jsと、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { toSarif, makeProject, legacyItem, fileQuote } = require('../../../共通/scripts/tests/sarif-fixture.js');
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'append-skip-list.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'append-skip-list-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 例(my-app): 指摘 4(src/a.css の 6 行目)、5(3 行目)、7(2 行目から 3 行目の複数行の引用)、8(ファイルの決まらない画面の指摘)、9(推し量ったファイルで行が決まらない画面の指摘)を持つ一覧
const items = () => [
  legacyItem(4, '直す', { rule_id: 'Accessibility-03', line: 6, quote: 'outline: none;', fix_before: 'outline: none;' }),
  legacyItem(5, '直す'),
  legacyItem(7, '直す', { line: 2, line_end: 3, quote: 'display: block;\n  color: red;', fix_before: 'display: block;' }),
  legacyItem(8, '直す', { rule_id: 'Components-02', file: '', line: 0, quote: '', fix_before: '', url: 'http://localhost:3000/', width: [375], photo_area: 'カードの右下のボタン', file_guessed: true }),
  legacyItem(9, '直す', { line: 0, url: 'http://localhost:3000/', width: [375], file_guessed: true }),
];
const make = (rows, existing, mutate) => {
  const d = fs.mkdtempSync(path.join(tmp, 'case-'));
  const project = makeProject(d);
  const folder = path.join(d, 'results');
  fs.mkdirSync(folder);
  const sarif = toSarif(items(), { project });
  if (mutate) mutate(sarif);
  fs.writeFileSync(path.join(folder, '指摘の一覧.json'), JSON.stringify(sarif));
  const work = path.join(d, 'work');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, '直しの案.json'), JSON.stringify({ folder, project, files: [], unresolved: [], skip: [...new Set(rows.map((r) => r.number))], no_recommended: [], skip_rows: rows }));
  const list = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  if (existing !== undefined) { fs.mkdirSync(path.dirname(list)); fs.writeFileSync(list, typeof existing === 'string' ? existing : JSON.stringify(existing)); }
  return { work, list, project, sarif };
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const row = (number, rule = 'Accessibility-03') => ({ number, rule, reason: '独自の表示を持つため' });
const read = (c) => JSON.parse(fs.readFileSync(c.list, 'utf8'));
const today = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

test('一覧がないときは、新しく作り、場所の決まる件を「記録」に、指紋は指摘の一覧の指紋をそのまま写し、決めた日を今日にする', { skip: AJV_SKIP }, () => {
  const c = make([row(4), row(5, 'Colors-01')]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `書いた: ${c.list}`);
  const fp = (n) => c.sarif.runs[0].results.find((x) => x.properties.number === n).partialFingerprints['fileQuote/v1'];
  assert.deepEqual(read(c), {
    記録: [
      { 指摘の番号: 4, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '独自の表示を持つため', 指紋: fp(4), 決めた日: today(), ファイル: 'src/a.css', 行: 6 },
      { 指摘の番号: 5, 引用: 'color: red;', 規則: 'Colors-01', 理由: '独自の表示を持つため', 指紋: fp(5), 決めた日: today(), ファイル: 'src/a.css', 行: 3 },
    ],
    場所の決まらない記録: [],
  });
  assert.equal(fp(4), fileQuote('src/a.css', 'outline: none;'));
});

test('ファイルか行が決まらない画面の指摘は、「場所の決まらない記録」に置く(引用は「<URL> の <場所>」か、ファイルの引用)', { skip: AJV_SKIP }, () => {
  const c = make([row(8, 'Components-02'), row(9, 'Colors-01')]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const l = read(c);
  assert.deepEqual(l.記録, []);
  assert.equal(l.場所の決まらない記録.length, 2);
  assert.equal(l.場所の決まらない記録[0].引用, 'http://localhost:3000/ の カードの右下のボタン');
  assert.equal(l.場所の決まらない記録[0].ファイル, undefined);
  assert.equal(l.場所の決まらない記録[1].引用, 'color: red;');
  assert.equal(l.場所の決まらない記録[1].ファイル, 'src/a.css');
  assert.equal(l.場所の決まらない記録[1].行, undefined);
});

test('複数行の引用の件も追加でき、行の範囲に引用がないと 1 になって書かない', { skip: AJV_SKIP }, () => {
  const c = make([row(7, 'Colors-01')]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(c).記録[0].引用, 'display: block;\n  color: red;');
  assert.equal(read(c).記録[0].行, 2);
  const bad = make([row(7, 'Colors-01')], undefined, (s) => { s.runs[0].results.find((x) => x.properties.number === 7).locations[0].physicalLocation.region.startLine = 5; });
  const r2 = run(bad.work);
  assert.equal(r2.status, 1);
  // 複数行の引用の外れの行が、件の場所と行の範囲を持つことを見る
  assert.match(r2.stderr, /\/記録\/0\/引用: src\/a\.css の 5 行から 6 行に引用がない/);
  twoLines(r2);
  assert.equal(fs.existsSync(bad.list), false);
});

test('既にある一覧は、前の件を残して、末尾に追加する。前の回の件は、今の一覧にない番号と指紋を持っていてもよい', { skip: AJV_SKIP }, () => {
  const old = { 記録: [{ 指摘の番号: 99, 引用: '.a {', 規則: 'Colors-01', 理由: '旧い理由', 指紋: fileQuote('src/old.css', 'old'), 決めた日: '2026-11-01', ファイル: 'src/old.css', 行: 3 }], 場所の決まらない記録: [] };
  const c = make([row(4)], old);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const l = read(c);
  assert.deepEqual(l.記録[0], old.記録[0]);
  assert.equal(l.記録.length, 2);
  assert.equal(l.記録[1].指摘の番号, 4);
});

test('指紋と規則が同じ件は追加せず、規則が違う件は追加する', { skip: AJV_SKIP }, () => {
  const fp = fileQuote('src/a.css', 'outline: none;');
  const old = { 記録: [{ 指摘の番号: 1, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '旧い理由', 指紋: fp, 決めた日: '2026-11-01', ファイル: 'src/a.css', 行: 6 }], 場所の決まらない記録: [] };
  const c = make([row(4), row(4, 'Layout-30')], old);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const l = read(c);
  assert.equal(l.記録.length, 2);
  assert.equal(l.記録[1].規則, 'Layout-30');
  assert.equal(l.記録[1].指紋, fp, '規則が違う件も、同じ指紋を写す');
});

test('URL と場所から作った指紋(screenPlace/v1)の件は、その名前のまま写し、前の名前(fileQuote/v1)で同じ 32 桁を持つ記録があれば追加しない', { skip: AJV_SKIP }, () => {
  const rename = (s) => { const x = s.runs[0].results.find((y) => y.properties.number === 8); x.partialFingerprints = { 'screenPlace/v1': x.partialFingerprints['fileQuote/v1'].replace('fileQuote', 'screenPlace') }; };
  const c = make([row(8, 'Components-02')], undefined, rename);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const [one] = read(c).場所の決まらない記録;
  assert.ok(one.指紋.startsWith('screenPlace/v1:'), one.指紋);
  const c2 = make([row(8, 'Components-02')], { 記録: [], 場所の決まらない記録: [{ ...one, 指紋: one.指紋.replace('screenPlace', 'fileQuote') }] }, rename);
  const r2 = run(c2.work);
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(r2.stdout.trim(), '書かなかった: 追加する件が 0 件');
});

test('追加する件が 0 件のときは書かない', { skip: AJV_SKIP }, () => {
  const fp = fileQuote('src/a.css', 'outline: none;');
  const old = { 記録: [{ 指摘の番号: 1, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '旧い理由', 指紋: fp, 決めた日: '2026-11-01', ファイル: 'src/a.css', 行: 6 }], 場所の決まらない記録: [] };
  const c = make([row(4)], old);
  const before = fs.readFileSync(c.list, 'utf8');
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '書かなかった: 追加する件が 0 件');
  assert.equal(fs.readFileSync(c.list, 'utf8'), before);
  const c2 = make([]);
  assert.equal(run(c2.work).stdout.trim(), '書かなかった: 追加する件が 0 件');
  assert.equal(fs.existsSync(c2.list), false);
});

test('規則の番号が DESIGN.md にないか、引用が画面のファイルのその行にない追加は、つながりの確かめに外れて 1 になり、書かない', { skip: AJV_SKIP }, () => {
  const c = make([row(4, 'Layout-99')]);
  const r = run(c.work);
  assert.equal(r.status, 1);
  // 外れの行が、件の場所と、ない規則の番号を持つことを見る
  assert.match(r.stderr, /\/記録\/0\/規則: 値 Layout-99 が DESIGN\.md に語としてない/);
  twoLines(r);
  assert.equal(fs.existsSync(c.list), false);
  const c2 = make([row(5, 'Colors-01')], undefined, (s) => { s.runs[0].results.find((x) => x.properties.number === 5).locations[0].physicalLocation.region.snippet.text = 'color: blue;'; });
  const r2 = run(c2.work);
  assert.equal(r2.status, 1);
  // 外れの行が、件の場所と、引用がない行を持つことを見る
  assert.match(r2.stderr, /\/記録\/0\/引用: src\/a\.css の 3 行に引用がない/);
  assert.equal(fs.existsSync(c2.list), false);
});

test('形に合わない既にある一覧(旧い配列の形、欄の抜け、JSON として読めない)は 1 で、一覧を書き換えない', () => {
  for (const bad of [[{ 指摘の番号: 1, ファイル: 'a.css', 行: 3, 引用: 'x', 規則: 'Colors-01', 理由: '旧い' }], { a: 1 }, '| 引用 | 規則の観点 | 理由 |\n', { 記録: [{ 指摘の番号: 1 }], 場所の決まらない記録: [] }]) {
    const c = make([row(4)], bad);
    const before = fs.readFileSync(c.list, 'utf8');
    const r = run(c.work);
    assert.equal(r.status, 1, JSON.stringify(bad));
    twoLines(r);
    assert.equal(fs.readFileSync(c.list, 'utf8'), before);
  }
});

test('スクリプトが書いた一時フォルダの JSON が形に外れたときは、一覧を書かずに 2 で、欄の場所の行と 2 行を出す', { skip: AJV_SKIP }, () => {
  // 外れの行が、欄の場所から始まることを見る(3 つのファイルごとに、欠けた欄か値の外れた欄)
  for (const [name, body, line] of [['元のファイルの一覧.json', '[{"path":"/a"}]', /^\/0\/backup: /m], ['直さないと決めた箇所の一覧の記録.json', '{"鍵":"x"}', /^\/鍵: /m], ['直しの案.json', '{"folder":"/r"}', /^\/project: /m]]) {
    const { work, project } = make([row(4)]);
    fs.writeFileSync(path.join(work, name), body);
    const r = run(work);
    assert.equal(r.status, 2, name);
    assert.match(r.stderr, line);
    twoLines(r);
    assert.equal(fs.existsSync(path.join(project, 'ui-check-results')), false);
  }
});

test('引数の誤りと、読めない直しの案と、一覧にない番号は 2', () => {
  const r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run(path.join(tmp, 'none'));
  assert.equal(r2.status, 2);
  twoLines(r2);
  const c = make([row(77, 'Colors-01')]);
  const r3 = run(c.work);
  assert.equal(r3.status, 2);
  twoLines(r3);
});

// 直しで中身が変わる例: 店の注文の画面(src/order.html)を、直す前の行と、直したあとの行で渡す。outside が true のときは、プロジェクトの外のファイルにし、絶対パスで指す
const { fileQuote: realQuote } = await import(pathToFileURL(path.join(path.dirname(script), 'fingerprint.mjs')));
const changed = ({ before, after, found, rows, prior = [], eol = '\n', outside = false, revert = false }) => {
  const d = fs.mkdtempSync(path.join(tmp, 'changed-'));
  const project = makeProject(d);
  const file = outside ? path.join(d, 'shared', 'order.html') : path.join(project, 'src', 'order.html');
  const uri = outside ? file : 'src/order.html';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const folder = path.join(d, 'results'), work = path.join(d, 'work');
  fs.mkdirSync(folder);
  fs.mkdirSync(path.join(work, '元のファイル'), { recursive: true });
  const findings = found.map(([number, line, extra]) => legacyItem(number, '直す', { rule_id: 'Components-02', file: uri, line, quote: before[line - 1].trim(), ...extra }));
  fs.writeFileSync(path.join(folder, '指摘の一覧.json'), JSON.stringify(toSarif(findings, { project })));
  fs.writeFileSync(path.join(work, '直しの案.json'), JSON.stringify({ folder, project, files: [], unresolved: [], skip_rows: rows.map(([number, reason = '店の決まりのため', rule = 'Components-02']) => ({ number, rule, reason })) }));
  fs.writeFileSync(path.join(work, '元のファイル', '1'), before.join(eol));
  fs.writeFileSync(path.join(work, '元のファイルの一覧.json'), JSON.stringify([{ path: file, backup: path.join(work, '元のファイル', '1') }]));
  fs.writeFileSync(file, (revert ? before : after).join(eol));
  const list = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  const old = (number, line, quote = before[line - 1].trim()) => ({ 指摘の番号: number, 引用: quote, 規則: 'Components-02', 理由: '前の理由', 指紋: realQuote(uri, quote), 決めた日: '2026-11-01', ファイル: uri, 行: line });
  if (prior.length) { fs.mkdirSync(path.dirname(list)); fs.writeFileSync(list, JSON.stringify({ 記録: prior.map((p) => old(...p)), 場所の決まらない記録: [] })); }
  return { work, list, uri, file, project, folder };
};
// 確かめ用のフォルダが残らないことを、専用の TMPDIR で毎回確かめる
const flow = (c, code = 0) => {
  const TMPDIR = fs.mkdtempSync(path.join(tmp, 'tmpdir-'));
  const r = spawnSync(process.execPath, [script, c.work], { encoding: 'utf8', env: { ...process.env, TMPDIR } });
  assert.equal(r.status, code, r.stderr);
  assert.deepEqual(fs.readdirSync(TMPDIR), [], '確かめ用のフォルダを残さない');
  return r;
};
// 流し直しても、一覧が 1 字も変わらないことを確かめる
const again = (c) => { const once = fs.readFileSync(c.list, 'utf8'); assert.equal(flow(c).stdout.trim(), '書かなかった: 追加する件が 0 件'); assert.equal(fs.readFileSync(c.list, 'utf8'), once); };
const brief = (c) => read(c).記録.map((r) => [r.指摘の番号, r.行, r.引用]);
const BUTTON = '<button class="btn wide" type="submit">注文</button>';
const BUTTON2 = '<button class="btn wide" type="submit" aria-label="注文を送る">注文</button>';
const PAGE = ['<main>', `  ${BUTTON}`, '  <p>合計</p>', '</main>', ''];

test('同じ箇所の同じ規則の 2 件は、番号ごとに 1 件ずつ残り、流し直しても増えない', { skip: AJV_SKIP }, () => {
  const c = changed({ before: PAGE, after: PAGE, found: [[1, 2], [2, 2]], rows: [[1, '理由 1'], [2, '理由 2'], [2, '理由 2']] });
  flow(c);
  assert.deepEqual(read(c).記録.map((r) => [r.指摘の番号, r.理由, r.行]), [[1, '理由 1', 2], [2, '理由 2', 2]]);
  assert.equal(read(c).記録[0].指紋, read(c).記録[1].指紋);
  again(c);
});

test('直しが件の行を動かしただけのときは、今回の件も前の回の件も、行の番号を今の中身に合わせる', { skip: AJV_SKIP }, () => {
  for (const eol of ['\n', '\r\n']) {
    const c = changed({ before: PAGE, after: ['<header>', '</header>', ...PAGE], found: [[1, 2]], rows: [[1]], prior: [[9, 3]], eol });
    flow(c);
    assert.deepEqual(brief(c), [[9, 5, '<p>合計</p>'], [1, 4, BUTTON]]);
    again(c);
  }
});

test('引用の行が離れた位置へ移り、元の位置に似た行が足されたときは、行の番号だけを合わせ、足された行の件を作らない', { skip: AJV_SKIP }, () => {
  const c = changed({ before: ['<main>', BUTTON, '<p>合計</p>', '<p>税</p>', '</main>'], after: ['<main>', BUTTON2, '<p>合計</p>', '<p>税</p>', BUTTON, '</main>'], found: [[1, 2]], rows: [[1]] });
  flow(c);
  assert.deepEqual(brief(c), [[1, 5, BUTTON]]);
  again(c);
});

test('同じ文の行が並ぶファイルで行が動いても、流し直しで 2 回動かさない', { skip: AJV_SKIP }, () => {
  const before = ['<ul>', '<li class="row">品</li>', '<li class="row">品</li>', '<li class="row">品</li>', '</ul>'];
  const c = changed({ before, after: ['<h1>一覧</h1>', ...before], found: [[1, 1]], rows: [[1]], prior: [[8, 2], [9, 3]] });
  flow(c);
  assert.deepEqual(brief(c).map(([n, line]) => [n, line]), [[8, 3], [9, 4], [1, 2]]);
  again(c);
});

test('直しが引用の行を書き換えたときは、直す前の件を残し、書き換えたあとの引用と行と指紋を持つ件を足す', { skip: AJV_SKIP }, () => {
  for (const eol of ['\n', '\r\n']) {
    const c = changed({ before: PAGE, after: ['<main>', '  <h1>注文</h1>', `  ${BUTTON2}`, ...PAGE.slice(2)], found: [[1, 2], [2, 2]], rows: [[1], [2]], eol });
    flow(c);
    assert.deepEqual(brief(c), [[1, 2, BUTTON], [2, 2, BUTTON], [1, 3, BUTTON2]], '2 件から作った件は、指紋と規則が同じなので 1 件にする');
    assert.equal(read(c).記録[2].指紋, realQuote('src/order.html', BUTTON2));
    again(c);
  }
});

test('引用が行の一部のときは、行のほかの所だけの変更では件を足さず、引用の変更では引用だけを書き換える', { skip: AJV_SKIP }, () => {
  const before = ['<div>', '<input class="qty small" name="qty"><em>個</em>', '</div>'];
  const quote = { quote: '<input class="qty small" name="qty">' };
  const c = changed({ before, after: ['<div>', '<input class="qty small" name="qty"><em>冊</em>', '</div>'], found: [[1, 2, quote]], rows: [[1]] });
  flow(c);
  assert.deepEqual(brief(c), [[1, 2, quote.quote]]);
  const c2 = changed({ before, after: ['<div>', '<input class="qty small" name="qty" maxlength="3"><em>個</em>', '</div>'], found: [[1, 2, quote]], rows: [[1]] });
  flow(c2);
  assert.deepEqual(brief(c2), [[1, 2, quote.quote], [1, 2, '<input class="qty small" name="qty" maxlength="3">']]);
});

test('複数行の引用も、書き換えたあとの行の範囲で件を足す', { skip: AJV_SKIP }, () => {
  const before = ['<form>', '<input class="qty small"', '  name="qty">', '</form>'];
  const c = changed({ before, after: ['<!-- 注文 -->', '<form>', '<input class="qty small" type="text"', '  name="qty">', '</form>'], found: [[1, 2, { line_end: 3, quote: '<input class="qty small"\n  name="qty">' }]], rows: [[1]] });
  flow(c);
  assert.deepEqual(brief(c)[1], [1, 3, '<input class="qty small" type="text"\n  name="qty">']);
  again(c);
});

test('行を消して別の行を足したときと、同じ点の行が 2 行以上あるときは、書き換えたあとの件を足さない', { skip: AJV_SKIP }, () => {
  const c = changed({ before: PAGE, after: ['<main>', '  <a class="link" href="/cart">かごへ</a>', ...PAGE.slice(2)], found: [[1, 2]], rows: [[1]] });
  flow(c);
  assert.deepEqual(brief(c), [[1, 2, BUTTON]]);
  const c2 = changed({ before: PAGE, after: ['<main>', BUTTON2, BUTTON2.replace('aria-label', 'title'), ...PAGE.slice(2)], found: [[1, 2]], rows: [[1]] });
  flow(c2);
  assert.deepEqual(brief(c2), [[1, 2, BUTTON]]);
  // 語は半分より多く残っていても、値の語が半分以下の行は、書き換えたあとの行としない
  const c3 = changed({ before: ['<p>', '<a class="link" title="x" href="/a">次</a>', '</p>'], after: ['<p>', '<a class="link" title="y" href="/b">前</a>', '</p>'], found: [[1, 2]], rows: [[1]] });
  flow(c3);
  assert.equal(brief(c3).length, 1);
});

test('プロジェクトの外のファイルの件も、書く前の写しで確かめ、動いた行と書き換えたあとの件を持つ', { skip: AJV_SKIP }, () => {
  const c = changed({ before: PAGE, after: ['<main>', '<h1>注文</h1>', BUTTON2, ...PAGE.slice(2)], found: [[1, 2], [3, 3]], rows: [[1], [3]], outside: true });
  flow(c);
  assert.deepEqual(brief(c), [[1, 2, BUTTON], [3, 4, '<p>合計</p>'], [1, 3, BUTTON2]]);
  assert.ok(read(c).記録.every((r) => r.ファイル === c.file));
  again(c);
  const bad = changed({ before: PAGE, after: PAGE, found: [[1, 2, { quote: '<b>ない</b>' }]], rows: [[1]], outside: true });
  const r = flow(bad, 1);
  assert.ok(r.stderr.includes(`/記録/0/引用: ${bad.file} の 2 行`), r.stderr);
  twoLines(r);
  assert.equal(fs.existsSync(bad.list), false);
});

test('追加する件が 0 件でも、前の回の件が動いたか書き換わったときは、一覧を書く', { skip: AJV_SKIP }, () => {
  const after = ['<main>', '<h1>注文</h1>', BUTTON2, ...PAGE.slice(2)];
  const c = changed({ before: PAGE, after, found: [[5, 1]], rows: [], prior: [[7, 2], [8, 3], [9, 4, '合わない引用']] });
  // 標準出力の 1 行目が、書いたことを示すことを見る
  assert.match(flow(c).stdout, /^書いた: /);
  assert.deepEqual(brief(c), [[7, 2, BUTTON], [8, 4, '<p>合計</p>'], [9, 4, '合わない引用'], [7, 3, BUTTON2]], '直す前から行が合わない件は、触らない');
  assert.equal(read(c).記録[3].決めた日, '2026-11-01');
  assert.equal(read(c).記録[3].理由, '前の理由');
  again(c);
});

test('前の回の件から作った件が今回の件と同じになるときは、今回の番号と理由を残し、2 件にしない', { skip: AJV_SKIP }, () => {
  const c = changed({ before: PAGE, after: ['<main>', BUTTON2, ...PAGE.slice(2)], found: [[1, 2]], rows: [[1, '今回の理由']], prior: [[7, 2]] });
  flow(c);
  assert.deepEqual(read(c).記録.map((r) => [r.指摘の番号, r.理由, r.引用]), [[7, '前の理由', BUTTON], [1, '今回の理由', BUTTON2]]);
  again(c);
});

test('写真の確かめで元のファイルに戻ったときは、書き換えたあとの件を足さない', { skip: AJV_SKIP }, () => {
  const c = changed({ before: PAGE, after: ['<main>', BUTTON2, ...PAGE.slice(2)], found: [[1, 2]], rows: [[1]], prior: [[7, 3]], revert: true });
  flow(c);
  assert.deepEqual(brief(c), [[7, 3, '<p>合計</p>'], [1, 2, BUTTON]]);
  again(c);
});

test('書く前の写しに引用がない件は 1 で止まり、写しを読めないときは 2 で止まり、どちらも一覧を書かない', { skip: AJV_SKIP }, () => {
  const c = changed({ before: PAGE, after: ['<main>', BUTTON2, ...PAGE.slice(2)], found: [[1, 2, { quote: BUTTON2 }]], rows: [[1]] });
  const r = flow(c, 1);
  // 外れの行が、件の場所と、引用がない行を持つことを見る
  assert.match(r.stderr, /\/記録\/0\/引用: src\/order\.html の 2 行に引用がない/);
  twoLines(r);
  assert.equal(fs.existsSync(c.list), false);
  const c2 = changed({ before: PAGE, after: PAGE, found: [[1, 2]], rows: [[1]] });
  fs.rmSync(path.join(c2.work, '元のファイル', '1'));
  twoLines(flow(c2, 2));
  assert.equal(fs.existsSync(c2.list), false);
});

test('似た行が並び、片方を書き換えて片方を消したときは、消した行の件を、隣の行の件として足さない', { skip: AJV_SKIP }, () => {
  const near = (name, more = '') => `<input class="x y z" name="${name}"${more}>`;
  const before = ['<main>', near('first'), near('second'), '</main>'];
  const c = changed({ before, after: ['<main>', near('first', ' maxlength="3"'), '</main>'], found: [[1, 3, { quote: near('second') }]], rows: [[1]] });
  flow(c);
  assert.deepEqual(read(c).記録.map((r) => [r.指摘の番号, r.引用]), [[1, near('second')]]);
  const c2 = changed({ before, after: ['<main>', near('first', ' maxlength="3"'), '</main>'], found: [[1, 2, { quote: near('first') }]], rows: [[1]] });
  flow(c2);
  assert.deepEqual(read(c2).記録.map((r) => [r.行, r.引用]), [[2, near('first')], [2, near('first', ' maxlength="3"')]]);
});

test('引用が行の全文で、直しが同じ行に文を足したときは、元の件を残し、直したあとの行の全文の件を足す', { skip: AJV_SKIP }, () => {
  const before = ['.a {', '  color: red;', '}'];
  const found = [[1, 2, { quote: 'color: red;' }]];
  for (const [head, line] of [[[], 2], [['/* 注文 */'], 3]]) {
    const c = changed({ before, after: [...head, '.a {', '  color: red; margin: 0;', '}'], found, rows: [[1]] });
    flow(c);
    assert.deepEqual(brief(c), [[1, 2, 'color: red;'], [1, line, 'color: red; margin: 0;']]);
    assert.equal(read(c).記録[1].指紋, realQuote('src/order.html', 'color: red; margin: 0;'));
    again(c);
  }
});

test('引用が別の語の一部になる書き換えは件を足さず、同じ文が別の場所に増えても、文を足した行の件を足す', { skip: AJV_SKIP }, () => {
  const before = ['.a {', '  color: red;', '}'];
  const found = [[1, 2, { quote: 'color: red;' }]];
  const c = changed({ before, after: ['.a {', '  background-color: red;', '}'], found, rows: [[1]] });
  flow(c);
  assert.deepEqual(brief(c), [[1, 2, 'color: red;']]);
  const c2 = changed({ before, after: ['.a {', '  color: red; margin: 0;', '}', '.b {', '  color: red;', '}'], found, rows: [[1]] });
  flow(c2);
  assert.deepEqual(brief(c2), [[1, 2, 'color: red;'], [1, 2, 'color: red; margin: 0;']]);
});

test('文を足した行の後ろに、同じ文を含む行が増えても、直したあとの行の件を足す', { skip: AJV_SKIP }, () => {
  const before = ['.a {', '  color: red;', '}'];
  for (const extra of ['  /* was color: red; */', '  & b { color: red; }']) {
    const c = changed({ before, after: ['.a {', '  color: red; margin: 0;', extra, '}'], found: [[1, 2, { quote: 'color: red;' }]], rows: [[1]] });
    flow(c);
    assert.deepEqual(brief(c), [[1, 2, 'color: red;'], [1, 2, 'color: red; margin: 0;']], extra);
  }
});
