#!/usr/bin/env node
// 目的: resolve-inputs.mjs が、依頼の文面の台帳のフォルダと出力先を読み、ないときは作業のフォルダの下の 台帳/ のいちばん新しい日時のフォルダと 台帳の検査/ にし、台帳がないときに終了コード 1 で止まるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp, runNode } from './ledger-fixture.mjs';

const mk = (tmp, rel) => { fs.mkdirSync(path.join(tmp, rel), { recursive: true }); fs.writeFileSync(path.join(tmp, rel, '台帳.json'), '{}'); };
test('依頼になければ、台帳/ のいちばん新しい日時のフォルダと、台帳の検査/ を既定にする', () => {
  const tmp = mkTmp('resolve-inputs');
  try {
    mk(tmp, '台帳/2026-12-01-090000');
    mk(tmp, '台帳/2026-12-02-090000');
    const r = runNode('resolve-inputs.mjs', [tmp, '台帳を検査して', '--日時', '2026-12-18-110000']);
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout);
    assert.equal(j.台帳のフォルダ, path.join(path.resolve(tmp), '台帳', '2026-12-02-090000'));
    assert.equal(j.出力先のフォルダ, path.join(path.resolve(tmp), '台帳の検査'));
    assert.equal(j.検査の日時, '2026-12-18-110000');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
test('依頼が台帳のフォルダと出力先を書いているときは、その値にする', () => {
  const tmp = mkTmp('resolve-inputs');
  try {
    mk(tmp, '台帳/2026-12-02-090000');
    mk(tmp, 'ほかの台帳/2026-11-01-090000');
    const r = runNode('resolve-inputs.mjs', [tmp, '「ほかの台帳」を検査して。出力先は 結果/', '--日時', '2026-12-18-110000']);
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout);
    assert.ok(j.台帳のフォルダ.endsWith(path.join('ほかの台帳', '2026-11-01-090000')));
    assert.ok(j.出力先のフォルダ.endsWith(`${path.sep}結果`));
    const direct = runNode('resolve-inputs.mjs', [tmp, '台帳/2026-12-02-090000 を検査して', '--日時', '2026-12-18-110000']);
    assert.ok(JSON.parse(direct.stdout).台帳のフォルダ.endsWith('2026-12-02-090000'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
test('台帳がないときは、台帳を作るスキルを先に流す旨を出して終了コード 1 で止まり、引数の誤りは 2 で止まる', () => {
  const tmp = mkTmp('resolve-inputs');
  try {
    const r = runNode('resolve-inputs.mjs', [tmp, '台帳を検査して']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: 台帳を作るスキル generating-specification-ledger を先に流して/);
    assert.equal(runNode('resolve-inputs.mjs', [tmp]).status, 2);
    assert.equal(runNode('resolve-inputs.mjs', [tmp, 'x', '--日時', 'あした']).status, 2);
    const now = runNode('resolve-inputs.mjs', [tmp, 'x']);
    assert.equal(now.status, 1);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
