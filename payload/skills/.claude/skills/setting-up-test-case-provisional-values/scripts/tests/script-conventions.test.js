#!/usr/bin/env node
// 目的: render-html.js、check-html.js、check-test-cases-json.js が、止まるときに「理由:」と「ユーザーが次にすること:」で始まる 2 行を標準エラーに出すかと、render-html.js が、サイドバーの頭の名前の字の大きさと行の高さ、モーダルの後ろの暗い地の色を、共通の css の変数で書くかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../check-html.js、../check-test-cases-json.js(check-html.js がないスキルでは、check-html.js の分を飛ばす)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// このファイルは、designing-black-box-test-cases、automating-e2e-test-execution、setting-up-test-case-provisional-values の scripts/tests に、同じ字で置く
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const scripts = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'conv-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(scripts, name), ...a], { encoding: 'utf8' });
const twoLines = (r) => {
  assert.ok(r.status !== 0, '終了コードが 0: ' + r.stdout);
  const lines = r.stderr.split('\n').filter((l) => l);
  const a = lines.findIndex((l) => l.startsWith('理由: '));
  const b = lines.findIndex((l) => l.startsWith('ユーザーが次にすること: '));
  assert.ok(a >= 0, '「理由:」で始まる行がない: ' + r.stderr);
  assert.ok(b >= 0, '「ユーザーが次にすること:」で始まる行がない: ' + r.stderr);
  assert.ok(a < b, '「理由:」の行が先: ' + r.stderr);
};
const bad = path.join(tmp, 'bad.json');
fs.writeFileSync(bad, '{');
const empty = path.join(tmp, 'empty.json');
fs.writeFileSync(empty, '{}');
for (const name of ['render-html.js', 'check-html.js', 'check-test-cases-json.js']) {
  const skip = !fs.existsSync(path.join(scripts, name)) && name + ' がない';
  const withArgs = (json) => (name === 'check-test-cases-json.js' ? run(name, json) : run(name, json, path.join(tmp, 'out.html')));
  test(`${name}: 引数が足りないとき、理由とユーザーが次にすることの 2 行を標準エラーに出す`, { skip }, () => twoLines(run(name)));
  test(`${name}: JSON として読めないとき、理由とユーザーが次にすることの 2 行を標準エラーに出す`, { skip }, () => twoLines(withArgs(bad)));
  test(`${name}: 形から外れた JSON のとき、理由とユーザーが次にすることの 2 行を標準エラーに出す`, { skip }, () => twoLines(withArgs(empty)));
}

test('render-html.js: サイドバーの頭の名前の字の大きさと行の高さと、モーダルの後ろの暗い地の色を、共通の css の変数で書く', () => {
  const src = fs.readFileSync(path.join(scripts, 'render-html.js'), 'utf8');
  // CSS の 1 つの規則の中だけを見て、ほかの規則の変数を数えないため
  const sname = (src.match(/\.sname\{[^}]*\}/) || [''])[0];
  assert.ok(/font-size:var\(--so-text-[a-z0-9]+\)/.test(sname) && /line-height:var\(--so-leading-[a-z0-9]+\)/.test(sname), '.sname の字の大きさと行の高さが変数でない: ' + sname);
  // 背景の色が、変数を通さずに直接書かれていないかを見るため
  const backdrops = src.match(/\.tcdlg::backdrop\{[^}]*\}/g) || [];
  assert.ok(backdrops.length >= 1 && backdrops.every((b) => /var\(--so-/.test(b) && !/rgba?\(|#[0-9a-f]{3,8}/i.test(b)), '::backdrop が変数だけで書かれていない: ' + backdrops.join(' '));
});
