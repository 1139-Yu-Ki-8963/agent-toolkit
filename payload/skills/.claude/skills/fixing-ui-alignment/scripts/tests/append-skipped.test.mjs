#!/usr/bin/env node
// 目的: 直さないずれを理由と指紋と一緒に一覧に残し、次の「全部直して」から除くかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 決まり/e2eを動かす.json の行 select-misalignments、../直しを書く.mjs(直さない)、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { project } from './sample-project.mjs';

test('直さないずれを一覧に残し、同じずれは件を増やさずに理由を替え、次の「全部直して」から除く', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 は直さない(意図した下げ)' });
  try {
    const add = () => { const s = p.select(); assert.equal(s.status, 0, s.stderr); const r = p.run('../../共通/scripts/直しを書く.mjs', '整列', '直さない', p.tmp); assert.equal(r.status, 0, r.stderr); return JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録; };
    const [first] = add();
    assert.deepEqual([first.番号, first.指紋, first.理由], ['A001', p.prints[0], '意図した下げ']);
    p.put(`${p.tmp}/返事.txt`, '1 は直さない(見出しの決まり)');
    assert.deepEqual(add().map((x) => [x.番号, x.識別, x.理由]), [['A001', first.識別, '見出しの決まり']]);
    p.put(`${p.tmp}/返事.txt`, '全部直して。5 は案 1');
    const again = JSON.parse(p.select().stdout);
    assert.deepEqual([again.fix.includes(1), again.left], [false, [1]]);
  } finally { p.close(); }
});
test('直さないずれがないときは、一覧を作らない', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して' });
  try { p.select(); assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '直さない', p.tmp).status, 0); assert.equal(fs.existsSync(p.skipFile), false); } finally { p.close(); }
});
