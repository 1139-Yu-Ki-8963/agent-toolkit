#!/usr/bin/env node
// 目的: 前の回の承認のうち両端の指紋が今と同じものをつながりの下書きに引き継ぎ(番号でつないだつながりは、承認した時点の指紋を持ち続け、今と違うものは前の指紋のまま残して一覧に出どころ「番号」で入れる)、使えなくなった承認を一覧にし、メモリの上の DB に今の記載とつながりを読み込んで、下流へのつながりがない上流の記載(つながりの案を決める対象。仕様でない記載を除く)を SQL で出し、20 件ずつの組の材料を書く
// 引数: "<一時フォルダ>" "<前のフォルダ または なし>"
// 読むもの: <一時フォルダ>/記載の一覧の下書き.json、<一時フォルダ>/つながりの下書き.json、<前のフォルダ>/ の 記載の一覧.json、つながり.json、承認の記録.json、文書の読み方の設定.json
// 書くもの: <一時フォルダ>/つながりの下書き.json(引き継いだ分を足す)、<一時フォルダ>/使えなくなった承認の一覧.json、<一時フォルダ>/案の材料-<組の番号>.json(標準出力に組の件数と対象の件数の JSON)
// 終了コード: 0 は書いた。1 は入力の JSON が形に外れる。2 は引数の誤り
import path from 'node:path';
import { LAYERS, approvalId, checkShape, fail, loadPrevious, readJson, renumber, writeJson } from './ledger-lib.mjs';
import { openLedgerDb } from './load-ledger-db.mjs';

const GROUP = 20;
if (process.argv.length !== 4) fail('引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/find-targets.mjs" "<一時フォルダ>" "<前のフォルダ>" の形で実行する', 2);
const [tmp, prevDir] = process.argv.slice(2);
checkShape('記載の一覧', path.join(tmp, '記載の一覧の下書き.json'));
checkShape('つながり', path.join(tmp, 'つながりの下書き.json'));
const ledger = readJson(path.join(tmp, '記載の一覧の下書き.json'));
const draft = readJson(path.join(tmp, 'つながりの下書き.json'));
const prev = loadPrevious(prevDir);
const cur = new Map(ledger.記載.map((e) => [e.キー, e]));
const links = new Map(draft.つながり.map((l) => [l.識別, l]));
const noDown = new Map();
const noUp = new Map();
const stale = [];
if (prev) {
  const approved = new Set(prev.approvals.承認.map((a) => a.識別));
  const reason = (key, fp, side) => (!cur.has(key) ? `${side}の記載が今の文書にない` : cur.get(key).中身の指紋 !== fp ? `${side}の指紋が変わった` : null);
  for (const l of prev.links.つながり.filter((x) => x.出どころ === '人が承認した案')) {
    if (!approved.has(approvalId('つながり', l.上流のキー, l.下流のキー, l.上流の指紋, l.下流の指紋))) continue;
    const why = reason(l.上流のキー, l.上流の指紋, '上流') ?? reason(l.下流のキー, l.下流の指紋, '下流');
    if (why) stale.push({ 種類: 'つながり', 上流のキー: l.上流のキー, 下流のキー: l.下流のキー, 理由: why }); else links.set(l.識別, l);
  }
  // 番号でつないだつながりは、承認した時点の指紋を持ち続ける。前の回に、前の指紋の承認の行があるつながりは、両端の指紋が今と同じならそのまま、違うなら前の指紋のまま残し、人に承認し直してもらう
  for (const l of prev.links.つながり.filter((x) => x.出どころ === '番号')) {
    const now = links.get(l.識別);
    if (!now) continue;
    if (!approved.has(approvalId('つながり', l.上流のキー, l.下流のキー, l.上流の指紋, l.下流の指紋))) continue;
    if (now.上流の指紋 === l.上流の指紋 && now.下流の指紋 === l.下流の指紋) continue;
    links.set(l.識別, l);
    stale.push({ 種類: 'つながり', 上流のキー: l.上流のキー, 下流のキー: l.下流のキー, 理由: now.上流の指紋 !== l.上流の指紋 ? '上流の指紋が変わった' : '下流の指紋が変わった', 出どころ: '番号' });
  }
  for (const n of prev.links.下流に無いと承認したもの) {
    if (!approved.has(approvalId('下流に無い', n.上流のキー, null, n.上流の指紋, null))) continue;
    const why = reason(n.上流のキー, n.上流の指紋, '上流');
    if (why) stale.push({ 種類: '下流に無い', 上流のキー: n.上流のキー, 下流のキー: null, 理由: why }); else noDown.set(n.識別, n);
  }
  for (const n of prev.links.上流に無いと承認したもの) {
    if (!approved.has(approvalId('上流に無い', null, n.下流のキー, null, n.下流の指紋))) continue;
    const why = reason(n.下流のキー, n.下流の指紋, '下流');
    if (why) stale.push({ 種類: '上流に無い', 上流のキー: null, 下流のキー: n.下流のキー, 理由: why }); else noUp.set(n.識別, n);
  }
}
writeJson(path.join(tmp, 'つながりの下書き.json'), renumber({ 版: '1', つながり: [...links.values()], 下流に無いと承認したもの: [...noDown.values()], 上流に無いと承認したもの: [...noUp.values()] }));
checkShape('つながり', path.join(tmp, 'つながりの下書き.json'));
writeJson(path.join(tmp, '使えなくなった承認の一覧.json'), { 版: '1', 使えなくなった: stale });
checkShape('使えなくなった承認の一覧', path.join(tmp, '使えなくなった承認の一覧.json'));
// 使えなくなったつながりのうち両端が今もあるものは、再承認の候補として直接聞くので、案の対象から外す
const asked = new Set(stale.filter((s) => s.種類 === 'つながり' && cur.has(s.上流のキー) && cur.has(s.下流のキー)).map((s) => s.上流のキー));
const db = openLedgerDb({ 仕様のトレーサビリティの記載: ledger.記載, 今の記載: ledger.記載, つながり: [...links.values()], 承認: [], 下流に無いと承認したもの: [...noDown.values()] });
// 固定の SQL: 詳細設計より上の工程で、次の工程の記載へのつながりがなく、承認済みの「下流に無い」でもない記載
const rows = db.prepare(`SELECT e.key AS key FROM current_entries e
  WHERE e.layer_no < 3
    AND e.non_spec = 0
    AND NOT EXISTS (SELECT 1 FROM links l JOIN current_entries d ON d.key = l.down_key WHERE l.up_key = e.key AND d.layer_no = e.layer_no + 1)
    AND NOT EXISTS (SELECT 1 FROM no_downstream n WHERE n.up_key = e.key AND n.up_fp = e.fp)
  ORDER BY e.layer_no, e.key`).all();
db.close();
const targets = rows.map((r) => cur.get(r.key)).filter((e) => !asked.has(e.キー));
// 案の材料は、記載のキーと場所だけを持つ。文は仕様のトレーサビリティの下書きの 1 か所にだけあり、案を決める実行者がキーで引く
const pick = (e) => ({ キー: e.キー, 識別: e.識別, 番号: e.番号, 工程: e.工程, 文書: e.文書, 行: e.行, 見出しの道筋: e.見出しの道筋 });
const groups = [];
for (let i = 0; i < targets.length; i += GROUP) groups.push(targets.slice(i, i + GROUP));
groups.forEach((g, i) => {
  const layers = new Set(g.map((e) => LAYERS.indexOf(e.工程) + 1));
  // 仕様でない記載は、下流の候補にしない
  const cand = ledger.記載.filter((e) => layers.has(LAYERS.indexOf(e.工程)) && !e.仕様でない).map(pick);
  const p = path.join(tmp, `案の材料-${i + 1}.json`);
  writeJson(p, { 版: '1', 組の番号: i + 1, 対象: g.map(pick), 下流の候補: cand });
  checkShape('案の材料', p);
});
console.log(JSON.stringify({ 案の要否: groups.length === 0 ? 'なし' : 'あり', 案の組の件数: groups.length, 対象の件数: targets.length, 使えなくなった承認の件数: stale.length }));
