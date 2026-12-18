#!/usr/bin/env node
// 目的: check-layers.mjs が、番号でつながる仕様のトレーサビリティで指摘を 0 件にし、孤立、下流に無い、上流に無い、ずれ、変わったかもしれない、変わったかもしれない見出し(組と同じく、古いキーを指すつながりを孤立に出さず、新しいキーを上流に無いと下流に無いから外し、影響の範囲に下流の記載を出す)、影響の範囲、仕様のトレーサビリティとの違いを SQL で出し、指紋が今と違う承認と承認の記録にない承認を使わず、DB のファイルを残さず、仕様のトレーサビリティと設計の文書を書き換えないかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書、tests/ledger-fixture.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { inspect, mkTmp, prepare, recheck, regenerateLedgerEntries, rewrite, runNode } from './ledger-fixture.mjs';

const kinds = (raw, k) => raw.指摘.filter((f) => f.種類 === k);
const withTmp = (fn) => () => { const tmp = mkTmp('check-layers'); try { return fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); } };

test('文書が仕様のトレーサビリティのとおりのとき、4 つの指摘が 0 件で、承認済みの下流なしと要件の到達が出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp);
  assert.deepEqual(raw.件数, { 孤立: 0, 下流に無い: 0, 上流に無い: 0, ずれ: 0, 変わったかもしれない: 0, 変わったかもしれない見出し: 0 });
  assert.deepEqual(raw.承認済みの上流なし, []);
  assert.equal(raw.承認済みの下流なし.length, 2, '承認済みの下流なしは、番号の無い要件 1 件と B-03');
  assert.ok(raw.承認済みの下流なし.includes('B-03'));
  const r1 = raw.工程の間のつながりの表.find((r) => r.要件のキー === 'R-01');
  assert.deepEqual(r1.基本設計のキー, ['B-01']);
  assert.deepEqual(r1.詳細設計のキー, ['P-01', 'P-03']);
  assert.equal(r1.届いた先, '詳細設計まで');
  assert.equal(raw.工程の間のつながりの表.find((r) => r.要件のキー === 'R-04').届いた先, '基本設計まで');
  assert.deepEqual(raw.仕様のトレーサビリティとの違い, { 新しく出た: [], なくなった: [], 変わった: [] });
}));

test('指摘は、識別(16 桁)と通し番号(F001 から)を持ち、記載の文を持たず、仕様のトレーサビリティとの違いもキーだけで指す', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後の日付', '21 日後の日付')) });
  assert.equal(raw.指摘.length, 2);
  assert.deepEqual(raw.指摘.map((f) => f.番号), ['F001', 'F002']);
  assert.ok(raw.指摘.every((f) => /^[0-9a-f]{16}$/.test(f.識別) && !('引用' in f)));
  assert.equal(new Set(raw.指摘.map((f) => f.識別)).size, 2, '同じ記載の 2 つの指摘も識別が違う');
  assert.deepEqual(Object.keys(raw.仕様のトレーサビリティとの違い.変わった[0]).sort(), ['キー', '工程', '文書', '行']);
  assert.ok(raw.工程の間のつながりの表.every((r, i) => /^[0-9a-f]{16}$/.test(r.識別) && r.番号 === `T${String(i + 1).padStart(3, '0')}`));
  assert.deepEqual(raw.影響の範囲.map((r) => r.番号), ['I001']);
}));

test('要件の記載が消えると、孤立(つながりの片端がない)と、下流の上流に無いが出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.split('\n').filter((l) => !l.startsWith('| R-04')).join('\n')) });
  const orphan = kinds(raw, '孤立');
  assert.equal(orphan.length, 1);
  assert.equal(orphan[0].キー, 'R-04');
  assert.equal(orphan[0].相手のキー, 'B-03', '消えた記載は、仕様のトレーサビリティの行と中身で出る');
  assert.deepEqual(kinds(raw, '上流に無い').map((f) => f.キー), ['B-03']);
  assert.equal(raw.工程の間のつながりの表.some((r) => r.要件のキー === 'R-04'), false);
  assert.deepEqual(raw.仕様のトレーサビリティとの違い.なくなった.map((r) => r.キー), ['R-04']);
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
  assert.equal(raw.仕様のトレーサビリティとの違い.新しく出た.length, 1);
  assert.equal(Object.values(raw.件数).reduce((a, b) => a + b, 0), raw.指摘.length);
}));

test('基本設計の記載を直すと、ずれが 2 件(上流のつながりと下流のつながり)と、下流へたどれる影響の範囲が出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後の日付', '21 日後の日付')) });
  assert.equal(raw.件数.ずれ, 2);
  assert.deepEqual(kinds(raw, 'ずれ').map((f) => f.キー).sort(), ['B-02', 'B-02']);
  assert.deepEqual(raw.影響の範囲.map(({ もとのキー, 工程, 下流のキー }) => ({ もとのキー, 工程, 下流のキー })), [{ もとのキー: 'B-02', 工程: '基本設計', 下流のキー: ['P-02'] }]);
  assert.deepEqual(raw.仕様のトレーサビリティとの違い.変わった.map((r) => r.キー), ['B-02']);
}));

test('番号の無い記載の中身を直すと、変わったかもしれないとして出て、影響の範囲に下流の記載が出て、孤立にも下流に無いにも出ない', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.replace('会員証をなくしたときは', '会員証を紛失したときは')) });
  assert.equal(raw.仕様のトレーサビリティとの違い.なくなった.length, 1);
  assert.equal(raw.仕様のトレーサビリティとの違い.新しく出た.length, 1);
  const fresh = raw.仕様のトレーサビリティとの違い.新しく出た[0].キー;
  const gone = raw.仕様のトレーサビリティとの違い.なくなった[0].キー;
  assert.match(fresh, /^K-/);
  assert.equal(raw.件数.変わったかもしれない, 1);
  const f = kinds(raw, '変わったかもしれない')[0];
  assert.equal(f.キー, fresh, 'キーは組の新しいキー');
  assert.equal(f.相手のキー, gone, '相手のキーは組の古いキー');
  assert.equal(f.つながっていた相手のキー.length, 1, '古いキーを指していたつながりの、もう片方の端');
  assert.equal(raw.件数.孤立, 0, '組の古いキーを指すつながりは孤立に出さない');
  assert.equal(kinds(raw, '下流に無い').length, 0, '組の新しいキーは下流に無いから外す');
  const reach = raw.影響の範囲.find((r) => r.もとのキー === gone);
  assert.ok(reach, '影響の範囲は組の古いキーから始まる');
  assert.ok(reach.下流のキー.length >= 2, '基本設計の記載と、その下の詳細設計の記載');
  assert.equal(raw.件数.変わったかもしれない見出し, 0);
}));

test('同じ見出しで 2 件が変わったときは、組にせず見出し 1 件として出て、古いキーを指すつながりは孤立に出ず、新しいキーは上流に無いと下流に無いに出ず、影響の範囲に下流の記載が出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.replace('会員証をなくしたときは', '会員証を紛失したときは').replace('退会した会員の', '退会済みの会員の')) });
  assert.equal(raw.件数.変わったかもしれない, 0, '組にはしない');
  assert.equal(raw.件数.変わったかもしれない見出し, 1, '見出し 1 つを 1 件に数える');
  const h = kinds(raw, '変わったかもしれない見出し');
  assert.equal(h.length, 1);
  assert.equal(h[0].見出しの道筋, '貸出業務の要件 > 会員の扱い');
  assert.equal(h[0].古いキー.length, 2);
  assert.equal(h[0].新しいキー.length, 2);
  assert.ok(h[0].新しいキー.includes(h[0].キー), 'キーは新しいキーの 1 つ');
  assert.equal(h[0].相手のキー, null);
  assert.equal(h[0].つながっていた相手のキー.length, 1, '古いキーを指していたつながりの、もう片方の端');
  assert.equal(raw.件数.孤立, 0, '見出しの古いキーを指すつながりは孤立に出ない');
  assert.equal(kinds(raw, '下流に無い').length, 0, '見出しの新しいキーは下流に無いから外す');
  assert.equal(kinds(raw, '上流に無い').filter((f) => h[0].新しいキー.includes(f.キー)).length, 0, '見出しの新しいキーは上流に無いから外す');
  const reachKeys = raw.影響の範囲.filter((r) => h[0].古いキー.includes(r.もとのキー));
  assert.equal(reachKeys.length, 2, '影響の範囲は、見出しの古いキーのそれぞれから始まる');
  assert.ok(reachKeys.some((r) => r.下流のキー.length >= 1), '古いキーから下流の記載をたどれる');
  assert.ok(Object.values(raw.件数).reduce((a, b) => a + b, 0) > 0, '合否の件数に数えるので、合計が 0 でない');
}));

test('見出しの新しいキーが 3 件でも、古いキーが 1 件でも、片方が 0 件でなければ見出し 1 件になる', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.replace('会員証をなくしたときは', '会員証を紛失したときは').replace('- 退会した会員の貸出の履歴は、1 年たったら消す', '- 退会した会員の貸出の履歴は、1 年たったら消す\n- 会員の氏名は、退会後すぐに消す')) });
  const h = kinds(raw, '変わったかもしれない見出し');
  assert.equal(h.length, 1);
  assert.equal(h[0].古いキー.length, 1);
  assert.equal(h[0].新しいキー.length, 2);
  assert.equal(raw.件数.孤立, 0);
}));

test('番号を持つ記載の中身を変えて仕様のトレーサビリティを作り直しても、承認し直すまでずれが出続け、承認し直すと消える', { skip: AJV_SKIP }, withTmp((tmp) => {
  const p = prepare(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後の日付', '21 日後の日付')) });
  const entries = regenerateLedgerEntries(p);
  const raw = recheck(tmp, p);
  assert.equal(raw.件数.ずれ, 2, '仕様のトレーサビリティの記載が今と同じでも、つながりは承認した時点の指紋を持つのでずれる');
  assert.deepEqual(raw.仕様のトレーサビリティとの違い.変わった, []);
  assert.deepEqual(raw.影響の範囲.map((r) => r.もとのキー), ['B-02']);
  // 承認し直す: つながりの指紋を今の指紋にして、承認の記録に今の指紋の行を追記する
  const fp = new Map(entries.map((e) => [e.キー, e.中身の指紋]));
  const lf = path.join(p.ledger, 'つながり.json');
  const af = path.join(p.ledger, '承認の記録.json');
  const links = JSON.parse(fs.readFileSync(lf, 'utf8'));
  const appr = JSON.parse(fs.readFileSync(af, 'utf8'));
  for (const l of links.つながり.filter((x) => x.上流のキー === 'B-02' || x.下流のキー === 'B-02')) {
    l.上流の指紋 = fp.get(l.上流のキー);
    l.下流の指紋 = fp.get(l.下流のキー);
    appr.承認.push({ 識別: l.識別.replace(/.$/, '0'), 番号: `A${String(appr.承認.length + 1).padStart(3, '0')}`, 種類: 'つながり', 出どころ: '番号', 上流のキー: l.上流のキー, 下流のキー: l.下流のキー, 上流の指紋: l.上流の指紋, 下流の指紋: l.下流の指紋, 決めた人: '鈴木', 決めた日: '2026-12-19' });
  }
  fs.writeFileSync(lf, JSON.stringify(links, null, 2));
  fs.writeFileSync(af, JSON.stringify(appr, null, 2));
  assert.equal(recheck(tmp, p).件数.ずれ, 0, '承認し直すと消える');
}));

test('承認の記録に両端の指紋の行がない番号のつながりも、ずれになる', { skip: AJV_SKIP }, withTmp((tmp) => {
  const { raw } = inspect(tmp, {
    mutateLedger: (l) => rewrite(path.join(l, '承認の記録.json'), (t) => {
      const j = JSON.parse(t);
      j.承認 = j.承認.filter((a) => !(a.出どころ === '番号' && a.下流のキー === 'B-01'));
      return JSON.stringify(j, null, 2);
    }),
  });
  assert.equal(raw.件数.ずれ, 1);
  assert.equal(kinds(raw, 'ずれ')[0].キー, 'B-01');
}));

test('仕様でない章の記載は、下流に無いと上流に無いに出ない(見出しを指定しないときは出る)', { skip: AJV_SKIP }, withTmp((tmp) => {
  const add = (d) => {
    rewrite(path.join(d, '要件/貸出業務.md'), (t) => `${t}\n## 改訂履歴\n\n- 2026-12-01 初版を作った\n`);
    rewrite(path.join(d, '基本設計/返却.md'), (t) => `${t}\n## 改訂履歴\n\n- 2026-12-02 返却を足した\n`);
  };
  const plain = inspect(mkTmp('check-layers-plain'), { mutateDocs: add }).raw;
  assert.equal(kinds(plain, '下流に無い').length, 2, '指定しないと、要件と基本設計の新しい記載が下流に無いに出る');
  assert.equal(kinds(plain, '上流に無い').length, 1, '指定しないと、基本設計の新しい記載が上流に無いに出る');
  const { raw } = inspect(tmp, {
    mutateLedger: (l) => rewrite(path.join(l, '文書の読み方の設定.json'), (t) => {
      const j = JSON.parse(t);
      j.工程[0].仕様でない章の見出し = ['改訂履歴'];
      j.工程[1].仕様でない章の見出し = ['改訂履歴'];
      return JSON.stringify(j, null, 2);
    }),
    mutateDocs: add,
  });
  assert.equal(kinds(raw, '下流に無い').length, 0);
  assert.equal(kinds(raw, '上流に無い').length, 0);
  assert.equal(raw.仕様のトレーサビリティとの違い.新しく出た.length, 2, '記載は仕様のトレーサビリティとの違いには出る');
}));

test('上流に無いを承認した記載は指摘から外れ、中身を変えるとまた出る', { skip: AJV_SKIP }, withTmp((tmp) => {
  // B-04 を指す番号のつながりを外し、B-04 を「上流に無い」と承認した仕様のトレーサビリティを作る
  const approveNoUp = (l) => {
    const lf = path.join(l, 'つながり.json');
    const af = path.join(l, '承認の記録.json');
    const links = JSON.parse(fs.readFileSync(lf, 'utf8'));
    const appr = JSON.parse(fs.readFileSync(af, 'utf8'));
    const fp = JSON.parse(fs.readFileSync(path.join(l, '記載の一覧.json'), 'utf8')).記載.find((e) => e.キー === 'B-04').中身の指紋;
    links.つながり = links.つながり.filter((x) => x.下流のキー !== 'B-04');
    links.上流に無いと承認したもの.push({ 識別: 'a'.repeat(16), 番号: 'U001', 下流のキー: 'B-04', 下流の指紋: fp });
    appr.承認.push({ 識別: 'b'.repeat(16), 番号: `A${String(appr.承認.length + 1).padStart(3, '0')}`, 種類: '上流に無い', 上流のキー: null, 下流のキー: 'B-04', 上流の指紋: null, 下流の指紋: fp, 決めた人: '鈴木', 決めた日: '2026-12-18' });
    fs.writeFileSync(lf, JSON.stringify(links, null, 2));
    fs.writeFileSync(af, JSON.stringify(appr, null, 2));
  };
  const ok = inspect(tmp, { mutateLedger: approveNoUp }).raw;
  assert.equal(kinds(ok, '上流に無い').some((f) => f.キー === 'B-04'), false, '承認した記載は出ない');
  assert.deepEqual(ok.承認済みの上流なし, ['B-04']);
  const tmp2 = mkTmp('check-layers-fp');
  try {
    const changed = inspect(tmp2, { mutateLedger: approveNoUp, mutateDocs: (d) => rewrite(path.join(d, '基本設計/返却.md'), (t) => t.replace('翌開館日に', '翌々開館日に')) }).raw;
    assert.ok(kinds(changed, '上流に無い').some((f) => f.キー === 'B-04'), '指紋が違うと、承認は使わず、また出る');
    assert.equal(changed.承認済みの上流なし.includes('B-04'), false);
  } finally { fs.rmSync(tmp2, { recursive: true, force: true }); }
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

test('仕様のトレーサビリティと設計の文書を書き換えず、DB のファイルを残さない', { skip: AJV_SKIP }, withTmp((tmp) => {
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
