#!/usr/bin/env node
// 目的: make-bundles.mjs が、画面のファイルをパスの名前の順に 20 本ずつの束に区切り、コードで確かめる規則、画面で確かめる規則(画面のパスがあるときの束 1 だけ)、下調べで当たった箇所(その規則の節をそのファイルに当てた件だけ)を添えることと、形の違いと 0 件で終了コード 1、読めないときと呼び出しの誤りで終了コード 2 と 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-bundles.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { fullDesign, fullInput } from './helper.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-bundles.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-bundles-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const RULES = [
  { id: 'Components-01', section: 'Components', where: '画面' },
  { id: 'Colors-10', section: 'Colors', where: 'コード' },
  { id: 'Colors-02', section: 'Colors', where: 'コードと画面' },
  { id: 'Motion-01', section: 'Motion', where: 'コード' },
];
const f = (name) => `/app/src/${name}.tsx`;
let n = 0;
const run = ({ pairs, rules = RULES, hits = [], urls = [], skip = [], rawDesign }) => {
  const tmp = path.join(root, `t${++n}`);
  fs.mkdirSync(tmp);
  const w = (name, v) => { if (!skip.includes(name)) fs.writeFileSync(path.join(tmp, name), JSON.stringify(v)); };
  w('画面のファイルと当てる節の組.json', pairs);
  w('DESIGN.mdの規則の一覧.json', rawDesign ?? fullDesign(rules));
  w('下調べで当たった箇所.json', hits);
  w('確定した入力.json', fullInput({ 調べる範囲: 'src', '画面のパスの一覧': urls }));
  const r = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
  const out = path.join(tmp, '照合の束の一覧.json');
  return { ...r, bundles: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
};
const summary = (r) => JSON.parse(r.stdout.trim().split('\n').at(-1));

test('パスの名前の順に 20 本ずつ区切り、束 1 にだけ画面で確かめる規則を添える', { skip: AJV_SKIP }, () => {
  // 名前の順と逆に並べた 21 本を渡し、並べ直されることを確かめる。
  const names = Array.from({ length: 21 }, (_, i) => `p${String(i).padStart(2, '0')}`).reverse();
  const pairs = names.map((x) => ({ file: f(x), sections: ['Components'] }));
  pairs[0].sections = ['Motion', 'Colors'];
  const r = run({ pairs, urls: ['http://localhost:3000/'] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(summary(r), { 束の数: 2, '画面のパスの数': 1 });
  assert.deepEqual(r.bundles.map((b) => b.number), [1, 2]);
  assert.equal(r.bundles[0].files.length, 20);
  assert.equal(r.bundles[0].files[0].file, f('p00'));
  assert.deepEqual(r.bundles[1].files, [{ file: f('p20'), sections: ['Motion', 'Colors'] }]);
  // 画面のパスがあるときは、確かめる場所が「画面」だけの規則(Components-01)を、コードで確かめる規則から除く。
  assert.deepEqual(r.bundles[0].code_rules, []);
  // 規則の一覧の節の順と番号の順に並べる(Colors-02 を Colors-10 より前に)。
  assert.deepEqual(r.bundles[1].code_rules, ['Colors-02', 'Colors-10', 'Motion-01']);
  assert.deepEqual(r.bundles[0].screen_rules, ['Colors-02', 'Components-01']);
  assert.equal(r.bundles[1].screen_rules, 'なし');
});

test('画面のパスがないときは、節の規則を、確かめる場所が「画面」だけの規則も含めて、コードで確かめる規則に入れる', { skip: AJV_SKIP }, () => {
  const r = run({ pairs: [{ file: f('a'), sections: ['Components'] }] });
  assert.deepEqual(r.bundles[0].code_rules, ['Components-01']);
});

test('画面のパスがないときは、どの束の画面で確かめる規則も「なし」', { skip: AJV_SKIP }, () => {
  const r = run({ pairs: [{ file: f('a'), sections: ['Colors'] }] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(summary(r), { 束の数: 1, '画面のパスの数': 0 });
  assert.equal(r.bundles[0].screen_rules, 'なし');
  assert.deepEqual(r.bundles[0].hits, []);
});

test('下調べで当たった箇所は、その規則の節をそのファイルに当てた件だけを添える', { skip: AJV_SKIP }, () => {
  const hits = [
    { rule_id: 'Colors-02', file: f('a'), line: 3, text: 'color: #333;' },
    { rule_id: 'Motion-01', file: f('a'), line: 4, text: 'transition: all 2s;' },
    { rule_id: 'Colors-02', file: f('ほか'), line: 1, text: 'color: #333;' },
    { rule_id: 'Colors-99', file: f('a'), line: 5, text: 'color: #000;' },
  ];
  const r = run({ pairs: [{ file: f('a'), sections: ['Colors'] }], hits });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.bundles[0].hits, [hits[0]]);
});

test('ボタンの位置の規則を持つ節は、見た目のファイルと、下調べで当たったファイルに追加する', { skip: AJV_SKIP }, () => {
  const rules = [...RULES, { id: 'Components-05', section: 'Components', where: 'コード', text: '主要操作のボタンは画面下部中央に置く' }];
  const css = '/app/src/common.css';
  const hits = [{ rule_id: 'Components-05', file: css, line: 4, text: 'x' }, { rule_id: 'Components-05', file: f('b'), line: 2, text: 'y' }];
  const r = run({ pairs: [{ file: css, sections: ['Colors'] }, { file: f('b'), sections: ['Colors'] }, { file: f('c'), sections: ['Colors'] }], rules, hits });
  assert.equal(r.status, 0, r.stderr);
  const sections = Object.fromEntries(r.bundles[0].files.map((x) => [x.file, x.sections]));
  assert.deepEqual(sections, { [css]: ['Colors', 'Components'], [f('b')]: ['Colors', 'Components'], [f('c')]: ['Colors'] });
  assert.ok(r.bundles[0].code_rules.includes('Components-05'));
  assert.equal(r.bundles[0].hits.length, 2);
});

const stop = (r, code, reason) => {
  assert.equal(r.status, code, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 2, r.stderr);
  assert.ok(lines[0].startsWith('理由: ') && lines[0].includes(reason), lines[0]);
  assert.ok(lines[1].startsWith('ユーザーが次にすること: '), lines[1]);
  assert.equal(r.bundles, null);
};

test('形が違うときと 0 件のときは、終了コード 1 で中止する', { skip: AJV_SKIP }, () => {
  stop(run({ pairs: [{ file: f('a') }] }), 1, '画面のファイルと当てる節の組.json が形のファイル 画面のファイルと当てる節の組.schema.json に合わない(');
  stop(run({ pairs: [{ file: f('a'), sections: ['Colors'] }], rawDesign: { ...fullDesign([]), rules: [{ id: 'Colors-01' }] } }), 1, '/rules/0/section: 必須の欄がない');
  stop(run({ pairs: [{ file: f('a'), undecided: '部品を描くかが読めない' }] }), 1, `当てる節が決まらない画面のファイルがある(${f('a')})`);
  stop(run({ pairs: [] }), 1, '範囲の中に、画面のファイルがありません。範囲: src');
});

test('読めないときと呼び出しの誤りは、終了コード 2', { skip: AJV_SKIP }, () => {
  stop(run({ pairs: [{ file: f('a'), sections: ['Colors'] }], skip: ['下調べで当たった箇所.json'] }), 2, '下調べで当たった箇所.json を読めない(ENOENT)');
  stop(run({ pairs: [{ file: f('a'), sections: ['Colors'] }], skip: ['DESIGN.mdの規則の一覧.json'] }), 2, 'DESIGN.mdの規則の一覧.json を読めない(ENOENT)');
  const r = spawnSync(process.execPath, [script, 'a', 'b'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  // 標準エラーが、理由と次にすることの行を持つことを確かめるため
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
});

test('部品の規則の対象の要素を、束に規則ごとに添え、部品の規則の対象.json に書く(クラスのない th は対象に入らない)', { skip: AJV_SKIP }, () => {
  const file = path.join(root, 'scope.html');
  fs.writeFileSync(file, ['<table>', '<th>題名</th>', '<th class="cell head" <%= attr %>>額</th>', '</table>'].join('\n'));
  const rules = [{ id: 'Components-01', section: 'Components', where: 'コード', text: 'th の部品 G1 のうち、クラス `cell`、`head` をすべて持つ要素は、`th.cell.head`(基本) のどれかの作りにする' }, { id: 'Colors-01', section: 'Colors', where: 'コード', text: '色はトークンで書く' }];
  const r = run({ pairs: [{ file, sections: ['Components', 'Colors'] }], rules });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.bundles[0].scoped.length, 1);
  assert.equal(r.bundles[0].scoped[0].rule_id, 'Components-01');
  assert.deepEqual(r.bundles[0].scoped[0].targets.map((x) => [x.line, x.line_end, x.classes]), [[3, 3, ['cell', 'head']]]);
});
