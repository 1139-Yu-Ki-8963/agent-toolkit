#!/usr/bin/env node
// 目的: approval-record.mjs が、記録の置き場をプロジェクトのフォルダの下に決め、同じ承認に同じ識別を付け、形に外れた記録には追記しないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの approval-record.mjs と、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { project, row } from './sample-project.mjs';
import { appendApproval, approvalFile } from '../approval-record.mjs';

test('同じ承認は同じ識別を持ち、形に外れた記録には追記しない', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '4 は直さない(理由)' });
  try {
    assert.equal(p.select().status, 0);
    const file = appendApproval(p.tmp, { files: [] }, []);
    assert.equal(file, approvalFile(p.app));
    appendApproval(p.tmp, { files: [] }, []);
    const rows = JSON.parse(fs.readFileSync(file, 'utf8')).記録;
    assert.deepEqual([rows.map((x) => x.番号), rows[0].識別 === rows[1].識別], [['B001', 'B002'], true]);
    p.put(file, { 記録: 'x' });
    assert.throws(() => appendApproval(p.tmp, { files: [] }, []));
  } finally { p.close(); }
});
