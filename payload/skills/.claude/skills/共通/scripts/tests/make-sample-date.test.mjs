#!/usr/bin/env node
// 目的: make-sample.mjs が、流す日と時刻によらず、同じ中身の見本を作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sample-date-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// new Date() と Date.now() を、環境変数 FAKE_NOW の日時に固定する前処理。見本を作るコマンドの子のプロセスにも、NODE_OPTIONS で渡る。
const FAKE_DATE = 'data:text/javascript,' + encodeURIComponent('const R=Date;const t=new R(process.env.FAKE_NOW).getTime();globalThis.Date=class extends R{constructor(...a){if(a.length===0)super(t);else super(...a);}static now(){return t;}};');

function makeAt(dir, now) {
  fs.mkdirSync(dir, { recursive: true });
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'make-sample.mjs'), dir], { encoding: 'utf8', env: { ...process.env, FAKE_NOW: now, NODE_OPTIONS: `--import ${FAKE_DATE}` } });
  assert.equal(r.status, 0, r.stderr);
}

// フォルダの下のすべてのファイルを、見本のフォルダのパスを <見本> に置き換えた中身で返す。
function readAll(dir) {
  const out = {};
  // 2 つの見本はフォルダのパスが違うので、中身の違いとしないように同じ語に置き換える。一時フォルダがリンクを通るときは、実体のパスが別の文字列になるので、長い実体のパスを先に置き換える
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = fs.readFileSync(p, 'utf8').split(fs.realpathSync(dir)).join('<見本>').split(dir).join('<見本>'); } };
  walk(dir);
  return out;
}

test('流す日と時刻を差し替えて 2 回作った見本は、すべてのファイルが同じ中身になる', { skip: AJV_SKIP }, () => {
  const a = path.join(tmp, 'a');
  const b = path.join(tmp, 'b');
  makeAt(a, '2026-01-15T10:20:00');
  makeAt(b, '2027-03-02T23:45:00');
  const ra = readAll(a);
  const rb = readAll(b);
  // ファイルを読んだ順の違いを、中身の違いとしないように、名前の順に並べて比べる
  assert.deepEqual(Object.keys(ra).sort(), Object.keys(rb).sort());
  for (const k of Object.keys(ra)) assert.equal(ra[k], rb[k], `${k} が、流す日によって変わる`);
});
