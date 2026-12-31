#!/usr/bin/env node
// 目的: 前の回の詳細設計の表に新しい行を 1 行足したとき、上流につながらないその行が、つながりの案を出す組に入り、AI の案のどれにも入らなかったときは「上流なし」の候補として人に聞かれ、答えがないままでは書き出しが外れとして止まることを確かめる。上流のない下流の記載(関数、テストケースを含む)と、下流のない上流の記載が、1 件も落ちないことも確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、./pipeline-helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { findUnansweredItems } from '../仕様台帳.mjs';
import { answerAll, inputArgs, prepare, runScript } from './pipeline-helper.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('unlinked-downstream-rows の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('unlinked-downstream-');
const must = (r, what) => { assert.equal(r.status, 0, `${what}: ${r.stdout}${r.stderr}`); return r; };
try {
  // 前の回: 小さい見本を、すべての候補に答えて書き出す
  const root = path.join(tmp, 'p');
  const run1 = path.join(tmp, 'run1');
  prepare(root, run1, 'link');
  answerAll(run1);
  const out = path.join(tmp, '仕様管理');
  must(runScript('write-ledger.mjs', [run1, out]), '前の回の書き出し');

  // 前の回の詳細設計の表に、新しい行を 1 行足す(上流の根拠の番号を持たない)
  const DD = path.join(root, 'docs', '詳細設計', '貸出', '貸出処理.md');
  fs.writeFileSync(DD, `${fs.readFileSync(DD, 'utf8').trimEnd()}\n| P-04 | 延滞の日数を、返却日から数えて保存する | 根拠なし |\n`);
  const run2 = path.join(tmp, 'run2');
  for (const [name, args] of [['parse-sources.mjs', [run2, ...inputArgs(root), '--prev', path.join(out, 'spec.db')]], ['assign-spec-numbers.mjs', [run2]], ['link-by-number.mjs', [run2]]]) must(runScript(name, args), name);
  const added = (() => { const d = openLedger(path.join(run2, 'spec.db')); const r = d.prepare("SELECT spec_no FROM detailed_design WHERE text LIKE '%延滞の日数%'").get(); d.close(); return r.spec_no; })();
  // 番号の値は資料の並びで変わるので、5 桁の書式だけを、前後に余分な文字がないこととあわせて確かめる
  assert.match(added, /^DD-0000[0-9]$/, '新しい行に、新しい番号を振る');

  // 新しい行は、つながりの案を出す組(基本設計と詳細設計)の下流に入る
  const groups = JSON.parse(must(runScript('find-unlinked-groups.mjs', [run2]), 'find-unlinked-groups').stdout).案の組の一覧;
  const d2 = openLedger(path.join(run2, 'spec.db'));
  const inGroup = d2.prepare("SELECT group_no FROM proposal_group WHERE item_key = ? AND side = 'down' AND down_layer = '詳細設計'").all(added);
  assert.ok(inGroup.length >= 1 && inGroup.every((g) => groups.some((x) => x.組の番号 === g.group_no && x.下流の工程 === '詳細設計')), '新しい行が、案を出す組に入る');
  d2.close();

  // AI の案のどれにも入らなかった(案を出さなかった)ので、スクリプトが「上流なし」の候補にして、人に聞く
  const asked = JSON.parse(must(runScript('decide-ask-mode.mjs', [run2]), 'decide-ask-mode').stdout);
  const list = asked.候補 ?? JSON.parse(fs.readFileSync(path.join(run2, '承認の候補の一覧.json'), 'utf8')).候補;
  const mine = list.filter((c) => c.下流の記載 === added);
  assert.deepEqual(mine.map((c) => c.種類), ['上流なしの案'], '上流のない新しい行が、上流なしの候補として聞かれる');
  assert.ok(mine[0].質問の文.includes('上流の基本設計につながる記載がありません'));

  // 答えがないままでは、書き出しが外れとして止まる。却下すると答えを持つので、書き出せる(抜けとして残る)
  const blocked = runScript('write-ledger.mjs', [run2, path.join(tmp, 'blocked')]);
  assert.equal(blocked.status, 1);
  assert.ok(blocked.stderr.includes('答えを待つ候補が') || blocked.stderr.includes('答えもない記載が'), blocked.stderr);
  answerAll(run2);
  assert.deepEqual(findUnansweredItems(openLedger(path.join(run2, 'spec.db'))), [], '答えのない記載が 0 件');
  must(runScript('write-ledger.mjs', [run2, path.join(tmp, 'ok')]), '答えたあとの書き出し');

  // 関数とテストケースも、上流につながらないものは、答えのない記載として見つかる。「今は決めない」と答えると、数えない
  const run3 = path.join(tmp, 'run3');
  prepare(path.join(tmp, 'p3'), run3, 'link');
  const d3 = openLedger(path.join(run3, 'spec.db'));
  const before = findUnansweredItems(d3);
  assert.ok(before.some((x) => x.side === 'down' && x.key.endsWith('::findBook') && x.down === 'コード'), '番号のない関数');
  assert.ok(before.some((x) => x.side === 'down' && x.down === '単体テスト'), '番号のない単体テスト');
  assert.ok(before.some((x) => x.side === 'up' && x.key === 'REQ-0003' && x.down === '基本設計'), '基本設計につながらない要件');
  d3.exec(`INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('上流なしの案', 'コード', NULL, NULL, 'src/loan.ts::findBook', '質問', '{"deferred":true}')`);
  assert.ok(!findUnansweredItems(d3).some((x) => x.key.endsWith('::findBook') && x.down === 'コード'), '今は決めないの答えがある記載は、数えない');
  d3.close();
  console.log('unlinked-downstream-rows.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
