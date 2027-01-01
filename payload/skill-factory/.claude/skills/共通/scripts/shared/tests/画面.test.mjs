// テスト仕様書の部品 7 個。見本のテストケースから、スキルと同じ呼び方で HTML を作って調べる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { judgeSync } from '../確かめる.mjs';
import { SHARED, SKILLS, node, put, skillOf, tmp } from './部品.mjs';

const name = skillOf('テスト仕様書/画面.json');
for (const f of ['まとめ.sql/画面.sql', '画面.html', '画面.css', 'まとめ.sql/形だけ.sql', '種類の既定.md', '観点表の既定.md']) skillOf(`テスト仕様書/${f}`);
const tests = path.join(SKILLS, 'designing-black-box-test-cases', 'scripts', 'tests');
const sample = path.join(tests, '見本の JSON', 'テストケース-単体.json');
const read = () => JSON.parse(fs.readFileSync(sample, 'utf8'));
const make = (skill, input, out, ...more) => node([path.join(skill, '..', '共通', 'scripts', 'shared', 'HTMLを作る.mjs'), path.join(skill, 'scripts', 'shared', 'テスト仕様書', '画面.json'), input, out, ...more]);
const skill = path.join(SKILLS, name);

test('テスト仕様書/画面.json: 件数を表示し、同じ中身は 3、違う中身は --yes がないと 4 で書かない', (t) => {
  const d = tmp(t), out = path.join(d, 'a.html');
  const first = make(skill, sample, out);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout.trim(), `書いた: ${out}(テストケース ${read().テストケース.length} 件)`);
  assert.equal(make(skill, sample, out).status, 3);
  fs.writeFileSync(out, 'old');
  assert.equal(make(skill, sample, out).status, 4);
  assert.equal(fs.readFileSync(out, 'utf8'), 'old');
});

test('テスト仕様書/まとめ.sql/画面.sql: すべてのテストケースの ID と確かめることが HTML に入る', (t) => {
  const d = tmp(t), j = read(), out = path.join(d, 'a.html');
  j.確かめる範囲 = '目印<b>の文';
  const r = make(skill, put(d, 'a.json', j), out);
  assert.equal(r.status, 0, r.stderr);
  // 埋め込みの JSON を除いた、画面に書いた所だけを見る
  const html = fs.readFileSync(out, 'utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g, '');
  for (const c of j.テストケース) {
    assert.ok(html.includes(c.ID), c.ID);
    assert.ok(html.includes(c.確かめること), c.確かめること);
  }
  assert.ok(html.includes('<div class="lbl">確かめる範囲</div><p>目印&lt;b&gt;の文</p>'));
});

test('テスト仕様書/画面.html: 左の目次の枠と、切り替えの印と、工程の名前を持つ HTML になる', (t) => {
  const d = tmp(t), out = path.join(d, 'a.html');
  assert.equal(make(skill, sample, out).status, 0);
  const html = fs.readFileSync(out, 'utf8');
  assert.match(html, /<div class="layout">/);
  assert.match(html, /<(nav|aside|div) class="side"/);
  assert.match(html, /<title>[^<]*単体[^<]*<\/title>/);
});

test('テスト仕様書/画面.css: 隠した行と画面を見せない決まりが、共通の見た目のあとに入る', (t) => {
  const d = tmp(t), out = path.join(d, 'a.html');
  assert.equal(make(skill, sample, out).status, 0);
  const html = fs.readFileSync(out, 'utf8');
  const common = html.indexOf('--so-surface');
  for (const rule of ['.side[hidden]{display:none}', '.item[hidden],.grp[hidden]{display:none}', '.view[hidden]{display:none}']) assert.ok(html.indexOf(rule) > common, rule);
});

test('テスト仕様書/まとめ.sql/形だけ.sql: 形に合う JSON には問題を追加しない', () => {
  const rules = path.join(skill, 'scripts', 'shared', 'テスト仕様書', 'まとめ.sql/形だけ.sql');
  const schema = path.join(skill, 'references', 'テストケースの JSON の形.schema.json');
  const r = judgeSync({ rules, schemas: { 中身: schema }, inputs: { 中身: { パス: sample } } });
  assert.deepEqual(r.問題, []);
});

// references/ に表がないスキルは、既定の表を読む
test('テスト仕様書/観点表の既定.md: テスト観点表.md がないスキルは、既定の表の観点で HTML を作る', (t) => {
  // 画面.json を使うスキルのうち、自分の references/ に表がない物。共通/ の表も消した写しで、既定の表を読ませる
  const bare = ['automating-e2e-test-execution', 'designing-black-box-test-cases', 'setting-up-test-case-provisional-values'].find((s) => !fs.existsSync(path.join(SKILLS, s, 'references', 'テスト観点表.md')));
  assert.ok(bare, 'テスト観点表.md を持たないスキルがない');
  const d = tmp(t), out = path.join(d, 'a.html');
  for (const f of fs.readdirSync(path.join(tests, '受注の見本'))) fs.copyFileSync(path.join(tests, '受注の見本', f), path.join(d, f));
  for (const n of ['共通', bare]) fs.cpSync(path.join(SKILLS, n), path.join(d, n), { recursive: true, filter: (p) => !/[\\/](\.tools|tests|\.claude)$/.test(p) });
  fs.rmSync(path.join(d, '共通', 'references', 'テスト観点表.md'));
  const r = make(path.join(d, bare), path.join(d, 'テストケース-結合.json'), out);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(out, 'utf8').includes('相互運用性'));
});

// 結合と総合は テストの種類.md が必須なので、単体の見本で、表を消した写しを流す
test('テスト仕様書/種類の既定.md: テストの種類.md がないスキルは、既定の表を読んで単体の HTML を作る', (t) => {
  const d = tmp(t), out = path.join(d, 'a.html');
  for (const n of ['共通', name]) fs.cpSync(path.join(SKILLS, n), path.join(d, n), { recursive: true, filter: (p) => !/[\\/](\.tools|tests|\.claude)$/.test(p) });
  for (const n of ['共通', name]) fs.rmSync(path.join(d, n, 'references', 'テストの種類.md'), { force: true });
  const r = make(path.join(d, name), sample, out);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(out, 'utf8').includes('TC-001'));
});
