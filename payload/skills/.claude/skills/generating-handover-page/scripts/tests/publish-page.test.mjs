#!/usr/bin/env node
// 目的: publish-page.mjs が、新しく書く、同じ中身は書かない、違う中身は --yes のときだけ上書きする、を守るかを確かめる
// 引数: なし
// 読むもの: ../publish-page.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { run } from './kit.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-publish-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const source = path.join(tmp, '元.html');
const kit = path.join(tmp, '渡す 一式');
const target = path.join(kit, 'これだけお読みください.html');
fs.mkdirSync(kit);

test('新しく書き、同じ中身は書かず、違う中身は確認が要る', () => {
  fs.writeFileSync(source, '1');
  assert.equal(run('publish-page.mjs', [source, `${kit}/`]).status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), '1');
  const same = run('publish-page.mjs', [source, kit]);
  assert.equal(same.status, 3);
  assert.match(same.stdout, /これだけお読みください\.html\(変更なし\)/);
  fs.writeFileSync(source, '2');
  assert.equal(run('publish-page.mjs', [source, kit]).status, 4);
  assert.equal(fs.readFileSync(target, 'utf8'), '1', 'やめるときは、今の HTML が変わらない');
  assert.equal(run('publish-page.mjs', [source, kit, '--yes']).status, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), '2');
});

test('シンボリックリンクには書かない', () => {
  const outside = path.join(tmp, '外.html');
  fs.writeFileSync(outside, 'x');
  fs.rmSync(target, { force: true });
  fs.symlinkSync(outside, target);
  assert.equal(run('publish-page.mjs', [source, kit, '--yes']).status, 1);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'x');
});

test('引数の誤りは 2', () => {
  assert.equal(run('publish-page.mjs', [source]).status, 2);
});
