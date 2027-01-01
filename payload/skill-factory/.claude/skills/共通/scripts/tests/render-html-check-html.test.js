#!/usr/bin/env node
// 目的: render-html.js が、テストケースの JSON から HTML を書き、外れた JSON を書かず、仕様書の確かめ がその HTML と食い違いを確かめることを確かめる。
// 引数: なし
// 読むもの: ../render-html.js、../決まり/まとめ.sql/仕様書の確かめ.sql、../仕様書をブラウザで測る.js、./worst-case-fixtures.js(見本の JSON を読む)、見本の JSON
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて成功。0 でないときは失敗(Playwright のブラウザを起動できないときは、ブラウザが要るテストを飛ばす)
// 流し方: node --test scripts/tests/render-html-check-html.test.js
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const fx = require('./worst-case-fixtures');

const RENDER = [path.join(__dirname, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(__dirname, '..', 'shared/テスト仕様書/画面.json')];
const 確かめ = require('./仕様書の確かめの呼び方.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-html-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const put = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(obj, null, 2)); return p; };
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const run = (...a) => spawnSync(process.execPath, [...RENDER, ...a], { encoding: 'utf8' });
const render = (obj) => { const j = put('in' + ++n + '.json', obj); const h = path.join(tmp, 'out' + n + '.html'); const r = run(j, h); assert.equal(r.status, 0, r.stderr); return { j, h, html: fs.readFileSync(h, 'utf8') }; };
// 集計の箱 1 つの中で読める字だけを比べるため、箱を切り出してタグと空白を除く。
const stat = (html, label) => { const m = html.match(new RegExp('<div class="kpi" data-stat="' + label + '">([\\s\\S]*?)</div></div>')); return m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); };
// スクリプトと CSS の中の字を、画面に出る字として数えないため。
const body = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');

test('結果入りの JSON から、集計と一覧とモーダルを持つ HTML ができ、元の JSON を書き換えない', () => {
  const j = put('res.json', fx.withResults());
  const before = sha(j);
  const h = path.join(tmp, 'res.html');
  const r = run(j, h);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sha(j), before, '元の JSON が変わっていない');
  const html = fs.readFileSync(h, 'utf8');
  assert.equal(stat(html, '全件'), '全件 4 件 全件の 100%');
  assert.equal(stat(html, '合格'), '合格 1 件 全件の 25%');
  assert.equal(stat(html, '消化率'), '消化率 50% 2 / 4 件');
  assert.equal(stat(html, '合格率'), '合格率 50% 1 / 2 件');
  assert.equal((html.match(/<tr class="tc-row"/g) || []).length, 4);
  assert.equal((html.match(/<template id="単体-tc-/g) || []).length, 4);
  assert.ok(html.includes('data-f="不合格" aria-pressed="false">不合格 1</button>'), '件数付きの絞り込みボタン');
  assert.ok(html.includes('<style>\n/* DESIGN.md'), 'assets/skill-output.css を <style> の先頭に入れる');
});

test('結果なしの JSON から、全件が実行前の HTML ができ、分母が 0 の割合は「なし」になる', () => {
  const { html } = render(fx.noResults());
  assert.equal(stat(html, '実行前'), '実行前 3 件 全件の 100%');
  assert.equal(stat(html, '合格'), '合格 0 件 全件の 0%');
  assert.equal(stat(html, '消化率'), '消化率 0% 0 / 3 件');
  assert.equal(stat(html, '合格率'), '合格率 なし 0 / 0 件');
  assert.equal((html.match(/class="pill r-none"/g) || []).length, 3 + 3, '一覧の 3 つとモーダルの 3 つが点線の実行前の札');
});

test('合格と不合格だけの JSON では、消化率が 100%、合格率が合格の割合になる', () => {
  const { html } = render(fx.passFailOnly());
  assert.equal(stat(html, '消化率'), '消化率 100% 2 / 2 件');
  assert.equal(stat(html, '合格率'), '合格率 50% 1 / 2 件');
  assert.equal(stat(html, '実行前'), '実行前 0 件 全件の 0%');
});

test('保留のテストケースは、モーダルの頭の下に、保留の理由と修正の提案を持つ箱を出す', () => {
  const { html } = render(fx.withResults());
  // ほかのテストケースのモーダルの字で合格しないように、1 件のモーダルだけを切り出すため。
  const t = html.match(/<template id="単体-tc-003"[^>]*>[\s\S]*?<\/template>/)[0];
  assert.ok(t.indexOf('data-box="hold"') > t.indexOf('class="m-env"'), '箱は頭のあと');
  assert.ok(t.indexOf('data-box="hold"') < t.indexOf('<th>前提条件</th>'), '箱は前提条件の前');
  for (const s of ['テストケースの修正の提案がある', '元の文', '直す案', '根拠', '未承認']) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('空の値に出る文言が決まっておらず'), '保留の理由は、決まった 2 つの文だけを出す');
  assert.ok(!html.match(/<template id="単体-tc-001"[^>]*>[\s\S]*?<\/template>/)[0].includes('data-box="hold"'), '合格には箱がない');
});

test('前提条件は軸ごとに 1 行で、行の頭に軸の名前を置き、先に行うテストはリンク、証跡は名前のリンクと詳しい記録の折りたたみ', () => {
  const d = fx.withResults();
  d.テストケース[1].先に行うテストケース = ['TC-001'];
  const { html } = render(d);
  // ほかのテストケースのモーダルの字で合格しないように、1 件のモーダルだけを切り出すため。
  const t = html.match(/<template id="単体-tc-002"[^>]*>[\s\S]*?<\/template>/)[0];
  for (const k of ['前提条件', '先に行うテスト', '準備']) assert.ok(t.includes('<th>' + k + '</th>'), k);
  for (const k of ['実施する利用者', '開始する画面', '事前のデータ']) assert.ok(t.includes('<span class="ax">' + k + '</span>'), k);
  assert.ok(t.includes('<td><a class="mono" href="#単体-tc-001">TC-001</a></td>'));
  assert.ok(/<summary>詳しい記録<\/summary>[\s\S]*<code class="so-code">evidence\/TC-002-001.png<\/code>/.test(t), '証跡のパスは、詳しい記録の中');
  assert.ok(!t.replace(/<details class="more">[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, '').includes('evidence/TC-002-001.png'), '詳しい記録の外に、見える字としてパスを出さない');
  assert.ok(t.includes('<th>No.</th><th>手順</th>'));
});

test('HTML の特殊文字をエスケープし、データの JSON の </script> で壊れず、バッククォートの字を出さない', () => {
  const { html } = render(fx.worst());
  const b = body(html);
  assert.ok(!b.includes('<script>alert(1)</script>'), '特殊文字を、そのまま出さない');
  assert.ok(b.includes('&lt;script&gt;alert(1)&lt;/script&gt; と &amp;amp; と &quot;引用&quot;'));
  assert.equal((html.match(/<script/g) || []).length, (html.match(/<\/script>/g) || []).length, '<script> と </script> が対になる');
  assert.ok(!b.includes('`'), 'バッククォートの字を出さない');
  assert.ok(b.includes('<code class="so-code">npm test</code>'));
  // 埋め込んだ JSON が、ブラウザが読むときと同じ範囲で読めるかを確かめるため。
  const data = JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.テストケース.length, 24);
  assert.ok(JSON.stringify(data).includes('</script>'), 'データの中の </script> が、JSON として戻る');
});

test('外れた JSON は、終了コード 1 で、HTML を書かない', () => {
  const d = fx.withResults();
  delete d.テストケース[0].手順;
  const j = put('bad.json', d);
  const h = path.join(tmp, 'bad.html');
  const r = run(j, h);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith('理由:') && r.stderr.includes('\nユーザーが次にすること:'), r.stderr);
  assert.ok(!fs.existsSync(h));
  const notJson = path.join(tmp, 'notjson.json');
  fs.writeFileSync(notJson, '{');
  assert.equal(run(notJson, h).status, 1);
  assert.ok(!fs.existsSync(h));
});

test('引数が足りないときは終了コード 2', () => {
  const r = run();
  assert.equal(r.status, 2);
  assert.ok(r.stderr.length > 0);
});

// ---------- 仕様書の確かめ(ブラウザが要るテスト) ----------
const good = render(fx.withResults());
const probe = spawnSync(process.execPath, 確かめ(good.j, good.h), { encoding: 'utf8' });
const noBrowser = probe.status === 7 || probe.status === 5;
const skip = noBrowser ? 'Playwright のブラウザを起動できないので飛ばす(終了コード ' + probe.status + ')' : false;
const check = (j, h, ...rest) => spawnSync(process.execPath, 確かめ(j, h, ...rest), { encoding: 'utf8' });

test('仕様書の確かめ は、結果入りと結果なしと最悪の値の HTML を、問題なしとする', { skip }, () => {
  assert.equal(probe.status, 0, probe.stdout + probe.stderr);
  for (const f of [fx.noResults, fx.passFailOnly, fx.worst]) {
    const r = render(f());
    const c = check(r.j, r.h);
    assert.equal(c.status, 0, c.stdout + c.stderr);
  }
});

test('仕様書の確かめ は、集計の箱、一覧の行、リンクの先、バッククォートの食い違いを見つける', { skip }, () => {
  const g = (html) => { const h = path.join(tmp, 'tamper' + ++n + '.html'); fs.writeFileSync(h, html); const c = check(good.j, h); assert.equal(c.status, 1, c.stdout + c.stderr); return c.stdout; };
  assert.match(g(good.html.replace('全件</div><div class="num">4', '全件</div><div class="num">5')), /集計: 箱「全件」/);
  assert.match(g(good.html.replace(/<tr class="tc-row"([^>]*data-case="単体-tc-004")/, '<tr hidden class="x"$1')), /一覧の行が 3 行/);
  assert.match(g(good.html.replace('href="#指摘-1"', 'href="#指摘-99"')), /#指摘-99 の先がない/);
  assert.match(g(good.html.replace('年齢 17(下限より 1 小さい)は、エラーになる</td>', '年齢 `17` は、エラーになる</td>')), /バッククォート/);
});

test('仕様書の確かめ は、引数の誤りで終了コード 2、JSON がないとき終了コード 8', () => {
  assert.equal(spawnSync(process.execPath, 確かめ(), { encoding: 'utf8' }).status, 2);
  assert.equal(check(path.join(tmp, 'ない.json'), good.h).status, 8);
});
