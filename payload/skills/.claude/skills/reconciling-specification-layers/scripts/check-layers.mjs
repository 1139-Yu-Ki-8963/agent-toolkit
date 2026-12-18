#!/usr/bin/env node
// 目的: 記載の一覧、つながり、承認の記録、今の記載をメモリの上の DB に読み込み、固定の SQL で、孤立、下流に無い、上流に無い、ずれ、変わったかもしれない、変わったかもしれない見出し、影響の範囲、工程の間のつながりの表、仕様のトレーサビリティとの違いを出す。仕様でない記載は、下流に無いと上流に無いから外す。番号の無い記載の組と見出しは、pair-changed.mjs が決め、組の古いキーと見出しの古いキーを指すつながりは、孤立に出さず、組と見出しの新しいキーは、下流に無いと上流に無いから外す。AI の判断を使わない
// 引数: "<仕様のトレーサビリティのフォルダ>" "<一時フォルダのパス>"
// 読むもの: 仕様のトレーサビリティのフォルダの 記載の一覧.json、つながり.json、承認の記録.json と、<一時フォルダのパス>/今の記載.json
// 書くもの: <一時フォルダのパス>/検査の素.json(DB のファイルは作らない)
// 終了コード: 0 は書いた(指摘があっても 0)。1 は書いた JSON が形に合わない。2 は引数の誤りか、node:sqlite を使えない版の node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openLedgerDb } from './load-ledger-db.mjs';
import { pairChanged } from './pair-changed.mjs';
import { fail, readJson, shapeCheck, KINDS, LAYERS } from './ledger-common.mjs';

const [ledgerDir, tmp] = process.argv.slice(2);
if (process.argv.length !== 4 || !ledgerDir || !tmp) fail('引数が足りない', 'node scripts/check-layers.mjs "<仕様のトレーサビリティのフォルダ>" "<一時フォルダのパス>" の形で実行する', 2);
const ledger = readJson(path.join(ledgerDir, '記載の一覧.json'));
const links = readJson(path.join(ledgerDir, 'つながり.json'));
const approvals = readJson(path.join(ledgerDir, '承認の記録.json'));
const current = readJson(path.join(tmp, '今の記載.json'));
const nowMap = new Map(current.記載.map((e) => [e.キー, e]));
const oldMap = new Map(ledger.記載.map((e) => [e.キー, e]));
// 番号の無い記載の組と見出しは、仕様のトレーサビリティにあって今は無い記載と、今あって仕様のトレーサビリティに無い記載から、共通の部品が決める
const changed = pairChanged(ledger.記載.filter((e) => !nowMap.has(e.キー)), current.記載.filter((e) => !oldMap.has(e.キー)));

// 孤立、下流に無い、上流に無い、ずれ、変わったかもしれない、影響の範囲、つながりの表、仕様のトレーサビリティとの違いの SQL。どれも固定の完全な文で、文字列の差し込みで組み立てない。
// 承認した下流なしと上流なしが使える条件は、承認した行の指紋が今の指紋と同じで、承認の記録に同じ指紋の行があること。ずれは、つながりが持つ指紋(承認した時点の指紋)と今の指紋が違うか、承認の記録に両端の指紋の行がないこと
const SQL = {
  孤立: `SELECT l.up_key, l.down_key, CASE WHEN u.key IS NULL AND l.up_key NOT IN (SELECT old_key FROM changed_pairs UNION SELECT key FROM changed_head_keys WHERE side = 'old') THEN 'up' ELSE 'down' END AS lost
         FROM links l LEFT JOIN current_entries u ON u.key = l.up_key LEFT JOIN current_entries d ON d.key = l.down_key
         WHERE (u.key IS NULL AND l.up_key NOT IN (SELECT old_key FROM changed_pairs UNION SELECT key FROM changed_head_keys WHERE side = 'old')) OR (d.key IS NULL AND l.down_key NOT IN (SELECT old_key FROM changed_pairs UNION SELECT key FROM changed_head_keys WHERE side = 'old')) ORDER BY l.up_key, l.down_key`,
  下流に無い: `SELECT c.key FROM current_entries c
         WHERE c.layer_no IN (1, 2) AND c.non_spec = 0 AND c.key NOT IN (SELECT new_key FROM changed_pairs UNION SELECT key FROM changed_head_keys WHERE side = 'new') AND NOT EXISTS (SELECT 1 FROM links l JOIN current_entries d ON d.key = l.down_key WHERE l.up_key = c.key AND d.layer_no = c.layer_no + 1) AND NOT EXISTS (SELECT 1 FROM no_downstream n JOIN approvals a ON a.kind = '下流に無い' AND a.up_key = n.up_key AND a.up_fp = n.up_fp WHERE n.up_key = c.key AND n.up_fp = c.fp) ORDER BY c.layer_no, c.doc, c.line, c.key`,
  上流に無い: `SELECT c.key FROM current_entries c
         WHERE c.layer_no IN (2, 3) AND c.non_spec = 0 AND c.key NOT IN (SELECT new_key FROM changed_pairs UNION SELECT key FROM changed_head_keys WHERE side = 'new') AND NOT EXISTS (SELECT 1 FROM links l JOIN current_entries u ON u.key = l.up_key WHERE l.down_key = c.key AND u.layer_no = c.layer_no - 1) AND NOT EXISTS (SELECT 1 FROM no_upstream n JOIN approvals a ON a.kind = '上流に無い' AND a.down_key = n.down_key AND a.down_fp = n.down_fp WHERE n.down_key = c.key AND n.down_fp = c.fp)
         ORDER BY c.layer_no, c.doc, c.line, c.key`,
  ずれ: `SELECT l.up_key, l.down_key, CASE WHEN u.fp <> l.up_fp THEN 'up' WHEN d.fp <> l.down_fp THEN 'down' ELSE 'approval' END AS anchor
         FROM links l JOIN current_entries u ON u.key = l.up_key JOIN current_entries d ON d.key = l.down_key
         WHERE u.fp <> l.up_fp OR d.fp <> l.down_fp OR NOT EXISTS (SELECT 1 FROM approvals a WHERE a.kind = 'つながり' AND a.up_key = l.up_key AND a.down_key = l.down_key AND a.up_fp = l.up_fp AND a.down_fp = l.down_fp) ORDER BY l.up_key, l.down_key`,
  変わったかもしれない: `SELECT p.old_key, p.new_key FROM changed_pairs p ORDER BY p.new_key, p.old_key`,
  つながっていた相手: `SELECT p.old_key, CASE WHEN l.up_key = p.old_key THEN l.down_key ELSE l.up_key END AS other
         FROM changed_pairs p JOIN links l ON l.up_key = p.old_key OR l.down_key = p.old_key ORDER BY p.old_key, other`,
  見出しでつながっていた相手: `SELECT h.key AS old_key, CASE WHEN l.up_key = h.key THEN l.down_key ELSE l.up_key END AS other
         FROM changed_head_keys h JOIN links l ON l.up_key = h.key OR l.down_key = h.key WHERE h.side = 'old' ORDER BY h.key, other`,
  影響の範囲: `WITH RECURSIVE changed(key) AS (
         SELECT u.key FROM links l JOIN current_entries u ON u.key = l.up_key WHERE u.fp <> l.up_fp
         UNION SELECT d.key FROM links l JOIN current_entries d ON d.key = l.down_key WHERE d.fp <> l.down_fp
         UNION SELECT d.key FROM links l JOIN current_entries u ON u.key = l.up_key JOIN current_entries d ON d.key = l.down_key WHERE NOT EXISTS (SELECT 1 FROM approvals a WHERE a.kind = 'つながり' AND a.up_key = l.up_key AND a.down_key = l.down_key AND a.up_fp = l.up_fp AND a.down_fp = l.down_fp)
         UNION SELECT p.old_key FROM changed_pairs p
         UNION SELECT h.key FROM changed_head_keys h WHERE h.side = 'old'
         ), reach(src, key) AS (
         SELECT c.key, l.down_key FROM changed c JOIN links l ON l.up_key = c.key
         UNION SELECT r.src, l.down_key FROM reach r JOIN links l ON l.up_key = r.key
         )
         SELECT c.key AS src, e.key AS key FROM changed c LEFT JOIN reach r ON r.src = c.key LEFT JOIN current_entries e ON e.key = r.key
         ORDER BY c.key, e.layer_no, e.doc, e.line, e.key`,
  承認済みの下流なし: `SELECT c.key FROM current_entries c WHERE c.layer_no IN (1, 2) AND c.non_spec = 0 AND NOT EXISTS (SELECT 1 FROM links l JOIN current_entries d ON d.key = l.down_key WHERE l.up_key = c.key AND d.layer_no = c.layer_no + 1) AND EXISTS (SELECT 1 FROM no_downstream n JOIN approvals a ON a.kind = '下流に無い' AND a.up_key = n.up_key AND a.up_fp = n.up_fp WHERE n.up_key = c.key AND n.up_fp = c.fp) ORDER BY c.layer_no, c.doc, c.line, c.key`,
  承認済みの上流なし: `SELECT c.key FROM current_entries c WHERE c.layer_no IN (2, 3) AND c.non_spec = 0 AND NOT EXISTS (SELECT 1 FROM links l JOIN current_entries u ON u.key = l.up_key WHERE l.down_key = c.key AND u.layer_no = c.layer_no - 1) AND EXISTS (SELECT 1 FROM no_upstream n JOIN approvals a ON a.kind = '上流に無い' AND a.down_key = n.down_key AND a.down_fp = n.down_fp WHERE n.down_key = c.key AND n.down_fp = c.fp) ORDER BY c.layer_no, c.doc, c.line, c.key`,
  基本設計への道: `SELECT r.key AS req, d.key AS basic FROM current_entries r
         LEFT JOIN links l ON l.up_key = r.key LEFT JOIN current_entries d ON d.key = l.down_key AND d.layer_no = 2
         WHERE r.layer_no = 1 ORDER BY r.doc, r.line, d.doc, d.line`,
  詳細設計への道: `SELECT r.key AS req, p.key AS detail FROM current_entries r
         JOIN links l1 ON l1.up_key = r.key JOIN current_entries b ON b.key = l1.down_key AND b.layer_no = 2
         JOIN links l2 ON l2.up_key = b.key JOIN current_entries p ON p.key = l2.down_key AND p.layer_no = 3
         WHERE r.layer_no = 1 ORDER BY r.doc, r.line, p.doc, p.line`,
  新しく出た: `SELECT c.key FROM current_entries c WHERE NOT EXISTS (SELECT 1 FROM ledger_entries e WHERE e.key = c.key) ORDER BY c.layer_no, c.doc, c.line`,
  なくなった: `SELECT e.key FROM ledger_entries e WHERE NOT EXISTS (SELECT 1 FROM current_entries c WHERE c.key = e.key) ORDER BY e.layer_no, e.doc, e.line`,
  変わった: `SELECT c.key FROM current_entries c JOIN ledger_entries e ON e.key = c.key WHERE e.fp <> c.fp ORDER BY c.layer_no, c.doc, c.line`,
};

const db = openLedgerDb({
  仕様のトレーサビリティの記載: ledger.記載,
  今の記載: current.記載,
  つながり: links.つながり,
  承認: approvals.承認,
  下流に無いと承認したもの: links.下流に無いと承認したもの,
  上流に無いと承認したもの: links.上流に無いと承認したもの,
  変わったかもしれない組: changed.組,
  変わったかもしれない見出し: changed.見出し,
});
const all = (name) => db.prepare(SQL[name]).all();
// 今の文書にあるキーは今の記載から、ないキーは仕様のトレーサビリティの記載から、文書と行と中身を取る
const at = (key) => nowMap.get(key) ?? oldMap.get(key);
const summary = (key) => { const e = at(key); return { キー: key, 工程: e.工程, 文書: e.文書, 行: e.行 }; };
const finding = (種類, key, other) => { const e = at(key); return { 種類, 工程: e.工程, キー: key, 相手のキー: other, 文書: e.文書, 行: e.行 }; };

const 指摘 = [];
// 孤立の指摘のキーは、組の古いキーでない、欠けた端のキー
for (const r of all('孤立')) 指摘.push(r.lost === 'up' ? finding('孤立', r.up_key, r.down_key) : finding('孤立', r.down_key, r.up_key));
for (const r of all('下流に無い')) 指摘.push(finding('下流に無い', r.key, null));
for (const r of all('上流に無い')) 指摘.push(finding('上流に無い', r.key, null));
for (const r of all('ずれ')) 指摘.push(r.anchor === 'up' ? finding('ずれ', r.up_key, r.down_key) : finding('ずれ', r.down_key, r.up_key));
// 変わったかもしれないの指摘は、組の新しいキーを持ち、相手のキーに組の古いキーを持つ。古いキーを指していたつながりのもう片方の端は、孤立に出さず、この指摘に入れる
const others = new Map();
for (const r of all('つながっていた相手')) { if (!others.has(r.old_key)) others.set(r.old_key, []); if (!others.get(r.old_key).includes(r.other)) others.get(r.old_key).push(r.other); }
for (const r of all('変わったかもしれない')) 指摘.push({ ...finding('変わったかもしれない', r.new_key, r.old_key), つながっていた相手のキー: others.get(r.old_key) ?? [] });
// 変わったかもしれない見出しの指摘は、見出し 1 つを 1 件とし、キーに見出しの新しいキーのうち先頭の行のもの、相手のキーに null を持つ。見出しの古いキーを指していたつながりの、もう片方の端は、孤立に出さず、この指摘に入れる
const headOthers = new Map();
for (const r of all('見出しでつながっていた相手')) { if (!headOthers.has(r.old_key)) headOthers.set(r.old_key, []); if (!headOthers.get(r.old_key).includes(r.other)) headOthers.get(r.old_key).push(r.other); }
for (const h of changed.見出し) {
  const partners = [...new Set(h.旧キー.flatMap((k) => headOthers.get(k) ?? []))].filter((k) => !h.旧キー.includes(k));
  指摘.push({ ...finding('変わったかもしれない見出し', h.新キー[0], null), 見出しの道筋: h.見出しの道筋, 古いキー: h.旧キー, 新しいキー: h.新キー, つながっていた相手のキー: partners });
}
// 指摘の並び: 種類、工程、キー、相手のキーの順。同じ入力から同じ並びにするため、ここで決める
const rank = (f) => [KINDS.indexOf(f.種類), LAYERS.indexOf(f.工程), f.キー, f.相手のキー ?? ''];
指摘.sort((a, b) => { const x = rank(a); const y = rank(b); for (let i = 0; i < x.length; i++) { if (x[i] < y[i]) return -1; if (x[i] > y[i]) return 1; } return 0; });
// 識別は種類とキーと相手のキーから、番号は並びの順の通し番号(F001 から)で付ける
指摘.forEach((f, i) => {
  f.識別 = crypto.createHash('sha256').update(`${f.種類}\n${f.キー}\n${f.相手のキー ?? ''}`).digest('hex').slice(0, 16);
  f.番号 = `F${String(i + 1).padStart(3, '0')}`;
});
const count = (k) => 指摘.filter((f) => f.種類 === k).length;

const bases = new Map();
for (const r of all('基本設計への道')) { if (!bases.has(r.req)) bases.set(r.req, []); if (r.basic) bases.get(r.req).push(r.basic); }
const details = new Map();
for (const r of all('詳細設計への道')) { if (!details.has(r.req)) details.set(r.req, []); if (!details.get(r.req).includes(r.detail)) details.get(r.req).push(r.detail); }
// つながりの表と影響の範囲と変わったかもしれない見出しの 1 行ごとの識別は、キーから決め、番号は並びの順の通し番号(T001、I001、H001 から)で付ける
const idOf = (kind, key) => crypto.createHash('sha256').update(`${kind}\n${key}`).digest('hex').slice(0, 16);
const 表 = [...bases.keys()].map((k, i) => {
  const e = nowMap.get(k);
  const b = [...new Set(bases.get(k))];
  const p = details.get(k) ?? [];
  return { 識別: idOf('つながりの表', k), 番号: `T${String(i + 1).padStart(3, '0')}`, 要件のキー: k, 文書: e.文書, 行: e.行, 基本設計のキー: b, 詳細設計のキー: p, 届いた先: p.length ? '詳細設計まで' : b.length ? '基本設計まで' : '届いていない' };
});
const reach = new Map();
for (const r of all('影響の範囲')) { if (!reach.has(r.src)) reach.set(r.src, []); if (r.key && !reach.get(r.src).includes(r.key)) reach.get(r.src).push(r.key); }
const out = {
  版: '1',
  仕様のトレーサビリティのフォルダ: ledgerDir,
  件数: Object.fromEntries(KINDS.map((k) => [k, count(k)])),
  指摘: 指摘.map((f) => ({ 識別: f.識別, 番号: f.番号, 種類: f.種類, 工程: f.工程, キー: f.キー, 相手のキー: f.相手のキー, 文書: f.文書, 行: f.行, ...(f.種類 === '変わったかもしれない' ? { つながっていた相手のキー: f.つながっていた相手のキー } : {}), ...(f.種類 === '変わったかもしれない見出し' ? { 見出しの道筋: f.見出しの道筋, 古いキー: f.古いキー, 新しいキー: f.新しいキー, つながっていた相手のキー: f.つながっていた相手のキー } : {}) })),
  工程の間のつながりの表: 表,
  影響の範囲: [...reach.entries()].map(([k, v], i) => ({ 識別: idOf('影響の範囲', k), 番号: `I${String(i + 1).padStart(3, '0')}`, もとのキー: k, 工程: at(k).工程, 下流のキー: v })),
  承認済みの下流なし: all('承認済みの下流なし').map((r) => r.key),
  承認済みの上流なし: all('承認済みの上流なし').map((r) => r.key),
  仕様のトレーサビリティとの違い: { 新しく出た: all('新しく出た').map((r) => summary(r.key)), なくなった: all('なくなった').map((r) => summary(r.key)), 変わった: all('変わった').map((r) => summary(r.key)) },
  読めなかった資料: current.読めなかった資料,
  消えた文書: current.消えた文書,
};
db.close();
const target = path.join(tmp, '検査の素.json');
fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
shapeCheck('検査の素', target);
