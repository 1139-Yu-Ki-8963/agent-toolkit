#!/usr/bin/env node
// 目的: 100 万行規模(要件 2,687 件、コード 1,159,292 行以上)の文書、コード、テストを一時のフォルダへ作り、解析から、番号の振り、番号でのつなぎ、印を決める固定の SQL、spec.db と spec.sql と仕様管理票.html の書き出しまでが、上限の時間(5 分)以内に終わることを実際に流して確かめる。2 回目(前の回の spec.db あり)でも、番号が変わらず、上限の時間以内に終わることを確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、make-large-fixture.mjs が作る見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す。作った文書、コード、テストは、スキルのフォルダに置かない)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { TARGET, makeLargeFixture } from './make-large-fixture.mjs';
import { answerAll, inputArgs, runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import test from 'node:test';
import { tmpDir } from './ledger-fixture.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('large-ledger', { skip: AJV_SKIP }, async () => {
// 解析からクエリと HTML の作成までの上限の時間(要件定義書の章 4 の「かけてよい時間」)
const LIMIT_MS = 5 * 60 * 1000;
const tmp = tmpDir('large-ledger-');
try {
  const root = path.join(tmp, 'project');
  const fx = makeLargeFixture(root);
  assert.equal(fx.要件, TARGET.要件);
  assert.ok(fx.コードの行 >= TARGET.コードの行, `コードの行 ${fx.コードの行}`);
  const flow = (work, prev) => {
    const t0 = Date.now();
    const steps = [
      ['parse-sources.mjs', [work, ...inputArgs(root), ...(prev ? ['--prev', prev] : [])]],
      ['assign-spec-numbers.mjs', [work]],
      ['link-by-number.mjs', [work]],
      ['find-unlinked-groups.mjs', [work]],
      ['answer-all', [work]],
      ['write-ledger.mjs', [work, path.join(tmp, '仕様管理'), '--overwrite']],
    ];
    const outs = {};
    for (const [name, args] of steps) {
      // 上流か下流のつながりがなく答えもない記載の候補は、すべて「却下」と答え、候補が 0 件になるまで、聞いて反映することをくり返す
      if (name === 'answer-all') { outs[name] = answerAll(work); continue; }
      const r = runScript(name, args);
      assert.equal(r.status, 0, `${name}: ${r.stderr}`);
      outs[name] = r.stdout;
    }
    return { ms: Date.now() - t0, outs };
  };
  const first = flow(path.join(tmp, 'w1'), null);
  const parsed = JSON.parse(first.outs['parse-sources.mjs']);
  assert.equal(parsed.要件の記載の件数, TARGET.要件);
  assert.equal(parsed.関数の件数, fx.関数);
  assert.equal(parsed.テストケースの件数, fx.テストケース);
  assert.equal(parsed.読めなかった資料の件数, 0);
  assert.deepEqual(JSON.parse(first.outs['assign-spec-numbers.mjs']), { 振った件数: fx.要件 + fx.基本設計 + fx.詳細設計, 引き継いだ件数: 0, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 0 });
  const links = JSON.parse(first.outs['link-by-number.mjs']);
  assert.equal(links.要件と基本設計, fx.基本設計, '基本設計 1 件が、要件の番号を 1 つ書く');
  assert.equal(links.基本設計と詳細設計, fx.詳細設計);
  assert.ok(links.詳細設計とコード > 17000 && links.詳細設計と単体テスト > 9000 && links.基本設計と結合テスト > 3500 && links.要件と総合テスト > 2400);
  assert.equal(JSON.parse(first.outs['find-unlinked-groups.mjs']).案を出す組 !== undefined, true);
  assert.ok(first.outs['answer-all'] >= 1, 'つながりのない記載の候補を聞いて、全件に答えた');
  assert.ok(first.ms <= LIMIT_MS, `解析から HTML の作成まで ${first.ms} ms が、上限 ${LIMIT_MS} ms を超えた`);
  const check = runScript('write-ledger.mjs', ['--verify', path.join(tmp, '仕様管理')]);
  assert.equal(check.status, 0, check.stderr);
  const res = JSON.parse(check.stdout);
  assert.equal(res.仕様の件数, TARGET.要件);
  assert.ok(res.要確認の件数 > 0 && res.要確認の件数 < res.仕様の件数);
  const db = openLedger(path.join(tmp, '仕様管理', 'spec.db'));
  const lines = db.prepare("SELECT SUM(lines) AS n FROM source_file WHERE layer = 'コード'").get().n;
  assert.ok(lines >= TARGET.コードの行, `解析したコードの行 ${lines}`);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM requirement').get().n, TARGET.要件);
  // 1 回目と 2 回目の番号を比べるため、番号の順に並べる
  const specNos = db.prepare('SELECT spec_no FROM requirement ORDER BY spec_no').all().map((x) => x.spec_no);
  db.close();
  const htmlBytes = fs.statSync(path.join(tmp, '仕様管理', '仕様管理票.html')).size;
  assert.ok(htmlBytes > 1_000_000, `HTML ${htmlBytes} バイト`);
  // 2 回目: 前の回の spec.db から。同じ入力なら、番号は同じで、全件を引き継ぐ
  const prevSql = fs.readFileSync(path.join(tmp, '仕様管理', 'spec.sql'), 'utf8');
  const second = flow(path.join(tmp, 'w2'), path.join(tmp, '仕様管理', 'spec.db'));
  assert.deepEqual(JSON.parse(second.outs['assign-spec-numbers.mjs']), { 振った件数: 0, 引き継いだ件数: fx.要件 + fx.基本設計 + fx.詳細設計, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 0 });
  assert.ok(second.ms <= LIMIT_MS, `2 回目 ${second.ms} ms が、上限を超えた`);
  const db2 = openLedger(path.join(tmp, '仕様管理', 'spec.db'));
  // 1 回目と 2 回目の番号を比べるため、番号の順に並べる
  assert.deepEqual(db2.prepare('SELECT spec_no FROM requirement ORDER BY spec_no').all().map((x) => x.spec_no), specNos);
  assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM run').get().n, 2);
  db2.close();
  assert.notEqual(fs.readFileSync(path.join(tmp, '仕様管理', 'spec.sql'), 'utf8'), prevSql, '回を追加したので spec.sql は変わる');
  console.log(`large-ledger.test.mjs: すべて合格(要件 ${fx.要件} 件、基本設計 ${fx.基本設計} 件、詳細設計 ${fx.詳細設計} 件、コード ${lines} 行、関数 ${fx.関数} 件、テストケース ${fx.テストケース} 件、HTML ${htmlBytes} バイト、1 回目 ${(first.ms / 1000).toFixed(1)} 秒、2 回目 ${(second.ms / 1000).toFixed(1)} 秒、上限 ${LIMIT_MS / 1000} 秒)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
