#!/usr/bin/env node
// 目的: make-check-prompts.mjs が、突き合わせの束ごとにレビュアー 2 人分の指示文を、references/照合の委任.md の空欄 14 個を埋めて章「レビュアーが返す書式」の全文を続けた形で書くことと、章がないとき、空欄が埋まらないとき、束の一覧の形が違うときに終了コード 1、読めないときと呼び出しの誤りで終了コード 2 と 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-check-prompts.mjs、2 つ上の references/照合の委任.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { fullDesign, fullInput } from './helper.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hitLines, scopeLines } from '../make-check-prompts.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(scripts, 'make-check-prompts.mjs');
const reference = fs.readFileSync(path.join(scripts, '..', 'references', '照合の委任.md'), 'utf8');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-check-prompts-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
// Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
const slash = (p) => p.split(path.sep).join('/');
const BLANKS = ['<DESIGN.md のパス>', '<節の名前と規則の番号の一覧>', '<画面のファイルのパスの一覧>', '<下調べで当たった箇所>', '<規則ごとの決まりの対象>', '<部品の規則の対象の要素>', '<直さないと決めた箇所の一覧>', '<画面で確かめる規則の番号の一覧か「なし」>', '<測った値のパスか「なし」>', '<写真のパスの一覧か「なし」>', '<CSS の変数の一覧のパス>', '<置く先の CSS のファイルか「なし」>', '<作業用のフォルダのパス>', '<返り値を書くファイルのパス>'];
const RULES = [
  { id: 'Colors-01', section: 'Colors', where: 'コード', scope: 'どの画面でも、本文の文字の色' },
  { id: 'Colors-02', section: 'Colors', where: '画面' },
  { id: 'Components-01', section: 'Components', where: 'コードと画面' },
];
const BUNDLES = [
  { number: 1, code_rules: ['Colors-01', 'Colors-02', 'Components-01'], screen_rules: ['Colors-02', 'Components-01'], files: [{ file: '/app/src/a.tsx', sections: ['Colors', 'Components'] }], hits: [{ rule_id: 'Colors-01', file: '/app/src/a.tsx', line: 7, text: "const s = '$&$1';" }], scoped: [] },
  { number: 2, code_rules: ['Components-01'], screen_rules: 'なし', files: [{ file: '/app/src/b.tsx', sections: ['Components'] }], hits: [], scoped: [] },
];
const FINGERPRINT = `fileQuote/v1:${'0'.repeat(32)}`;
const measuredAt = (width) => ({ url: '/login', number: 1, width, photo: `/w/写真/1-${width}.png`, 利用者: 'u', 権限のグループ: null, contrast: [], page_background: null, 要素の数: 0, 要素: [] });
let n = 0;
const setup = ({ bundles = BUNDLES, leader = { '置く先の CSS のファイル': 'src/app.css' }, measured = [measuredAt(1440), measuredAt(375)], notFix = [{ 指摘の番号: 3, ファイル: 'src/a.tsx', 行: 7, 引用: 'color: red', 規則: 'Colors-01', 理由: '残す', 指紋: FINGERPRINT, 決めた日: '2026-12-01' }], skip = [] } = {}) => {
  const tmp = path.join(root, `t${++n}`);
  fs.mkdirSync(tmp);
  const w = (name, v) => { if (v !== null && !skip.includes(name)) fs.writeFileSync(path.join(tmp, name), JSON.stringify(v)); };
  w('照合の束の一覧.json', bundles);
  w('DESIGN.mdの規則の一覧.json', fullDesign(RULES));
  w('確定した入力.json', fullInput({ 直さないと決めた箇所の一覧: notFix }));
  w('手順の進め方の値.json', leader);
  w('測った値.json', measured);
  return tmp;
};
const run = (tmp, s = script) => spawnSync(process.execPath, [s, tmp], { encoding: 'utf8' });
const read = (tmp, name) => fs.readFileSync(path.join(tmp, '指示文', name), 'utf8');

test('指示文は、規則ごとの決まりの対象を書き(行がない規則は「なし」)、対象の外の行を「当たらない」とする決まりと、判定を返す書式を持つ', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const p = read(tmp, '1-1.md');
  assert.ok(p.includes('\n   Colors-01: どの画面でも、本文の文字の色\nColors-02: なし\nComponents-01: なし\n'), p);
  assert.ok(p.includes('決まりの対象の外の行(例: 決まりの対象が「一覧の表のセル」のときの、CSS の独自のクラスの定義)は、「当たらない」とします'));
  assert.ok(p.includes('1 件も飛ばさずに、1 件ずつ'));
  assert.ok(p.includes('{"判定": [<判定の配列>], "指摘": [<指摘の配列>]}'));
  assert.ok(!p.includes('空の文字列にせず、消した行の代わりに残す 1 行'), '理由のコメントを残す指示が残る');
  assert.ok(p.includes('other_changes') && p.includes('after_look'));
});

test('束ごとにレビュアー 2 人分の指示文を書き、空欄 14 個を埋めて返す書式の章を続ける', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const files = ['1-1', '1-2', '2-1', '2-2'].map((x) => slash(path.join(tmp, '指示文', `${x}.md`)));
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)), { 指示文の数: 4, 指示文のファイル: files });
  const p = read(tmp, '1-2.md');
  for (const b of BLANKS) assert.ok(!p.includes(b), `${b} が残る`);
  assert.ok(p.includes('\n   /app/DESIGN.md\n'));
  assert.ok(p.includes('\n   Colors: Colors-01、Colors-02\nComponents: Components-01\n'));
  assert.ok(p.includes('\n   /app/src/a.tsx(当てる節: Colors、Components)\n'));
  // 行の文の「$&」と「$1」は、置き換えの記号として読まず、そのまま写す。
  assert.ok(p.includes("\n   Colors-01: /app/src/a.tsx の 7 行目: const s = '$&$1';\n"));
  assert.ok(p.includes('\n   src/a.tsx:7 引用: color: red 規則: Colors-01 理由: 残す\n'));
  assert.ok(p.includes('\n   Colors: Colors-02\nComponents: Components-01\n'));
  assert.ok(p.includes(`\n   ${slash(path.join(tmp, '測った値.json'))}\n`));
  assert.ok(p.includes('\n   /w/写真/1-1440.png\n/w/写真/1-375.png\n'));
  assert.ok(p.includes(`\n   ${slash(path.join(tmp, 'CSSの変数.json'))}\n`));
  assert.ok(p.includes('\n   src/app.css\n'));
  const ret = slash(path.join(tmp, '照合', '1-2.json'));
  assert.ok(p.includes(`\n   ${ret}\n`));
  assert.ok(p.includes(`「書いた: ${ret}」の 1 行だけ`));
  const formatAt = reference.indexOf('## サブエージェントが返す書式');
  assert.ok(p.trimEnd().endsWith(reference.slice(formatAt).trimEnd()));
  assert.ok(read(tmp, '1-1.md').includes(slash(path.join(tmp, '照合', '1-1.json'))));
  const q = read(tmp, '2-1.md');
  // 束 2 は、測った値と写真と画面で確かめる規則を「なし」にし、下調べで当たった箇所が 0 件なら「なし」とする。
  assert.ok(q.includes('\n   Components: Components-01\n3. '));
  assert.equal(q.split('\n   なし\n').length - 1, 5, q);
});

test('レビュアー 2 人の作業用のフォルダは、パスが違い、どちらも空のフォルダとしてあり、指示文に書かれる', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(BLANKS.length, 14);
  const works = [1, 2].map((k) => {
    const p = read(tmp, `1-${k}.md`);
    for (const b of BLANKS) assert.ok(!p.includes(b), `${b} が残る`);
    // 指示文の、作業用のフォルダの行のパスを取り出す。
    return p.match(/このフォルダの中に書いてください。\n {3}(.+)\n/)[1];
  });
  assert.deepEqual(works, ['1-1', '1-2'].map((x) => slash(path.join(tmp, '作業', x))));
  assert.notEqual(works[0], works[1]);
  for (const d of works) assert.deepEqual(fs.readdirSync(d), []);
});

test('測った値.json がないときは、束 1 でも測った値と写真を「なし」とし、直さないと決めた箇所が 0 件なら「なし」とする', { skip: AJV_SKIP }, () => {
  const tmp = setup({ measured: null, notFix: [] });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const p = read(tmp, '1-1.md');
  assert.ok(p.includes('指摘に当てます。\n   なし\n5. '));
  // 写真の欄の値が「なし」かを、直前の文と合わせて見る(ほかの欄の「なし」に当てないため)。
  assert.ok(p.match(/写真から判断してください。\n {3}なし\n/));
  // 直さないと決めた箇所の欄の値が「なし」かを、直前の文と合わせて見る(ほかの欄の「なし」に当てないため)。
  assert.ok(p.match(/そのまま書いてください。\n {3}なし\n8\. /));
});

const stop = (r, code, reason) => {
  assert.equal(r.status, code, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 2, r.stderr);
  assert.ok(lines[0].startsWith('理由: ') && lines[0].includes(reason), lines[0]);
  assert.ok(lines[1].startsWith('ユーザーが次にすること: '), lines[1]);
};

test('空欄が埋まらないときは、終了コード 1 で中止する', { skip: AJV_SKIP }, () => {
  const tmp = setup({ leader: {} });
  stop(run(tmp), 1, '突き合わせの委任の指示文の空欄が埋まらない(束 1 の空欄 <置く先の CSS のファイルか「なし」> の値が決まらない)');
  assert.ok(!fs.existsSync(path.join(tmp, '指示文')));
  // 規則の一覧にない番号は、節の名前が決まらないので、埋まらない空欄とする。
  stop(run(setup({ bundles: [{ ...BUNDLES[1], code_rules: ['Motion-09'] }] })), 1, '<節の名前と規則の番号の一覧>');
});

test('束の一覧の形が違うときは、終了コード 1 で中止する', { skip: AJV_SKIP }, () => {
  stop(run(setup({ bundles: [] })), 1, '照合の束の一覧.json が形のファイル 照合の束の一覧.schema.json に合わない(');
  stop(run(setup({ bundles: [{ number: 1, code_rules: [], screen_rules: [], files: [], hits: [], scoped: [] }] })), 1, '/0/files: ');
});

test('照合の委任.md の章がないときは、終了コード 1 で中止する', { skip: AJV_SKIP }, () => {
  // 本物のリファレンスを変えないため、スクリプトの写しと、章を欠いたリファレンスを、一時フォルダの中に同じ並びで置く。
  const skill = path.join(root, 'skill');
  fs.mkdirSync(path.join(skill, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  const copy = path.join(skill, 'scripts', 'make-check-prompts.mjs');
  // 読み書きの部品は、同じフォルダのスクリプトと、形のファイルと、Ajv(.tools)を読むので、同じ並びに置く
  for (const s of ['make-check-prompts.mjs', 'json-files.mjs', 'check-shape.mjs', 'load-ajv.mjs']) fs.copyFileSync(path.join(scripts, s), path.join(skill, 'scripts', s));
  for (const n of fs.readdirSync(path.join(scripts, '..', 'references')).filter((x) => x.endsWith('.schema.json'))) fs.copyFileSync(path.join(scripts, '..', 'references', n), path.join(skill, 'references', n));
  if (fs.existsSync(path.join(scripts, '..', '.tools'))) fs.symlinkSync(fs.realpathSync(path.join(scripts, '..', '.tools')), path.join(skill, '.tools'));
  const ref = path.join(skill, 'references', '照合の委任.md');
  fs.writeFileSync(ref, reference.slice(0, reference.indexOf('## サブエージェントが返す書式')));
  stop(run(setup(), copy), 1, '章「サブエージェントが返す書式」がない');
  fs.writeFileSync(ref, reference.replace('## 委任の指示文', '## 別の章'));
  stop(run(setup(), copy), 1, '章「委任の指示文」がない');
});

test('読めないときと呼び出しの誤りは、終了コード 2', { skip: AJV_SKIP }, () => {
  stop(run(setup({ skip: ['照合の束の一覧.json'] })), 2, '照合の束の一覧.json を読めない');
  stop(run(setup({ skip: ['確定した入力.json'] })), 2, '確定した入力.json を読めない');
  stop(spawnSync(process.execPath, [script], { encoding: 'utf8' }), 2, '引数が 1 つでない');
});

test('節の名前は、規則の一覧の section_title(DESIGN.md の節の見出しの全文)で書く', { skip: AJV_SKIP }, () => {
  const tmp = setup({ bundles: [{ number: 1, code_rules: ['Elevation-01'], screen_rules: 'なし', files: [{ file: '/app/src/c.tsx', sections: ['Elevation'] }], hits: [], scoped: [] }] });
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), JSON.stringify(fullDesign([{ id: 'Elevation-01' }])));
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const p = read(tmp, '1-1.md');
  assert.ok(p.includes('\n   Elevation & Depth: Elevation-01\n'));
  assert.ok(p.includes('\n   /app/src/c.tsx(当てる節: Elevation & Depth)\n'));
});

test('同じファイルの同じ行に 2 つ以上の規則が当たった下調べの行は、規則の番号を読点で並べた 1 行にまとめる', { skip: AJV_SKIP }, () => {
  const hits = [
    { rule_id: 'Colors-01', file: '/app/a.css', line: 3, text: 'color: #999;' },
    { rule_id: 'Colors-02', file: '/app/a.css', line: 3, text: 'color: #999;' },
    { rule_id: 'Colors-01', file: '/app/a.css', line: 9, text: 'color: #888;' },
    { rule_id: 'Colors-01', file: '/app/b.css', line: 3, text: 'color: #777;' },
  ];
  assert.deepEqual(hitLines(hits), ['Colors-01、Colors-02: /app/a.css の 3 行目: color: #999;', 'Colors-01: /app/a.css の 9 行目: color: #888;', 'Colors-01: /app/b.css の 3 行目: color: #777;']);
});

test('部品の規則の対象の要素は、規則ごとに 1 行ずつ指示文に書き、対象が 0 件の規則は「対象の要素なし」と書く', { skip: AJV_SKIP }, () => {
  const scoped = [
    { rule_id: 'Components-01', description: 'th で、クラス cell、head をすべて持つ要素', targets: [{ file: '/app/src/a.tsx', line: 3, line_end: 5, tag: 'th', classes: ['cell', 'head'] }] },
    { rule_id: 'Components-02', description: 'td.num に当たる要素', targets: [] },
  ];
  assert.deepEqual(scopeLines(scoped), [
    'Components-01(th で、クラス cell、head をすべて持つ要素): /app/src/a.tsx の 3 から 5 行目の <th class="cell head">',
    'Components-02(td.num に当たる要素): 対象の要素なし',
  ]);
  assert.deepEqual(scopeLines(undefined), []);
  const tmp = setup({ bundles: [{ ...BUNDLES[0], scoped }] });
  assert.equal(run(tmp).status, 0);
  const p = read(tmp, '1-1.md');
  assert.ok(p.includes('\n   Components-01(th で、クラス cell、head をすべて持つ要素): /app/src/a.tsx の 3 から 5 行目の <th class="cell head">\nComponents-02(td.num に当たる要素): 対象の要素なし\n'));
  assert.ok(p.includes('一覧にない要素(例: クラスのない th)は、その規則の違反にしないでください'));
});

test('画面のパスがあるのに 測った値.json がないときは、指示文を作らず終了コード 1 と 2 行', { skip: AJV_SKIP }, () => {
  const tmp = setup({ skip: ['測った値.json'] });
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(fullInput({ 画面のパスの一覧: ['/login'] })));
  const r = run(tmp);
  assert.equal(r.status, 1, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 2, r.stderr);
  assert.ok(lines[0].startsWith('理由: 画面のパスがあるのに ') && lines[0].includes(`${slash(path.join(tmp, '測った値.json'))} がない(画面の写真を撮れていない)`), lines[0]);
  assert.equal(lines[1], 'ユーザーが次にすること: step 6-1 の photograph-screens.mjs を成功させてから、もう一度実行する。');
  assert.ok(!fs.existsSync(path.join(tmp, '指示文')));
});
