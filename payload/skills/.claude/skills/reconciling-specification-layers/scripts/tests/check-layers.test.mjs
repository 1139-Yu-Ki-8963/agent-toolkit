#!/usr/bin/env node
// 目的: check-layers.mjs が、番号でつながる台帳で指摘を 0 件にし、孤立、下流に無い、上流に無い、ずれ、影響の範囲、台帳との違いを SQL で出し、指紋が今と違う承認と承認の記録にない承認を使わず、DB のファイルを残さず、台帳と設計の文書を書き換えないかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書、tests/ledger-fixture.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { inspect, mkTmp, rewrite, runNode } from './ledger-fixture.mjs';

const kinds = (raw, k) => raw.指摘.filter((f) => f.種類 === k);
const withTmp = (fn) => () => { const tmp = mkTmp('check-layers'); try { return fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); } };

test('文書が台帳のとおりのとき、4 つの指摘が 0 件で、承認済みの下流なしと要件の到達が出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp);
  assert.deepEqual(raw.件数, { 孤立: 0, 下流に無い: 0, 上流に無い: 0, ずれ: 0 });
  assert.equal(raw.承認済みの下流なし.length, 2, '承認済みの下流なしは、番号の無い要件 1 件と B-03');
  assert.ok(raw.承認済みの下流なし.includes('B-03'));
  const r1 = raw.工程の間のつながりの表.find((r) => r.要件のキー === 'R-01');
  assert.deepEqual(r1.基本設計のキー, ['B-01']);
  assert.deepEqual(r1.詳細設計のキー, ['P-01', 'P-03']);
  assert.equal(r1.届いた先, '詳細設計まで');
  assert.equal(raw.工程の間のつながりの表.find((r) => r.要件のキー === 'R-04').届いた先, '基本設計まで');
  assert.deepEqual(raw.台帳との違い, { 新しく出た: [], なくなった: [], 変わった: [] });
}));

test('指摘は、識別(16 桁)と通し番号(F001 から)を持ち、記載の文を持たず、台帳との違いもキーだけで指す', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後の日付', '21 日後の日付')) });
  assert.equal(raw.指摘.length, 2);
  assert.deepEqual(raw.指摘.map((f) => f.番号), ['F001', 'F002']);
  assert.ok(raw.指摘.every((f) => /^[0-9a-f]{16}$/.test(f.識別) && !('引用' in f)));
  assert.equal(new Set(raw.指摘.map((f) => f.識別)).size, 2, '同じ記載の 2 つの指摘も識別が違う');
  assert.deepEqual(Object.keys(raw.台帳との違い.変わった[0]).sort(), ['キー', '工程', '文書', '行']);
  assert.ok(raw.工程の間のつながりの表.every((r, i) => /^[0-9a-f]{16}$/.test(r.識別) && r.番号 === `T${String(i + 1).padStart(3, '0')}`));
  assert.deepEqual(raw.影響の範囲.map((r) => r.番号), ['I001']);
}));

test('要件の記載が消えると、孤立(つながりの片端がない)と、下流の上流に無いが出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.split('\n').filter((l) => !l.startsWith('| R-04')).join('\n')) });
  const orphan = kinds(raw, '孤立');
  assert.equal(orphan.length, 1);
  assert.equal(orphan[0].キー, 'R-04');
  assert.equal(orphan[0].相手のキー, 'B-03', '消えた記載は、台帳の行と中身で出る');
  assert.deepEqual(kinds(raw, '上流に無い').map((f) => f.キー), ['B-03']);
  assert.equal(raw.工程の間のつながりの表.some((r) => r.要件のキー === 'R-04'), false);
  assert.deepEqual(raw.台帳との違い.なくなった.map((r) => r.キー), ['R-04']);
}));

test('詳細設計の記載が消えると下流に無いが、基本設計に番号の無い記載が増えると上流に無いが出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, {
    mutateDocs: (d) => {
      rewrite(path.join(d, '詳細設計/貸出/返却処理.md'), (t) => t.split('\n').filter((l) => !l.startsWith('| P-04')).join('\n'));
      rewrite(path.join(d, '基本設計/返却.md'), (t) => `${t}\n- 返却の期限は、貸出期限と同じ日とする\n`);
    },
  });
  assert.equal(kinds(raw, '下流に無い').length, 2, 'P-04 を失った B-04 と、新しい記載');
  assert.ok(kinds(raw, '下流に無い').some((f) => f.キー === 'B-04'));
  assert.equal(kinds(raw, '孤立').length, 1, 'P-04 を指していたつながりは孤立');
  assert.equal(kinds(raw, '上流に無い').length, 1);
  assert.equal(raw.台帳との違い.新しく出た.length, 1);
  assert.equal(raw.件数.孤立 + raw.件数.下流に無い + raw.件数.上流に無い + raw.件数.ずれ, raw.指摘.length);
}));

test('基本設計の記載を直すと、ずれが 2 件(上流のつながりと下流のつながり)と、下流へたどれる影響の範囲が出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後の日付', '21 日後の日付')) });
  assert.equal(raw.件数.ずれ, 2);
  assert.deepEqual(kinds(raw, 'ずれ').map((f) => f.キー).sort(), ['B-02', 'B-02']);
  assert.deepEqual(raw.影響の範囲.map(({ もとのキー, 工程, 下流のキー }) => ({ もとのキー, 工程, 下流のキー })), [{ もとのキー: 'B-02', 工程: '基本設計', 下流のキー: ['P-02'] }]);
  assert.deepEqual(raw.台帳との違い.変わった.map((r) => r.キー), ['B-02']);
}));

test('番号の無い記載の中身を直すと、キーが変わり、なくなった記載と新しく出た記載の組になる', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.replace('会員証をなくしたときは', '会員証を紛失したときは')) });
  assert.equal(raw.台帳との違い.なくなった.length, 1);
  assert.equal(raw.台帳との違い.新しく出た.length, 1);
  assert.match(raw.台帳との違い.新しく出た[0].キー, /^K-/);
  assert.equal(raw.件数.孤立, 1);
  assert.equal(kinds(raw, '下流に無い').length, 1, '新しい記載は下流に無い');
}));

test('承認した下流なしは、上流の指紋が今と違うと使わず、下流に無いに戻る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('会員の画面に一覧で出す', '会員の画面に新しい順で出す')) });
  assert.ok(kinds(raw, '下流に無い').some((f) => f.キー === 'B-03'), 'B-03 の承認は使わない');
  assert.equal(raw.承認済みの下流なし.includes('B-03'), false);
}));

test('承認の記録に同じ指紋の行がない人が承認した案のつながりは、ずれになる', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, {
    mutateLedger: (l) => rewrite(path.join(l, '承認の記録.json'), (t) => {
      const j = JSON.parse(t);
      j.承認 = j.承認.filter((a, i) => !(a.種類 === 'つながり' && i === 0));
      return JSON.stringify(j, null, 2);
    }),
  });
  assert.equal(raw.件数.ずれ, 1);
  assert.equal(kinds(raw, 'ずれ')[0].工程, '基本設計', '承認の記録にない場合は、下流の記載に出す');
}));

test('台帳と設計の文書を書き換えず、DB のファイルを残さない', { skip: AJV_SKIP }, withTmp((tmp) => {
  const snapshot = (dir) => fs.readdirSync(dir, { recursive: true }).filter((n) => fs.statSync(path.join(dir, n)).isFile()).sort().map((n) => `${n}:${fs.readFileSync(path.join(dir, n), 'utf8').length}`);
  const { docs, ledger, q } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後', '30 日後')) });
  const checkInputs = runNode('check-inputs-unchanged.mjs', [q]);
  assert.equal(checkInputs.status, 0, checkInputs.stderr);
  const before = [snapshot(docs), snapshot(ledger)];
  const r = runNode('check-layers.mjs', [ledger, q], { cwd: tmp });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([snapshot(docs), snapshot(ledger)], before);
  const all = fs.readdirSync(tmp, { recursive: true });
  assert.equal(all.some((n) => /\.(db|sqlite|sqlite3|db-journal|db-wal)$/.test(n)), false, 'DB のファイルを残さない');
  assert.equal(runNode('check-layers.mjs', []).status, 2, '引数の誤りは 2');
}));
