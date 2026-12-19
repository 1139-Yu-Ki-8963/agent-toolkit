#!/usr/bin/env node
// 目的: write-results.mjs が、指摘に指紋と前の回と比べた状態を付けて 3 つのファイルを新しい日時のフォルダに書き(変わったかもしれない見出しの指摘も含む)、同じ中身なら書き直さず、中身が違うファイルがあるときに終了コード 3 と上書きするパスを出し、前の回の指摘を新しく出た、変わらない、なくなったで比べるかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { fileQuote } from '../fingerprint.mjs';
import { inspect, mkTmp, rewrite, runNode } from './ledger-fixture.mjs';

const cut = (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.split('\n').filter((l) => !l.startsWith('| R-04')).join('\n'));
test('write-results.mjs は、3 つのファイルを書き、合否、件数、指紋、前の回との違いを持たせる', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('write-results');
  try {
    const { q } = inspect(tmp, { mutateDocs: cut });
    const out = path.join(tmp, '検査');
    const r1 = runNode('write-results.mjs', [q, out, '2026-12-18-110000']);
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(path.join(out, '2026-12-18-110000')).sort(), ['検査の報告.html', '検査の指摘.sarif.json', '検査の結果.json']);
    const report = fs.readFileSync(path.join(out, '2026-12-18-110000', '検査の報告.html'), 'utf8');
    assert.ok(report.slice(0, report.indexOf('</head>')).includes("localStorage.getItem('so-theme')"), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
    const j1 = JSON.parse(fs.readFileSync(path.join(out, '2026-12-18-110000', '検査の結果.json'), 'utf8'));
    assert.equal(j1.合否, '不合格');
    assert.equal(j1.前の回との違い.前の回の検査, null);
    assert.ok(j1.指摘.every((f) => f.前の回と比べた状態 === '新しく出た' && /^fileQuote\/v1:[0-9a-f]{32}$/.test(f.指紋)));
    // 識別は 16 桁で重ならず、番号は F001 からの通し番号。指紋は、文書と引用だけから作る
    assert.equal(new Set(j1.指摘.map((f) => f.識別)).size, j1.指摘.length);
    assert.ok(j1.指摘.every((f, i) => /^[0-9a-f]{16}$/.test(f.識別) && f.番号 === `F${String(i + 1).padStart(3, '0')}`));
    assert.ok(j1.指摘.every((f) => f.指紋 === fileQuote(f.文書, f.引用)));
    // つながりの表と影響の範囲の 1 行ごとに、識別(16 桁)と通し番号(T001、I001 から)がある
    assert.ok(j1.工程の間のつながりの表.every((r, i) => /^[0-9a-f]{16}$/.test(r.識別) && r.番号 === `T${String(i + 1).padStart(3, '0')}`));
    assert.ok(j1.影響の範囲.every((r, i) => /^[0-9a-f]{16}$/.test(r.識別) && r.番号 === `I${String(i + 1).padStart(3, '0')}`));
    // 今の文書にある記載の引用は、文書のその行の文字で、消えた記載(R-04)の引用は、仕様のトレーサビリティの中身
    const live = j1.指摘.find((f) => f.今の文書にある);
    assert.equal(live.引用, fs.readFileSync(path.join(tmp, '設計の文書', live.文書), 'utf8').split('\n')[live.行 - 1].trim());
    assert.ok(j1.指摘.some((f) => !f.今の文書にある && f.キー === 'R-04'));
    // SARIF の文は、種類とキーだけで、記載の文を持たない
    const sarif = JSON.parse(fs.readFileSync(path.join(out, '2026-12-18-110000', '検査の指摘.sarif.json'), 'utf8'));
    assert.ok(sarif.runs[0].results.every((x, i) => x.message.text.startsWith(`${j1.指摘[i].種類}: `) && !x.message.text.includes(j1.指摘[i].引用)));
    // 同じ日時で同じ中身なら、書き直さない
    const again = runNode('write-results.mjs', [q, out, '2026-12-18-110000']);
    assert.equal(again.status, 0);
    assert.equal(JSON.parse(again.stdout).変更なし, true);
    // 中身の違うファイルがあるときは、書かずに終了コード 3
    fs.appendFileSync(path.join(out, '2026-12-18-110000', '検査の報告.html'), '<!-- 手で直した -->');
    const r3 = runNode('write-results.mjs', [q, out, '2026-12-18-110000']);
    assert.equal(r3.status, 3);
    assert.equal(JSON.parse(r3.stdout).上書きするパスの一覧.length, 1);
    assert.equal(runNode('write-results.mjs', [q, out, '2026-12-18-110000', '--上書き']).status, 0);
    // 次の回: 同じ指摘は変わらない。文書を直したあとの回は、なくなった指摘を出す
    assert.equal(runNode('write-results.mjs', [q, out, '2026-12-18-120000']).status, 0);
    const j2 = JSON.parse(fs.readFileSync(path.join(out, '2026-12-18-120000', '検査の結果.json'), 'utf8'));
    assert.equal(j2.前の回との違い.前の回の検査, '2026-12-18-110000');
    assert.ok(j2.指摘.every((f) => f.前の回と比べた状態 === '変わらない'));
    // 前の回の SARIF が形のファイルに外れるときは、比べずに止まる
    const prevSarif = path.join(out, '2026-12-18-120000', '検査の指摘.sarif.json');
    const savedSarif = fs.readFileSync(prevSarif, 'utf8');
    fs.writeFileSync(prevSarif, JSON.stringify({ version: '2.1.0' }));
    const bad = runNode('write-results.mjs', [q, out, '2026-12-18-125000']);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /検査の指摘.sarif.schema.json/);
    fs.writeFileSync(prevSarif, savedSarif);
    const tmp2 = mkTmp('write-results-ok');
    try {
      const clean = inspect(tmp2);
      assert.equal(runNode('write-results.mjs', [clean.q, out, '2026-12-18-130000']).status, 0);
      const j3 = JSON.parse(fs.readFileSync(path.join(out, '2026-12-18-130000', '検査の結果.json'), 'utf8'));
      assert.equal(j3.合否, '合格');
      assert.equal(j3.前の回との違い.なくなった指紋.length, j2.指摘.length);
      // 前の回のフォルダは書き換えない
      assert.equal(JSON.parse(fs.readFileSync(path.join(out, '2026-12-18-120000', '検査の結果.json'), 'utf8')).合否, '不合格');
    } finally { fs.rmSync(tmp2, { recursive: true, force: true }); }
    assert.equal(runNode('write-results.mjs', [q]).status, 2);
    assert.equal(runNode('write-results.mjs', [q, out, 'あした']).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('write-results.mjs と check-outputs.mjs は、変わったかもしれない見出しを指摘 1 件として、件数、合否、SARIF、HTML に出し、欄がない見出しの指摘は外れにする', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('write-results-head');
  try {
    const { q } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.replace('会員証をなくしたときは', '会員証を紛失したときは').replace('退会した会員の', '退会済みの会員の')) });
    const out = path.join(tmp, '検査');
    assert.equal(runNode('write-results.mjs', [q, out, '2026-12-18-110000']).status, 0);
    const dir = path.join(out, '2026-12-18-110000');
    const j = JSON.parse(fs.readFileSync(path.join(dir, '検査の結果.json'), 'utf8'));
    assert.equal(j.件数.変わったかもしれない見出し, 1);
    assert.equal(j.合否, '不合格', '見出しだけの指摘でも不合格');
    const f = j.指摘.find((x) => x.種類 === '変わったかもしれない見出し');
    assert.ok(f.見出しの道筋 && f.古いキー.length === 2 && f.新しいキー.length === 2 && f.つながっていた相手のキー.length === 1);
    assert.equal(f.今の文書にある, true);
    const sarif = JSON.parse(fs.readFileSync(path.join(dir, '検査の指摘.sarif.json'), 'utf8'));
    assert.ok(sarif.runs[0].results.some((x) => x.ruleId === '変わったかもしれない見出し'));
    assert.ok(fs.readFileSync(path.join(dir, '検査の報告.html'), 'utf8').includes('<h2>変わったかもしれない見出し(1 件)</h2>'));
    assert.equal(runNode('check-outputs.mjs', [dir]).status, 0);
    // 見出しの指摘から、古いキーの欄を消すと、check-outputs.mjs が外れにする
    delete f.古いキー;
    fs.writeFileSync(path.join(dir, '検査の結果.json'), JSON.stringify(j, null, 2));
    const bad = runNode('check-outputs.mjs', [dir]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /変わったかもしれない見出しの指摘/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
