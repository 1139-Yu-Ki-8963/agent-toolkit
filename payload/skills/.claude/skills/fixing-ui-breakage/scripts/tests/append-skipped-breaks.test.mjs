#!/usr/bin/env node
// 目的: 直さない崩れを理由と一緒に一覧に残し、次の「全部直して」から除くかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 決まり/e2eを動かす.json の行 select-breaks、../直しを書く.mjs(直さない)、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { project } from './sample-project.mjs';

test('直さない指摘を理由と一緒に一覧に残し、次の「全部直して」から除く', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 は直さない(名前は 120px で切る決まりのため)' });
  try {
    assert.equal(p.select().status, 0);
    const r = p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '直さない', p.tmp);
    assert.equal(r.status, 0, r.stderr);
    const kept = JSON.parse(fs.readFileSync(path.join(p.app, 'ui-check-results', '直さないと決めた崩れの一覧.json'), 'utf8'));
    assert.deepEqual(kept.記録.map((x) => [x.部品の名前, x.種類, x.理由]), [['会員の一覧', '切れる', '名前は 120px で切る決まりのため']]);
    p.put(path.join(p.tmp, '返事.txt'), '全部直して');
    const again = JSON.parse(p.select().stdout);
    assert.deepEqual([again.fix, again.left], [[2], [1]]);
  } finally { p.close(); }
});
