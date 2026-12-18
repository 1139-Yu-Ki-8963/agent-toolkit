#!/usr/bin/env node
// 目的: write-ledger.mjs と、それまでの流れ(切り出し、番号でつなぐ、AI の案と人の承認でつなぐ、前の承認の引き継ぎ、指紋が違う承認を使わない、変わったかもしれない組、同じ文書から 2 回作って同じ、設計の文書を書き換えない、DB のファイルが残らない)を確かめる
// 引数: なし
// 読むもの: tests/loan-sample/、tests/make-sample-input/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { build, firstHalf, mkWork, must, plan, readJson, secondHalf, sh } from './test-helper.mjs';

const hashDir = (d) => { const o = {}; const walk = (p) => { for (const n of fs.readdirSync(p).sort()) { const f = path.join(p, n); if (fs.statSync(f).isDirectory()) walk(f); else o[path.relative(d, f)] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } }; walk(d); return o; };
const entryFile = (w, rel, from, to) => fs.writeFileSync(path.join(w.base, rel), fs.readFileSync(path.join(w.base, rel), 'utf8').replace(from, to));
const runKeys = ['記載の一覧.json', 'つながり.json', '承認の記録.json', '文書の読み方の設定.json', '仕様のトレーサビリティの報告.html'];

test('1 回目: 番号でつながり、AI の案と人の承認でつながり、設計の文書を書き換えない', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const before = hashDir(w.base);
    const dest = build(w, 'なし', '2026-12-18-100000');
    assert.deepEqual(fs.readdirSync(dest).sort(), [...runKeys].sort());
    const links = readJson(path.join(dest, 'つながり.json'));
    assert.equal(links.つながり.filter((l) => l.出どころ === '番号').length, 8);
    assert.equal(links.つながり.filter((l) => l.出どころ === '人が承認した案').length, 4);
    assert.equal(links.下流に無いと承認したもの.length, 2);
    assert.deepEqual(links.つながり.map((l) => l.番号), links.つながり.map((_, i) => `L${String(i + 1).padStart(3, '0')}`), 'つながりの番号は L001 からの通し番号');
    assert.deepEqual(links.下流に無いと承認したもの.map((n) => n.番号), ['N001', 'N002']);
    assert.deepEqual(links.上流に無いと承認したもの, [], '案の下流になった記載は、上流に無いかを聞かない');
    const ap = readJson(path.join(dest, '承認の記録.json')).承認;
    assert.equal(ap.length, 14, '人が承認した 6 件と、番号でつないだ 8 件');
    assert.equal(ap.filter((a) => a.出どころ === '番号').length, 8);
    assert.ok(ap.filter((a) => a.出どころ === '番号').every((a) => a.種類 === 'つながり' && a.決めた人 === '番号による自動の承認' && a.決めた日 === '2026-12-18'), '番号のつながりは、人に聞かずに、そのときの両端の指紋と一緒に承認の記録へ追記する');
    assert.ok(links.つながり.filter((l) => l.出どころ === '番号').every((l) => ap.some((a) => a.種類 === 'つながり' && a.上流のキー === l.上流のキー && a.下流のキー === l.下流のキー && a.上流の指紋 === l.上流の指紋 && a.下流の指紋 === l.下流の指紋)));
    assert.deepEqual(hashDir(w.base), before, '設計の文書を書き換えない');
    must(sh('check-written.mjs', [w.tmp, dest, 'なし']), 'check-written');
    assert.ok(!fs.readdirSync(w.root, { recursive: true }).some((f) => /\.(db|sqlite3?)$/.test(f)), 'DB のファイルが残らない');
  } finally { w.cleanup(); }
});

test('同じ文書から 2 回作った仕様のトレーサビリティは、日時のフォルダのほかは同じ。前の承認を引き継ぎ、聞く候補が 0 件になる', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    const h1 = hashDir(d1);
    const r = firstHalf(w, d1);
    assert.equal(r.対象の件数, 0, '前の承認が引き継がれ、案の対象がない');
    plan(w, false);
    const d2 = secondHalf(w, d1, '2026-12-18-110000');
    assert.deepEqual(hashDir(d1), h1, '前の回のフォルダを書き換えない');
    const noState = (d) => { const l = readJson(path.join(d, '記載の一覧.json')); l.記載.forEach((e) => delete e.前の回と比べた状態); return l; };
    assert.deepEqual(noState(d1), noState(d2), '仕様のトレーサビリティは、前の回と比べた状態のほかは同じ');
    for (const f of ['つながり.json', '承認の記録.json', '文書の読み方の設定.json']) assert.equal(fs.readFileSync(path.join(d1, f), 'utf8'), fs.readFileSync(path.join(d2, f), 'utf8'), f);
    assert.ok(readJson(path.join(d2, '記載の一覧.json')).記載.every((e) => e.前の回と比べた状態 === '変わらない'));
    must(sh('check-written.mjs', [w.tmp, d2, d1]), 'check-written');
  } finally { w.cleanup(); }
});

test('指紋が今と違う承認は使わず、その分だけ聞き直す', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    plan(w);
    const p = readJson(path.join(w.tmp, '案-1.json'));
    p.下流に無い = p.下流に無い.filter((x) => x.上流のキー !== 'K-d4428b71dcc0');
    p.つながりの案.push({ 上流のキー: 'K-d4428b71dcc0', 下流のキー: 'B-03', ファイル: '基本設計/貸出.md', 行: 9, 引用: '貸出の履歴を、会員の画面に一覧で出す' });
    fs.writeFileSync(path.join(w.tmp, '案-1.json'), JSON.stringify(p));
    const d1 = secondHalf(w, 'なし', '2026-12-18-100000');
    entryFile(w, '基本設計/貸出.md', '貸出の履歴を、会員の画面に一覧で出す', '貸出の履歴を、会員の画面に新しい順で出す');
    const r = firstHalf(w, d1);
    const stale = readJson(path.join(w.tmp, '使えなくなった承認の一覧.json')).使えなくなった;
    assert.ok(stale.some((s) => s.種類 === 'つながり' && s.理由 === '下流の指紋が変わった'), '使えなくなったつながりに出る');
    assert.ok(stale.some((s) => s.種類 === '下流に無い' && s.理由 === '上流の指紋が変わった'), '使えなくなった「下流に無い」に出る');
    const kept = readJson(path.join(w.tmp, 'つながりの下書き.json')).つながり.filter((l) => l.出どころ === '人が承認した案').length;
    assert.equal(kept, 4, '指紋が同じ承認のつながりは引き継ぐ');
    assert.equal(r.対象の件数, 1, 'B-03 は案を決め直す対象に戻る');
    plan(w, false);
    must(sh('collect-proposals.mjs', [w.tmp]));
    const cand = readJson(path.join(w.tmp, '承認の候補.json')).候補;
    assert.ok(cand.some((c) => c.種類 === '使えなくなった'), '聞き直す候補になる');
  } finally { w.cleanup(); }
});

test('番号の無い記載の変更は、変わったかもしれない組として出て、同じ仕様と承認するとつながりが付け替わる', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    entryFile(w, '基本設計/貸出.md', '窓口で本人確認をしてから', '窓口で本人確認を済ませてから');
    firstHalf(w, d1);
    const ledger = readJson(path.join(w.tmp, '記載の一覧の下書き.json'));
    assert.equal(ledger.変わったかもしれない組.length, 1);
    assert.equal(ledger.なくなった記載.length, 1);
    assert.equal(ledger.記載.filter((e) => e.前の回と比べた状態 === '新しく出た').length, 1);
    plan(w, false);
    const d2 = secondHalf(w, d1, '2026-12-18-110000');
    const l2 = readJson(path.join(d2, 'つながり.json')).つながり;
    const nw = ledger.変わったかもしれない組[0].新キー;
    assert.ok(l2.some((l) => l.下流のキー === nw) && l2.some((l) => l.上流のキー === nw), '新しい記載に両側のつながりが付け替わる');
    const ap = readJson(path.join(d2, '承認の記録.json')).承認;
    assert.ok(ap.some((a) => a.種類 === '引き継ぎ'));
    const before = readJson(path.join(d1, '承認の記録.json')).承認;
    assert.deepEqual(ap.slice(0, before.length), before, '承認の記録は追記だけ');
    must(sh('check-written.mjs', [w.tmp, d2, d1]), 'check-written');
  } finally { w.cleanup(); }
});

test('書く先の日時のフォルダが既にあるときは、終了コード 3', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    build(w, 'なし', '2026-12-18-100000');
    assert.equal(sh('write-ledger.mjs', [w.tmp, w.out, 'なし', '--日時', '2026-12-18-100000']).status, 3);
    assert.equal(sh('write-ledger.mjs', [w.tmp]).status, 2);
  } finally { w.cleanup(); }
});

test('案が「人が決める」の記載は、人が承認すると「下流に無い」として記録され、承認しないと承認を待つ', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    plan(w, false);
    const dest = secondHalf(w, 'なし', '2026-12-18-100000', 'すべて承認');
    const links = readJson(path.join(dest, 'つながり.json'));
    assert.equal(links.つながり.length, 8, '番号のつながりだけ');
    assert.equal(links.下流に無いと承認したもの.length, 6);
    assert.equal(links.上流に無いと承認したもの.length, 4, '上流に無いかを聞いた 4 件も承認される');
    assert.deepEqual(links.上流に無いと承認したもの.map((n) => n.番号), ['U001', 'U002', 'U003', 'U004']);
    const kinds = readJson(path.join(dest, '承認の記録.json')).承認.map((a) => a.種類);
    assert.deepEqual([kinds.filter((k) => k === '下流に無い').length, kinds.filter((k) => k === '上流に無い').length, kinds.filter((k) => k === 'つながり').length], [6, 4, 8]);
    const up = readJson(path.join(dest, '承認の記録.json')).承認.find((a) => a.種類 === '上流に無い');
    assert.ok(up.上流のキー === null && up.上流の指紋 === null && up.下流のキー && up.下流の指紋, '上流に無いの承認の行は、上流を null にし、下流に記載を置く');
    must(sh('check-written.mjs', [w.tmp, dest, 'なし']), 'check-written');
  } finally { w.cleanup(); }
  const w2 = mkWork();
  try {
    firstHalf(w2);
    plan(w2, false);
    const dest = secondHalf(w2, 'なし', '2026-12-18-100000', 'すべて今は決めない');
    const ap = readJson(path.join(dest, '承認の記録.json')).承認;
    assert.ok(ap.length === 8 && ap.every((a) => a.出どころ === '番号'), '人が承認しなければ、人の承認は記録せず、番号のつながりの承認だけを記録する');
    assert.equal(readJson(path.join(dest, 'つながり.json')).下流に無いと承認したもの.length, 0);
    assert.equal(readJson(path.join(dest, 'つながり.json')).上流に無いと承認したもの.length, 0);
  } finally { w2.cleanup(); }
});
