#!/usr/bin/env node
// 目的: render-html.js が、決めた仮が 0 件のときは画面「仮に決めた点」を 1 つの表で書き、1 件以上あるときは「決めた仮」と「まだ決まっていない仮」の 2 つの表に分けて書き、仕様書の確かめ がどちらの HTML でも通ることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../決まり/まとめ.sql/仕様書の確かめ.sql、../仕様書をブラウザで測る.js、見本のテストケースの JSON(スキルの samples/ か、このフォルダの 見本の JSON/ か make-sample-input/。ファイル名は テストケース-単体.json)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格(Playwright がないときは、仕様書の確かめ を流すテストだけを飛ばす)。0 でないときは失敗
// 流し方: node --test scripts/tests/render-html-decided.test.mjs
// このファイルは、designing-black-box-test-cases と setting-up-test-case-provisional-values の scripts/tests に、同じ字で置く
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const 確かめ = createRequire(import.meta.url)('./仕様書の確かめの呼び方.js');
const skill = path.join(here, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-decided-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const sample = [path.join(skill, 'samples'), path.join(here, '見本の JSON'), path.join(here, 'make-sample-input')].map((d) => path.join(d, 'テストケース-単体.json')).find((p) => fs.existsSync(p));
const base = JSON.parse(fs.readFileSync(sample, 'utf8'));
const put = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(obj, null, 2)); return p; };
const decide = (v, who, day) => '決めた: ' + v + '(決めた人: ' + who + '、決めた日: ' + day + '。テストのために決めた値)';
// 仮 1 と仮 2 を決めた仮にし、残りは未決のままにする(元の見本を書き換えず、写しを作る)
const withDecided = (n) => {
  const J = JSON.parse(JSON.stringify(base));
  const rows = J.節.仮に決めた点;
  if (n >= 1) rows[0].仮に決めた中身 = decide('/members/new', '鈴木', '2026-12-17');
  if (n >= 2) rows[1].仮に決めた中身 = decide('「登録」ボタンを押す', '名乗りなし', '2026-12-18');
  return J;
};
const render = (json, out) => { const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), json, out], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(out, 'utf8'); };
// ほかの画面の表を混ぜないため、仮に決めた点の画面だけを切り出す。
const view = (html) => (html.match(/<section class="view" id="tmp-[^"]*"[\s\S]*?<\/section>/) || [''])[0];
// 決めた仮の表と、まだ決まっていない仮の表を、別々に数えるため。
const tbodies = (v) => (v.match(/<tbody>[\s\S]*?<\/tbody>/g) || []);
const rowsOf = (b) => b.split('<tr').length - 1;
// タグと空白の違いを除き、画面で読める字だけを比べるため。
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('決めた仮が 0 件のとき、画面「仮に決めた点」は 1 つの表で、「決めた仮」の見出しを持たない', () => {
  const J = withDecided(0);
  const v = view(render(put('d0.json', J), path.join(tmp, 'd0.html')));
  const t = tbodies(v);
  assert.equal(t.length, 1, '表が 1 つ');
  assert.equal(rowsOf(t[0]), J.節.仮に決めた点.length);
  assert.ok(!v.includes('<h2>決めた仮</h2>') && !v.includes('<h2>まだ決まっていない仮</h2>'));
  assert.ok(v.includes('<th>仮に決めた中身</th>'));
});

test('決めた仮 2 件と未決の仮があるとき、画面を「決めた仮」と「まだ決まっていない仮」の 2 つの表に分ける', () => {
  const J = withDecided(2);
  const total = J.節.仮に決めた点.length;
  assert.ok(total >= 3);
  const v = view(render(put('d2.json', J), path.join(tmp, 'd2.html')));
  assert.ok(v.includes('<h2>決めた仮</h2>'), '見出し「決めた仮」');
  assert.ok(v.includes('<h2>まだ決まっていない仮</h2>'), '見出し「まだ決まっていない仮」');
  assert.ok(v.indexOf('<h2>決めた仮</h2>') < v.indexOf('<h2>まだ決まっていない仮</h2>'));
  const t = tbodies(v);
  assert.equal(t.length, 2, '表が 2 つ');
  assert.equal(rowsOf(t[0]), 2, '決めた仮の表は 2 行');
  assert.equal(rowsOf(t[1]), total - 2, '未決の表は残りの行');
  const decidedText = text(t[0]);
  assert.ok(decidedText.includes('仮-1') && decidedText.includes('/members/new') && decidedText.includes('鈴木') && decidedText.includes('2026-12-17'));
  assert.ok(decidedText.includes('仮-2') && decidedText.includes('「登録」ボタンを押す') && decidedText.includes('名乗りなし') && decidedText.includes('2026-12-18'));
  assert.ok(!decidedText.includes('決めた人:'), '決めた値の欄に、括弧の中を残さない');
  const undecidedText = text(t[1]);
  assert.ok(!undecidedText.includes('/members/new') && undecidedText.includes('仮-3'));
});

test('すべての仮が決めた仮のとき、「まだ決まっていない仮はない」と出す', () => {
  const J = withDecided(0);
  J.節.仮に決めた点.forEach((r, i) => { r.仮に決めた中身 = decide('値' + i, '鈴木', '2026-12-17'); });
  const v = view(render(put('dall.json', J), path.join(tmp, 'dall.html')));
  assert.equal(tbodies(v).length, 1);
  assert.ok(v.includes('まだ決まっていない仮はない'));
});

for (const n of [0, 2]) {
  test('決めた仮が ' + n + ' 件の HTML で、仕様書の確かめ が画面の表の行の合計を数えて通る(Playwright がなければ飛ばす)', (t) => {
    const j = put('chk' + n + '.json', withDecided(n));
    const h = path.join(tmp, 'chk' + n + '.html');
    render(j, h);
    const r = spawnSync(process.execPath, 確かめ(j, h), { encoding: 'utf8' });
    if (r.status === 7 || r.status === 5) return t.skip('Playwright かブラウザがなく、仕様書の確かめ を流せない(終了コード ' + r.status + ')');
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
}

test('決めた仮の表は、確かめる相手と指摘の列を持ち、各行にその値を出す', () => {
  const J = withDecided(2);
  const v = view(render(put('dcols.json', J), path.join(tmp, 'dcols.html')));
  const t = tbodies(v);
  // 列の名前を、本文の行の字と取り違えないため、表の頭だけを切り出す。
  const head = (v.match(/<thead>[\s\S]*?<\/thead>/g) || [])[0] || '';
  assert.ok(head.includes('<th>確かめる相手</th>') && head.includes('<th>指摘</th>'), head);
  const r0 = J.節.仮に決めた点[0];
  assert.ok(text(t[0]).includes(r0.確かめる相手), '決めた仮の 1 行目に確かめる相手');
  if (r0.指摘) assert.ok(text(t[0]).includes(r0.指摘.replace(/指摘-/, '指摘-')), '決めた仮の 1 行目に指摘');
});

test('今回の状態の集計の箱「仮に決めた点」は、決めた仮とまだ決まっていない仮の件数を分けて出す', () => {
  const J = withDecided(2);
  const total = J.節.仮に決めた点.length;
  const html = render(put('dkpi.json', J), path.join(tmp, 'dkpi.html'));
  // ほかの集計の箱の件数で合格しないように、「仮に決めた点」の箱だけを切り出すため。
  const box = (html.match(/<div class="kpi[^"]*"><div class="lbl">仮に決めた点<\/div>[\s\S]*?<\/div><\/div>/) || [''])[0];
  assert.ok(box.includes('決めた仮 2 件') && box.includes('まだ決まっていない仮 ' + (total - 2) + ' 件'), box);
  // 上と同じく、「仮に決めた点」の箱だけを切り出すため。
  const none = (render(put('dkpi0.json', withDecided(0)), path.join(tmp, 'dkpi0.html')).match(/<div class="kpi[^"]*"><div class="lbl">仮に決めた点<\/div>[\s\S]*?<\/div><\/div>/) || [''])[0];
  assert.ok(none.includes('決めた仮 0 件') && none.includes('まだ決まっていない仮 ' + total + ' 件'), none);
});
