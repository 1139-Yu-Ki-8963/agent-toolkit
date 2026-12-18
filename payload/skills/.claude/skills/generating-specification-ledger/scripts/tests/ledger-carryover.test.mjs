#!/usr/bin/env node
// 目的: 番号でつないだつながりが承認した時点の指紋を持ち続け、人が承認し直すまで前の指紋のままになること、仕様でない章の記載が案の対象と上流に無いの候補と番号のつなぎから外れること、上流に無いの承認が指紋の同じときだけ引き継がれること、変わったかもしれない組が 1 件ずつのときだけ組になることを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/、tests/make-sample-input/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { INPUT, build, firstHalf, mkWork, must, plan, readJson, secondHalf, sh } from './test-helper.mjs';

const edit = (w, rel, from, to) => { const p = path.join(w.base, rel); const s = fs.readFileSync(p, 'utf8'); assert.ok(s.includes(from), `${rel} に ${from} がない`); fs.writeFileSync(p, s.replace(from, to)); };
const lineOf = (file, text) => fs.readFileSync(file, 'utf8').split('\n').indexOf(text) + 1;
const linkOf = (dir, up, down) => readJson(path.join(dir, 'つながり.json')).つながり.find((l) => l.上流のキー === up && l.下流のキー === down);
const entryOf = (dir, key) => readJson(path.join(dir, '記載の一覧.json')).記載.find((e) => e.キー === key);

test('番号でつないだつながりは、人が承認し直すまで前の指紋のまま残り、承認すると今の指紋と承認の行になる', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    const before = linkOf(d1, 'R-02', 'B-02');
    assert.equal(before.出どころ, '番号');
    edit(w, '要件/貸出業務.md', '14 日とする', '21 日とする');
    const r = firstHalf(w, d1);
    assert.equal(r.使えなくなった承認の件数, 1);
    const stale = readJson(path.join(w.tmp, '使えなくなった承認の一覧.json')).使えなくなった;
    assert.deepEqual(stale.map((s) => [s.種類, s.上流のキー, s.下流のキー, s.理由, s.出どころ]), [['つながり', 'R-02', 'B-02', '上流の指紋が変わった', '番号']]);
    // 下書きのつながりは、承認した時点の指紋を持ち続ける
    const held = readJson(path.join(w.tmp, 'つながりの下書き.json')).つながり.find((l) => l.上流のキー === 'R-02' && l.下流のキー === 'B-02');
    assert.equal(held.上流の指紋, before.上流の指紋);
    plan(w);
    must(sh('collect-proposals.mjs', [w.tmp]));
    const cand = readJson(path.join(w.tmp, '承認の候補.json')).候補;
    assert.deepEqual(cand.map((c) => [c.種類, c.上流のキー, c.下流のキー]), [['中身が変わった', 'R-02', 'B-02']], '中身が変わったつながりだけを、ほかの候補と同じ聞き方で聞く');
    assert.notEqual(cand[0].上流の指紋, before.上流の指紋, '候補は今の指紋を持つ');

    // 承認しないと、前の指紋のまま残り、承認の記録は増えない
    const d2 = secondHalf(w, d1, '2026-12-18-110000', 'すべて今は決めない');
    const l2 = linkOf(d2, 'R-02', 'B-02');
    assert.equal(l2.上流の指紋, before.上流の指紋, '前の指紋のまま');
    assert.notEqual(entryOf(d2, 'R-02').中身の指紋, l2.上流の指紋, '仕様のトレーサビリティの記載は今の指紋');
    assert.equal(readJson(path.join(d2, '承認の記録.json')).承認.length, readJson(path.join(d1, '承認の記録.json')).承認.length);
    must(sh('check-written.mjs', [w.tmp, d2, d1]), 'check-written');

    // 次の回も同じ候補が出て、承認すると、今の指紋になり、承認の行が 1 件増える
    firstHalf(w, d2);
    plan(w);
    const d3 = secondHalf(w, d2, '2026-12-18-120000', 'すべて承認');
    const l3 = linkOf(d3, 'R-02', 'B-02');
    assert.equal(l3.上流の指紋, entryOf(d3, 'R-02').中身の指紋);
    const ap2 = readJson(path.join(d2, '承認の記録.json')).承認;
    const ap3 = readJson(path.join(d3, '承認の記録.json')).承認;
    assert.equal(ap3.length, ap2.length + 1);
    assert.deepEqual(ap3.slice(0, ap2.length), ap2, '承認の記録は追記だけ');
    const row = ap3[ap3.length - 1];
    assert.deepEqual([row.種類, row.出どころ, row.上流のキー, row.下流のキー, row.上流の指紋, row.決めた人], ['つながり', '番号', 'R-02', 'B-02', l3.上流の指紋, '鈴木']);
    must(sh('check-written.mjs', [w.tmp, d3, d2]), 'check-written');
    assert.equal(firstHalf(w, d3).使えなくなった承認の件数, 0, '承認し直したあとは、聞き直さない');
  } finally { w.cleanup(); }
});

test('仕様でない章の記載は、案の対象、下流の候補、上流に無いの候補、番号のつなぎから外れる', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const req = path.join(w.base, '要件/貸出業務.md');
    const bas = path.join(w.base, '基本設計/貸出.md');
    fs.appendFileSync(req, '\n\n## 改訂履歴\n\n- 2026-12-01 初版を作った\n');
    fs.appendFileSync(bas, '\n\n## 改訂履歴\n\n- 2026-12-02 画面を直した 根拠: R-01\n');
    const cfg = JSON.parse(fs.readFileSync(path.join(INPUT, '文書の読み方の設定.json'), 'utf8').replace('<基準のフォルダ>', w.base));
    for (const [i, file] of [[0, req], [1, bas]]) {
      cfg.工程[i].仕様でない章の見出し = ['改訂履歴'];
      cfg.工程[i].根拠.push({ 対象: '仕様でない章の見出し', ファイル: path.relative(w.base, file), 行: lineOf(file, '## 改訂履歴'), 引用: '## 改訂履歴' });
    }
    w.tmp = path.join(w.root, 't-設定');
    fs.mkdirSync(w.tmp);
    fs.writeFileSync(path.join(w.tmp, '文書の読み方の設定.json'), JSON.stringify(cfg));
    must(sh('check-reading-config.mjs', [path.join(w.tmp, '文書の読み方の設定.json')]), 'check-reading-config');
    must(sh('build-entries.mjs', [w.tmp, 'なし']), 'build-entries');
    const marked = readJson(path.join(w.tmp, '記載の一覧の下書き.json')).記載.filter((e) => e.仕様でない);
    assert.deepEqual(marked.map((e) => e.工程).sort(), ['基本設計', '要件'],'印は 2 件(要件と基本設計の改訂履歴の記載)');
    assert.ok(readJson(path.join(w.tmp, '記載の一覧の下書き.json')).記載.length === 21, '仕様でない記載も仕様のトレーサビリティに入る');
    const n = JSON.parse(must(sh('link-by-number.mjs', [w.tmp])).stdout);
    assert.equal(n.番号のつながりの件数, 8, '仕様でない記載が書いた上流の番号は、つながりにしない');
    const t = JSON.parse(must(sh('find-targets.mjs', [w.tmp, 'なし'])).stdout);
    assert.equal(t.対象の件数, 6, '仕様でない記載は案の対象にならない');
    const mat = readJson(path.join(w.tmp, '案の材料-1.json'));
    assert.ok(mat.下流の候補.every((c) => !marked.some((m) => m.キー === c.キー)), '下流の候補にならない');
    plan(w, false);
    must(sh('collect-proposals.mjs', [w.tmp]));
    const cand = readJson(path.join(w.tmp, '承認の候補.json')).候補;
    assert.equal(cand.length, 10);
    assert.ok(cand.every((c) => !marked.some((m) => m.キー === c.上流のキー || m.キー === c.下流のキー)), '上流に無いの候補にならない');
  } finally { w.cleanup(); }
});

test('上流に無いの承認は、指紋が同じときだけ引き継ぎ、違うときは聞き直す', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    edit(w, '詳細設計/貸出/貸出処理.md', '根拠: B-02', '根拠: なし');
    const d1 = build(w, 'なし', '2026-12-18-100000', 'すべて承認', false);
    const noUp1 = readJson(path.join(d1, 'つながり.json')).上流に無いと承認したもの;
    assert.ok(noUp1.some((n) => n.下流のキー === 'P-02'), '番号でつながらなかった P-02 を、上流に無いと承認する');
    assert.equal(noUp1.length, 5);
    // 同じ文書: 引き継がれ、聞く候補がない
    firstHalf(w, d1);
    assert.equal(readJson(path.join(w.tmp, '使えなくなった承認の一覧.json')).使えなくなった.length, 0);
    const d2 = secondHalf(w, d1, '2026-12-18-110000', 'すべて承認');
    assert.equal(readJson(path.join(d2, 'つながり.json')).上流に無いと承認したもの.length, 5);
    assert.equal(readJson(path.join(d2, '承認の記録.json')).承認.length, readJson(path.join(d1, '承認の記録.json')).承認.length, '新しい承認の行は増えない');
    must(sh('check-written.mjs', [w.tmp, d2, d1]), 'check-written');
    // P-02 の中身を変える: 指紋が違うので、引き継がず、聞き直す
    edit(w, '詳細設計/貸出/貸出処理.md', '14 日を足した', '14 日を加えた');
    firstHalf(w, d2);
    const stale = readJson(path.join(w.tmp, '使えなくなった承認の一覧.json')).使えなくなった;
    assert.deepEqual(stale.map((s) => [s.種類, s.上流のキー, s.下流のキー, s.理由]), [['上流に無い', null, 'P-02', '下流の指紋が変わった']]);
    plan(w, false);
    must(sh('collect-proposals.mjs', [w.tmp]));
    const cand = readJson(path.join(w.tmp, '承認の候補.json')).候補;
    assert.ok(cand.some((c) => c.種類 === '上流に無い' && c.下流のキー === 'P-02'), '聞き直す候補になる');
    const d3 = secondHalf(w, d2, '2026-12-18-120000', 'すべて今は決めない');
    assert.equal(readJson(path.join(d3, 'つながり.json')).上流に無いと承認したもの.some((n) => n.下流のキー === 'P-02'), false, '承認しなければ、承認済みにならない');
    const d4 = secondHalf(w, d3, '2026-12-18-130000', 'すべて承認');
    const n4 = readJson(path.join(d4, 'つながり.json')).上流に無いと承認したもの.find((n) => n.下流のキー === 'P-02');
    assert.equal(n4.下流の指紋, entryOf(d4, 'P-02').中身の指紋, '承認すると、今の指紋で記録する');
    must(sh('check-written.mjs', [w.tmp, d4, d3]), 'check-written');
  } finally { w.cleanup(); }
});

test('変わったかもしれない組は、1 件ずつのときだけ組になり、2 件以上が変わった見出しは組にならない', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    edit(w, '要件/貸出業務.md', '再発行を受け付ける', '再発行を受け付ける。手数料は取らない');
    edit(w, '要件/貸出業務.md', '1 年たったら消す', '2 年たったら消す');
    firstHalf(w, d1);
    const l = readJson(path.join(w.tmp, '記載の一覧の下書き.json'));
    assert.equal(l.なくなった記載.length, 2);
    assert.equal(l.記載.filter((e) => e.前の回と比べた状態 === '新しく出た').length, 2);
    assert.deepEqual(l.変わったかもしれない組, [], '同じ見出しの 2 件と 2 件は組にしない');
  } finally { w.cleanup(); }
});
