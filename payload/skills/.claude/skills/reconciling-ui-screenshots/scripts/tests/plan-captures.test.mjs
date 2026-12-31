#!/usr/bin/env node
// 目的: 決まり/撮影の計画.sql が、e2e/ の準備と確定した依頼から、画面と幅と配色の組ごとの撮影の計画を書き、利用者の名前が一覧にないとき 1、e2e/ の準備がないとき 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { identityOf, screenId } from '../見た目の差.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const run = (tmp) => spawnSync(process.execPath, [script, '決まり/撮影の計画.sql', `一時:=${tmp}`], { encoding: 'utf8' });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

// 見本の e2e/ の準備を作る。users が null のときは lib/users.mjs を作らない。
function makeKit(repo, users, screens) {
  const e2e = path.join(repo, 'e2e');
  for (const f of ['e2e.config.ts', 'lib/run-e2e.mjs', 'node_modules/e2e/package.json', 'node_modules/@e2e-dev/web/package.json']) put(path.join(e2e, f), '{}');
  put(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { screens: screens.map((url) => ({ url })) } } }));
  if (users) put(path.join(e2e, 'lib', 'users.mjs'), `export const loginUsers = ${JSON.stringify(users.map((name) => ({ name, role: 'x' })))};\n`);
  return e2e;
}

test('決まり/撮影の計画.sql は、計画を書いて 0、利用者の名前が一覧にないとき 1、準備がないときと画面が決まらないとき 2 で終わる', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'plan-captures-'));
  try {
    const repo = path.join(tmp, 'app');
    const work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    const confirm = (o) => fs.writeFileSync(path.join(work, 'confirmed-request.json'), JSON.stringify({ repo, screens: ['/orders'], mode: '比べる', widths: [1280], schemes: ['light'], user: '既定', ...o }));
    confirm({});
    assert.equal(run(work).status, 2, 'e2e/ がないとき');
    const e2e = makeKit(repo, ['店員', '店長'], []);
    let r = run(work);
    assert.equal(r.status, 0, r.stderr);
    // node_modules の中だけがないときは、入れてよいかを聞く 127。ほかのファイルもないときは 2
    fs.renameSync(path.join(e2e, 'node_modules'), path.join(e2e, '外した'));
    r = run(work);
    assert.equal(r.status, 127, r.stderr);
    assert.match(r.stderr, /入れてよいかを 1 回だけ聞き/);
    fs.renameSync(path.join(e2e, 'e2e.config.ts'), path.join(e2e, '外した設定'));
    assert.equal(run(work).status, 2, '仕組みのファイルもないとき');
    fs.renameSync(path.join(e2e, '外した設定'), path.join(e2e, 'e2e.config.ts'));
    fs.renameSync(path.join(e2e, '外した'), path.join(e2e, 'node_modules'));
    const plan = JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8'));
    assert.equal(plan.captures.length, 1);
    assert.equal(plan.captures[0].user, '店員');
    assert.equal(plan.captures[0].baselineFile, `screens/${screenId('/orders')}/vrt/1280px-light.png`);
    confirm({ user: '管理者' });
    r = run(work);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /外れ: user: 「管理者」/);
    confirm({ screens: [] });
    assert.equal(run(work).status, 2, '画面の一覧が空のとき');
    // 画面と幅と配色の組ごとに 1 件。基準の有無と、基準の記録と記入の隠す箇所が入る。値の入る区切りを持つ url は撮らない
    put(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { screens: [{ url: '/a' }, { url: '/b/:id' }, { url: '/a' }, { url: 'x' }, { url: '/b' }] } } }));
    put(path.join(e2e, 'screens', screenId('/a'), 'vrt', '基準.json'), JSON.stringify({ version: 1, url: '/a', screen: screenId('/a'), environment: { platform: 'darwin', browserVersion: '1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' },
      items: [{ identity: identityOf('/a', 1280, 'light'), number: 'V001', width: 1280, scheme: 'light', file: 'screens/a/vrt/1280px-light.png', sha256: 'a'.repeat(64), imageWidth: 1, imageHeight: 1, truncated: false }],
      masks: [{ identity: 'b'.repeat(64), number: 'M001', selector: '.clock', file: 'a', line: 1, quote: 'quote' }], approvals: [] }));
    put(path.join(work, 'masks.json'), JSON.stringify({ masks: [{ url: '/b', selector: '.rand', file: 'f', line: 1, quote: 'quote' }], answers: [] }));
    confirm({ screens: [], mode: '基準を作る', widths: [1280, 375], schemes: ['light', 'dark'], user: 'なし' });
    r = run(work);
    assert.equal(r.status, 0, r.stderr);
    const many = JSON.parse(r.stdout);
    assert.equal(many.repeats, 2);
    assert.equal(many.captures.length, 8);
    const a = many.captures.find((c) => c.url === '/a' && c.width === 1280 && c.scheme === 'light');
    assert.equal(a.hasBaseline, true);
    assert.deepEqual(a.masks, ['.clock']);
    assert.equal(a.identity, identityOf('/a', 1280, 'light'));
    assert.equal(many.captures.find((c) => c.url === '/a' && c.width === 375).hasBaseline, false);
    assert.deepEqual(many.captures.find((c) => c.url === '/b').masks, ['.rand']);
    fs.unlinkSync(path.join(work, 'masks.json'));
    fs.unlinkSync(path.join(e2e, 'lib', 'users.mjs'));
    confirm({ screens: ['/x'] });
    r = run(work);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8')).captures[0].user, 'なし');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
