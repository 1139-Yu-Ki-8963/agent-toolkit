#!/usr/bin/env node
// 目的: collect-inventory.mjs が、架空のプロジェクトから、決まった欄の 画面の見た目の現状調査結果.json を書くことと、画面のファイルがないときに止まることと、上限の大きさを超える文書と css を保留に入れることと、設定の JSON の書き方で値を集めることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の collect-inventory.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from '../collect-inventory.mjs';
import { writeFixture, writeMechanismFixture } from '../make-sample.mjs';
import { buildHtml } from '../../../共通/scripts/build-report.mjs';
import { FINDINGS_KEY, USAGES } from '../../../共通/scripts/usage-table.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 設定の JSON の確かめに Ajv が要るので、Ajv がない PC では集めない(この値を使うテストは、AJV_SKIP で飛ぶ)。
const inv = AJV_SKIP ? null : collect(writeFixture(path.join(tmp, 'p')), '2026-01-15T09:00');

test('値は、書き方と回数と出現を持つ', { skip: AJV_SKIP }, () => {
  const c = inv.値.色.find((e) => e.値 === '#222222');
  assert.equal(c.回数, 3);
  assert.deepEqual(c.出現.map((o) => `${o.ファイル}:${o.行}`), ['app/css/main.css:6', 'app/css/main.css:10', 'src/order.html:10']);
  assert.ok(!inv.値.色.some((e) => e.値 === '#123456' || e.値 === '#000000'));
  assert.equal(inv.値.余白.find((e) => e.値 === '8px').回数, 4);
});

test('部品はタグとクラスの組で数え、引用は開きタグを持つ', { skip: AJV_SKIP }, () => {
  const p = inv.部品.find((x) => x.タグ === 'button' && x.クラス.join() === 'btn');
  assert.equal(p.回数, 2);
  // 引用が、タグの始まりから始まることを見る
  assert.match(p.出現[0].引用, /^<button className="btn"/);
  assert.equal(inv.部品のまとまり.find((g) => g.タグ === 'button').回数, 3);
});

test('クラスを組み立てるだけの要素は、部品にせず、保留にする', { skip: AJV_SKIP }, () => {
  const d = writeFixture(path.join(tmp, 'modules'));
  fs.writeFileSync(path.join(d, 'src/Mod.jsx'), 'export const M = () => <button className={styles.btn}>x</button>;\n');
  const r = collect(d, '2026-01-15T09:00');
  assert.ok(!r.部品.some((x) => x.タグ === 'button' && x.クラス.length === 0));
  assert.ok(r.保留.some((h) => h.何が === 'className={styles.btn}'));
});

test('クラスの定義の有無と、保留を出す', { skip: AJV_SKIP }, () => {
  assert.equal(inv.クラス['ext-only'].定義がある, false);
  assert.equal(inv.クラス.btn.定義がある, true);
  assert.deepEqual(inv.外部.定義のないクラス, ['ext-only']);
  const kinds = new Set(inv.保留.map((h) => h.種類));
  for (const k of ['定義がリポジトリにないクラス', '組み立てるクラス', 'JS の中の値', '中を読んでいない外の読み込み']) assert.ok(kinds.has(k), k);
});

test('読み込みは、リポジトリの中の先の有無を持ち、DESIGN.md は sha256 の一覧に入らない', { skip: AJV_SKIP }, () => {
  assert.equal(inv.外部.読み込み.find((l) => l.先 === '/css/main.css?v=1').リポジトリの中, true);
  assert.equal(inv.外部.読み込み.find((l) => l.先 === 'https://cdn.example.com/ext.css').リポジトリの中, false);
  assert.ok(!inv.調べた範囲.ファイル.some((f) => f.パス === 'DESIGN.md'));
  assert.ok(inv.調べた範囲.ファイル.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)), '調べた範囲のすべてのファイルの sha256 が、64 桁の 16 進数である');
});

// 画面のファイル 1 本だけのプロジェクトを集める。
const only = (name, file, text) => {
  const d = path.join(tmp, name);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, file), text);
  return collect(d, '2026-01-15T09:00');
};

test('まとまりは答えが「はい」の組でつなぎ、「決まらない」の組は保留にする', { skip: AJV_SKIP }, () => {
  const r = only('groups', 'a.html', `<th class="cell">a</th><th class="cell head">b</th>
<div class="box row wide">c</div><div class="box row tall">d</div>
<span class="note">e</span><span class="mark">f</span>
`);
  // 組の中の部品の順に頼らずに比べるため、名前の順に並べる。
  const names = (g) => g.変種.map((id) => r.部品.find((p) => p.id === id)).map((p) => [p.タグ, ...p.クラス].join('.')).sort().join(' ');
  assert.deepEqual(r.部品のまとまり.map(names), ['th.cell th.cell.head', 'div.box.row.wide', 'div.box.row.tall', 'span.note', 'span.mark']);
  assert.deepEqual(r.部品のまとまり.map((g) => g.id), ['G001', 'G002', 'G003', 'G004', 'G005']);
  const undecided = r.組.filter((p) => p.答え === '決まらない');
  const held = r.保留.filter((h) => h.種類 === '同じ部品かが決まらない組');
  assert.equal(undecided.length, 1);
  assert.equal(held.length, undecided.length);
  assert.equal(held[0].何が, 'div.box.row.wide と div.box.row.tall');
  assert.equal(held[0].行, 2);
  assert.ok(buildHtml(r).includes('同じ部品かが決まらない組'));
});

test('2 MB を超える文書と、8 MB を超えるクラスの定義だけの css は、中を読まずに、保留の「読めないファイル」に入れる', { skip: AJV_SKIP }, () => {
  const d = writeFixture(path.join(tmp, 'large'));
  fs.mkdirSync(path.join(d, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(d, 'vendor'), { recursive: true });
  fs.writeFileSync(path.join(d, 'docs', 'large.md'), `デザイン${'x'.repeat(2 * 1024 * 1024)}`);
  fs.writeFileSync(path.join(d, 'vendor', 'large.css'), `.big{color:red}/*${'x'.repeat(8 * 1024 * 1024)}*/`);
  const r = collect(d, '2026-01-15T09:00');
  const held = r.保留.filter((h) => h.種類 === '読めないファイル').map((h) => [h.何が, h.なぜ]);
  assert.deepEqual(held.filter(([n]) => n === 'docs/large.md' || n === 'vendor/large.css'), [['vendor/large.css', '8 MB を超える'], ['docs/large.md', '2 MB を超える']]);
  assert.ok(!r.文書の候補.some((x) => x.パス === 'docs/large.md'));
});

test('px、em、rem のほかの単位を持つ長さの値は、保留にし、値の一覧にも残す', { skip: AJV_SKIP }, () => {
  const r = only('units', 'a.css', `.a { font-size: 11pt; }
.b { margin: 20mm; }
.c { padding: 0; }
.d { margin: 1.5em; }
.e { box-shadow: 0 1px 3px hsl(0 0% 0% / 50%); }
.f { padding: 20mm; }
`);
  const held = r.保留.filter((h) => h.種類 === '形にない単位の値');
  // 保留の並びはこのテストで見ないので、同じ順にそろえて比べる
  assert.deepEqual(held.map((h) => [h.何が, h.回数, h.行]).sort(), [['11pt', 1, 1], ['20mm', 2, 2]]);
  assert.ok(r.値.余白.some((e) => e.値 === '20mm'));
  assert.ok(r.値.文字の大きさ.some((e) => e.値 === '11pt'));
});

test('色の関数の中の % は長さにせず、そのほかの長さの単位と font の省略形は保留にする', { skip: AJV_SKIP }, () => {
  const r = only('units2', 'a.css', `.a { box-shadow: 0 0 0 3px color-mix(in srgb, #000 20%, transparent); }
.b { box-shadow: 0 0 4px color(srgb 0 0 0 / 50%); }
.c { font: bold 3vmin serif; }
.d { margin: 10dvmax; }
`);
  // 保留の並びはこのテストで見ないので、同じ順にそろえて比べる
  assert.deepEqual(r.保留.filter((h) => h.種類 === '形にない単位の値').map((h) => h.何が).sort(), ['10dvmax', '3vmin']);
});

test('画面のファイルがないときは、終了コード 1 と標準エラーの 2 行', () => {
  const d = path.join(tmp, 'empty');
  fs.mkdirSync(d);
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'collect-inventory.mjs'), d, d, '2026-01-15T09:00', d], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  // 理由の文を直してもテストが落ちないように、2 行の形だけを見る
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

// 部品の仕組みのタグと type 属性を持つ架空のプロジェクト。
const mechanismProject = (name) => {
  const d = writeFixture(path.join(tmp, name));
  writeMechanismFixture(d);
  return d;
};
const names = (r) => r.部品.map((p) => `${p.タグ}${p.種類の属性 !== null ? `[type=${p.種類の属性}]` : ''}.${p.クラス.join('.')}`);

test('HTML と SVG の標準のタグにないタグは、すべて部品の仕組みのタグとして、種類の属性とクラスを持つ部品に集める', { skip: AJV_SKIP }, () => {
  const r = collect(mechanismProject('mech1'), '2026-01-15T09:00');
  const got = names(r);
  for (const want of ['ui_button[type=primary].btn-main', 'ui_button[type=secondary].', 'ui_input[type=text].']) assert.ok(got.includes(want), want);
  assert.equal(r.部品.find((p) => p.タグ === 'ui_input').仕組みのタグ, true);
  assert.equal(r.部品.find((p) => p.タグ === 'button').仕組みのタグ, undefined);
  assert.ok(r.部品.every((p) => p.出どころ === 'スクリプトが集めた'));
  assert.deepEqual(r.部品のまとまり.filter((g) => g.タグ === 'ui_button').map((g) => g.変種.length), [2], '種類の属性だけが違う ui_button は、1 つのまとまりにする');
});

test('標準のタグの type 属性の値も種類の属性にし、type 属性がない部品は null にし、2 つは別の部品に数える', { skip: AJV_SKIP }, () => {
  const r = collect(mechanismProject('mech2'), '2026-01-15T09:00');
  // 集めた順に頼らずに比べるため、文字の順に並べる。
  const kinds = r.部品.filter((p) => p.タグ === 'input').map((p) => p.種類の属性).sort((a, b) => String(a).localeCompare(String(b)));
  assert.deepEqual(kinds, ['checkbox', null]);
  assert.ok(r.部品.every((p) => p.種類の属性 === null || typeof p.種類の属性 === 'string'));
});

test('値は、V001 から始まる通し番号の id を持つ', { skip: AJV_SKIP }, () => {
  const ids = Object.values(inv.値).flat().map((e) => e.id);
  assert.equal(ids[0], 'V001');
  assert.deepEqual(ids, ids.map((_, k) => `V${String(k + 1).padStart(3, '0')}`));
});

test('開始タグの中にテンプレートのタグを持つ要素と、そのクラスを拾う', { skip: AJV_SKIP }, () => {
  const r = collect(mechanismProject('mech3'), '2026-01-15T09:00');
  const th = r.部品.find((p) => p.タグ === 'th' && p.クラス.join() === 'cell');
  assert.ok(th);
  // テンプレートの記号の中の > で引用が切れていないかを、タグの終わりまで見る
  assert.match(th.出現[0].引用, /^<th class="cell" <%= attr\("id", 'h1'\) %>>/);
});

test('type 属性の値を組み立てる要素は、種類の属性を null にし、保留にする', { skip: AJV_SKIP }, () => {
  const r = only('dyn-type', 'a.erb', '<input type="<%= t %>" class="f">\n');
  assert.equal(r.部品[0].種類の属性, null);
  assert.ok(r.保留.some((h) => h.種類 === '組み立てる種類の属性'));
});

test('コマンドは、4 つの引数を読み、画面のファイルの一覧を標準出力に出し、候補になりうる場所の一覧を一時フォルダに書く。引数が違うと終了コード 2', { skip: AJV_SKIP }, () => {
  const d = mechanismProject('mech5');
  const out = path.join(tmp, 'mech5-out');
  fs.mkdirSync(out);
  const work = path.join(tmp, 'mech5-work');
  fs.mkdirSync(work);
  const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'collect-inventory.mjs'), d, out, ...a], { encoding: 'utf8' });
  const a = run('2026-01-15T09:00', work);
  assert.equal(a.status, 0);
  assert.ok(JSON.parse(a.stdout).画面のファイル.includes('src/shop.erb'));
  assert.ok(fs.existsSync(path.join(out, '画面の見た目の現状調査結果.json')));
  const places = JSON.parse(fs.readFileSync(path.join(work, '候補になりうる場所の一覧.json'), 'utf8'));
  assert.ok(places.場所.some((x) => x.ファイル === 'src/toast.js' && x.行 === 3));
  assert.equal(run().status, 2);
  assert.equal(run('2026-01-15T09:00').status, 2);
  assert.equal(run('2026-01-15T09:00', work, '余り').status, 2);
});

test('部品、部品のまとまり、値は、内容の番号を持ち、同じ入力から作り直しても同じになる', { skip: AJV_SKIP }, () => {
  const d = writeFixture(path.join(tmp, 'twice'));
  const a = collect(d, '2026-01-15T09:00');
  const b = collect(d, '2026-01-15T09:00');
  assert.deepEqual(a, b);
  assert.equal(a.調べた範囲.内容の番号の作り方, 'inventoryContent/v1');
  const all = [...a.部品, ...a.部品のまとまり, ...Object.values(a.値).flat()];
  assert.ok(all.every((x) => /^[pgv]-[0-9a-f]{16}$/.test(x.内容の番号)), '部品、まとまり、値のすべての内容の番号が、種類の 1 字と 16 桁の 16 進数である');
  assert.equal(new Set(all.map((x) => x.内容の番号)).size, all.length);
});

test('同じ値を違う書き方で書いても、同じ分類の値は 1 件にまとめる(内容の番号が重ならない)', { skip: AJV_SKIP }, () => {
  const r = only('same-value', 'a.css', '.a { color: #FFF; }\n.b { color: #ffffff; }\n.c { color: white; }\n');
  assert.equal(r.値.色.filter((e) => e.値 === '#ffffff').length, 1);
  assert.equal(r.値.色.find((e) => e.値 === '#ffffff').回数, 2);
});

test('type 属性の値が空の部品は、種類の属性を null にする', { skip: AJV_SKIP }, () => {
  const r = only('empty-type', 'a.html', '<input type="" class="f">\n');
  assert.equal(r.部品[0].種類の属性, null);
});

test('値の使いみちごとの見つかり方は、値の使いみちの表の使いみちごとに 1 件を持ち、関係する部品の定義がリポジトリにないクラスで、外の仕組みの CSS で決まると見られる', { skip: AJV_SKIP }, () => {
  const list = collect(writeMechanismFixture(writeFixture(path.join(tmp, 'usage'))), '2026-01-15T09:00')[FINDINGS_KEY];
  assert.equal(list.length, USAGES().length);
  const primary = list.find((f) => f.値の使いみち.トークンの名前 === 'colors.primary');
  assert.equal(primary.判定, '案件の中で決まっていない');
  assert.deepEqual(primary.関係する部品.find((r) => r.部品 === 'ui_button[type=primary].btn-main'), { 部品: 'ui_button[type=primary].btn-main', 回数: 1, 定義がリポジトリにないクラス: ['btn-main'] });
  assert.equal(primary.見立て, '外の仕組みの CSS(画面が読み込む部品の仕組みの CSS)で決まると見られる');
  assert.equal(primary.人にしてほしいこと, '外の CSS のファイルか、画面の URL を渡す');
});

// 集めた順に頼らずに比べるため、文字の順に並べる。
const colorsOf = (r) => r.値.色.map((e) => e.値).sort();

test('設定の JSON の「style を組み立てる属性の名前の形」に合う属性は、:style と同じに、オブジェクトの値を宣言として読む', { skip: AJV_SKIP }, () => {
  const known = colorsOf(only('style-known', 'a.html', `<p :style="{ color: '#112233' }">a</p>\n`));
  assert.deepEqual(known, ['#112233']);
  for (const [i, attr] of ['x-bind:style', '[ngStyle]', 'v-bind:style'].entries()) {
    assert.deepEqual(colorsOf(only(`style-${i}`, 'a.html', `<p ${attr}="{ color: '#112233' }">a</p>\n`)), known, attr);
  }
  // オブジェクトでない値は、組み立てる style の保留にする。
  assert.ok(only('style-bind', 'a.html', '<p [style.color]="c">a</p>\n').保留.some((h) => h.種類 === '組み立てる style' && h.何が === 'c'));
});

test('設定の JSON の「CSS を書くタグ付きテンプレートの関数」の中は、名前を問わず CSS として読む', { skip: AJV_SKIP }, () => {
  for (const [i, head] of ['css', 'styled.div', 'styled(Box).attrs({ role: "note" })', 'injectGlobal', 'global'].entries()) {
    assert.deepEqual(colorsOf(only(`tagged-${i}`, 'a.js', `const s = ${head}\`\n  color: #445566;\n\`;\n`)), ['#445566'], head);
  }
});

test('設定の JSON の「見た目を決めるオブジェクトを受け取る関数」の呼び出しは保留にし、名前の一部が同じだけの関数は保留にしない', { skip: AJV_SKIP }, () => {
  const held = (name, text) => only(name, 'a.js', text).保留.filter((h) => h.何が === 'a.js の style のオブジェクト').length;
  assert.equal(held('obj-1', 'const s = StyleSheet.create({ a: { color: x } });\n'), 1);
  assert.equal(held('obj-2', 'const s = recipe({ base: { color: x } });\n'), 1);
  assert.equal(held('obj-3', 'const s = style({ color: x });\n'), 1);
  assert.equal(held('obj-4', 'const c = getComputedStyle(el, { a: 1 });\nel.style({ a: 1 });\n'), 0);
});

test('設定の JSON の「クラスの名前で値を書く CSS の指令」の文は、@apply と同じに、指令の名前つきの保留にする', { skip: AJV_SKIP }, () => {
  const r = only('directive', 'a.css', '.a { @apply p-2; }\n.b { --at-apply: m-1; }\n');
  assert.deepEqual(r.保留.filter((h) => h.種類 === 'クラス名の中の値').map((h) => h.何が), ['@apply p-2', '--at-apply m-1']);
  assert.ok(!r.CSS変数.some((v) => v.名前 === '--at-apply'));
});

test('設定の JSON の「テンプレートの区切り」を持つ style の値と type の値は、<%= %> と同じに組み立てる値にする', { skip: AJV_SKIP }, () => {
  for (const [i, t] of [['<%= c %>', '<%= k %>'], ['{% c %}', '{% k %}'], ['<?= c ?>', '<?= k ?>']].entries()) {
    const r = only(`tpl-${i}`, 'a.html', `<input type="${t[1]}" class="f" style="color: ${t[0]}">\n`);
    assert.equal(r.部品[0].種類の属性, null, t[1]);
    assert.ok(r.保留.some((h) => h.種類 === '組み立てる style'), t[0]);
    assert.ok(r.保留.some((h) => h.種類 === '組み立てる種類の属性'), t[1]);
  }
});

test('Ajv 一式がないときは、入れてよいかを聞く step へ進む終了コード 8', { skip: AJV_SKIP }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-no-ajv-'));
  try {
    fs.writeFileSync(path.join(d, 'a.css'), '.a { color: #123456; }\n');
    const r = spawnSync(process.execPath, [path.join(HERE, '..', 'collect-inventory.mjs'), d, d, '2026-01-15T09:00', d], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(d, 'ない') } });
    assert.equal(r.status, 8, r.stderr);
    assert.match(r.stderr, /1 回だけ聞き、入れて/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
