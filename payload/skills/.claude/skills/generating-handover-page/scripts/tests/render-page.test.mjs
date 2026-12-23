#!/usr/bin/env node
// 目的: render-page.mjs が、同じ設定から同じ HTML を作り、章と見本の順、エスケープ、リンクの形、入力欄を持つかを確かめる
// 引数: なし
// 読むもの: ../render-page.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test, { after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { makeKit, run } from './kit.mjs';

const kit = AJV_SKIP ? null : makeKit();
after(() => kit?.remove());
const make = (name, change) => {
  const out = path.join(kit.tmp, name);
  const r = run('render-page.mjs', [kit.config(change), kit.dir, out]);
  return { r, out, html: r.status === 0 ? fs.readFileSync(out, 'utf8') : null };
};

test('合格の条件 5: 同じ設定を 2 回渡すと、同じ HTML ができる', { skip: AJV_SKIP }, () => {
  assert.equal(make('a.html').html, make('b.html').html);
});

test('7 つの章が順に並び、見本は種類の順で新しいタブで開く', { skip: AJV_SKIP }, () => {
  const { html } = make('a.html');
  const titles = [...html.matchAll(/<span class="num">\d<\/span><span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(titles, ['渡すスキル', 'サンプル商店の返品の受付での見本', 'プロジェクトのための補足資料', '最初から最後までを実行するプロンプト', '使うツールと、使ってよいかの確認', '取り扱いと、実行のときの注意', '資料へのお願い']);
  const links = [...html.matchAll(/<a class="so-card sample" href="([^"]+)" target="_blank" rel="noopener noreferrer"/g)].map((m) => decodeURIComponent(m[1]).split('/').pop());
  assert.deepEqual(links, ['E2Eの結果.html', '返品.spec.js', 'テストケース.md', 'シナリオ.md']);
  assert.ok(!html.includes('業務: '), '業務が 1 つのときは、業務の見出しを出さない');
});

test('業務が 2 つ以上あるときは、業務の見出しで分ける', { skip: AJV_SKIP }, () => {
  const { html } = make('c.html', (c) => { c.確かめた範囲.業務.push('交換'); c.見本[0].業務の名前 = '交換'; });
  assert.ok(html.includes('<h4>業務: 返品</h4>') && html.includes('<h4>業務: 交換</h4>'));
});

test('</script> と <>& は文字として出し、値の中の {{ }} は置き換えない', { skip: AJV_SKIP }, () => {
  const { html } = make('d.html', (c) => { c.注意[0] = '</script><script>alert(1)</script> & {{MAIN}}'; });
  assert.ok(html.includes('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; {{MAIN}}'));
  assert.equal(html.match(/<\/script>/g).length, 2);
});

test('日本語と空白を含むパスは、URL の形にしたリンクから開ける', { skip: AJV_SKIP }, () => {
  const { html } = make('a.html');
  const target = /<a href="(\.\/%E8%A3%9C[^"]+)"/.exec(html)[1];
  assert.ok(!target.includes(' '));
  assert.ok(fs.existsSync(path.join(kit.dir, decodeURIComponent(target))));
});

test('入力欄は、選べる値があるときは select、ないときは input にする', { skip: AJV_SKIP }, () => {
  const { html } = make('a.html');
  assert.match(html, /<select data-field="工程"/);
  assert.match(html, /<input type="text" data-field="アプリのリポジトリのパス"/);
  assert.match(html, /data-slot="工程">【入れる値: 工程】<\/span>/);
  for (const [pre] of html.matchAll(/<pre[\s\S]*?<\/pre>/g)) assert.doesNotMatch(pre, /\{\{/);
});

test('外れがあると HTML を書かない', { skip: AJV_SKIP }, () => {
  const { r, out } = make('e.html', (c) => { c.見本[0].パス = 'ない.md'; });
  assert.equal(r.status, 1);
  assert.ok(!fs.existsSync(out));
});

test('引数が足りないときは 2', () => {
  assert.equal(run('render-page.mjs', []).status, 2);
});

test('Ajv がないときは、理由と次にすることを 2 行で出し、設定の外れにしない', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-noajv-'));
  try {
    fs.writeFileSync(path.join(dir, 'config.json'), '{}');
    const script = fileURLToPath(new URL('../render-page.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [script, path.join(dir, 'config.json'), dir, path.join(dir, 'out.html')], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: dir } });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*Ajv/m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
    assert.doesNotMatch(r.stderr, /外れが/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('設置のプロンプトは、置くスキルのフォルダと、補足資料のパスと置く場所を持つ', { skip: AJV_SKIP }, () => {
  const { html } = make('e.html', (c) => { c.渡すスキル[1].扱い = '実施済み。補足資料で渡す'; });
  const [install, run] = [...html.matchAll(/<pre[\s\S]*?<\/pre>/g)].map((m) => m[0]);
  assert.ok(install.includes('- generating-test-cases-sample'));
  assert.ok(install.includes('- fixing-test-cases-sample'));
  assert.ok(!install.includes('- setting-up-test-data-sample'));
  assert.ok(install.includes('- 補足資料/店の 決まり/返品の 流れ.md → docs/業務 の下'));
  assert.ok(!run.includes('置く補足資料'));
});
