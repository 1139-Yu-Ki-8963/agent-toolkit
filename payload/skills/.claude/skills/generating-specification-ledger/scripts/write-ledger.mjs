#!/usr/bin/env node
// 目的: 仕様のトレーサビリティの下書きとつながりの下書きに、人の承認の結果(つながりの案、下流に無い、上流に無い、変わったかもしれない組の引き継ぎ、使えなくなったつながりの再承認、番号でつないだつながりの「中身が変わった」の再承認)を足し、番号でつないだつながりのうち承認の行がないものには人に聞かずに承認の行を足し、前の承認の記録の後ろに追記して、出力先の新しい日時のフォルダに記載の一覧、つながり、承認の記録、文書の読み方の設定、仕様のトレーサビリティの報告 HTML を直接書く。前の回のフォルダは書き換えない
// 引数: "<一時フォルダ>" "<出力先のフォルダ>" "<前のフォルダ または なし>" [--日時 <YYYY-MM-DD-HHMMSS>]
// 読むもの: <一時フォルダ>/ の 記載の一覧の下書き.json、つながりの下書き.json、文書の読み方の設定.json、承認の候補.json(あるとき)、承認の結果.json(あるとき)、<前のフォルダ>/ の 4 つの JSON
// 書くもの: <出力先のフォルダ>/<日時>/ の 記載の一覧.json、つながり.json、承認の記録.json、文書の読み方の設定.json、仕様のトレーサビリティの報告.html(標準出力に書いたフォルダの JSON)
// 終了コード: 0 は書いた。1 は入力の JSON が形に外れる。2 は引数の誤り。3 は書く先の日時のフォルダが既にある
import fs from 'node:fs';
import path from 'node:path';
import { approvalId, checkShape, fail, folderStamp, linkId, loadPrevious, noDownId, noUpId, pad, readJson, renumber, today, waitingUpstream, writeJson } from './ledger-lib.mjs';
import { renderReport } from './render-report.mjs';

const args = process.argv.slice(2);
let stamp = folderStamp();
const pos = [];
// --日時 は試験用の指定で、YYYY-MM-DD-HHMMSS の形だけを受ける(日時のフォルダの名前になる)
for (let i = 0; i < args.length; i++) { if (args[i] === '--日時') { stamp = args[++i] ?? ''; if (!/^\d{4}-\d{2}-\d{2}-\d{6}$/.test(stamp)) fail('--日時 の値が YYYY-MM-DD-HHMMSS でない', '--日時 2026-12-18-100000 の形で渡す', 2); } else pos.push(args[i]); }
if (pos.length !== 3) fail('引数が合わない', 'node "<SKILL.md があるフォルダ>/scripts/write-ledger.mjs" "<一時フォルダ>" "<出力先のフォルダ>" "<前のフォルダ>" の形で実行する', 2);
const [tmp, outDir, prevDir] = pos;
for (const [s, f] of [['記載の一覧', '記載の一覧の下書き.json'], ['つながり', 'つながりの下書き.json'], ['文書の読み方の設定', '文書の読み方の設定.json']]) checkShape(s, path.join(tmp, f));
const ledger = readJson(path.join(tmp, '記載の一覧の下書き.json'));
const draft = readJson(path.join(tmp, 'つながりの下書き.json'));
const config = readJson(path.join(tmp, '文書の読み方の設定.json'));
const prev = loadPrevious(prevDir);
const has = (f) => fs.existsSync(path.join(tmp, f));
if (has('承認の候補.json')) checkShape('承認の候補', path.join(tmp, '承認の候補.json'));
if (has('承認の結果.json')) checkShape('承認の結果', path.join(tmp, '承認の結果.json'));
const cands = new Map((has('承認の候補.json') ? readJson(path.join(tmp, '承認の候補.json')) : { 候補: [] }).候補.map((c) => [c.番号, c]));
const result = has('承認の結果.json') ? readJson(path.join(tmp, '承認の結果.json')) : { 決めた人: '名乗りなし', 決めた日: today(), 結果: [] };
const cur = new Map(ledger.記載.map((e) => [e.キー, e]));
const links = new Map(draft.つながり.map((l) => [l.識別, l]));
const noDown = new Map(draft.下流に無いと承認したもの.map((n) => [n.識別, n]));
const noUp = new Map(draft.上流に無いと承認したもの.map((n) => [n.識別, n]));
const approvals = [...(prev ? prev.approvals.承認 : [])];
const newApprovals = [];
let nextNo = approvals.reduce((m, a) => Math.max(m, Number(a.番号.slice(1))), 0) + 1;
// 番号でつないだつながりは、人に聞かずに承認の記録へ追記するので、決めた人にこの名前を入れる
const AUTO = '番号による自動の承認';
const addApproval = (種類, up, down, upFp, downFp, 出どころ = '人が承認した案', who = result.決めた人) => {
  const 識別 = approvalId(種類, up, down, upFp, downFp);
  if (approvals.some((a) => a.識別 === 識別)) return;
  const row = { 識別, 番号: `A${pad(nextNo++, 3)}`, 種類, ...(種類 === 'つながり' ? { 出どころ } : {}), 上流のキー: up, 下流のキー: down, 上流の指紋: upFp, 下流の指紋: downFp, 決めた人: who, 決めた日: result.決めた日 };
  approvals.push(row); newApprovals.push(row);
};
const addLink = (up, down) => {
  const u = cur.get(up); const d = cur.get(down);
  if (!u || !d) return;
  const id = linkId(up, down);
  if (links.has(id)) return;
  links.set(id, { 識別: id, 上流のキー: up, 下流のキー: down, 出どころ: '人が承認した案', 上流の指紋: u.中身の指紋, 下流の指紋: d.中身の指紋 });
  addApproval('つながり', up, down, u.中身の指紋, d.中身の指紋);
};
// 「中身が変わった」を人が承認したとき、番号でつないだつながりの両端の指紋を今の指紋にし、今の指紋で承認の行を追記する
const renewNumberLink = (up, down) => {
  const u = cur.get(up); const d = cur.get(down);
  const l = links.get(linkId(up, down));
  if (!u || !d || !l) return;
  l.上流の指紋 = u.中身の指紋; l.下流の指紋 = d.中身の指紋;
  addApproval('つながり', up, down, u.中身の指紋, d.中身の指紋, '番号');
};
const addNoUp = (down) => {
  const d = cur.get(down);
  if (!d) return;
  const id = noUpId(down, d.中身の指紋);
  if (!noUp.has(id)) noUp.set(id, { 識別: id, 下流のキー: down, 下流の指紋: d.中身の指紋 });
  addApproval('上流に無い', null, down, null, d.中身の指紋);
};
const addNoDown = (up) => {
  const u = cur.get(up);
  if (!u) return;
  const id = noDownId(up, u.中身の指紋);
  if (!noDown.has(id)) noDown.set(id, { 識別: id, 上流のキー: up, 上流の指紋: u.中身の指紋 });
  addApproval('下流に無い', up, null, u.中身の指紋, null);
};
const waiting = [];
for (const r of [...result.結果].sort((a, b) => a.候補の番号 - b.候補の番号)) {
  const c = cands.get(r.候補の番号);
  if (!c) continue;
  if (r.答え !== '承認') { waiting.push({ 理由: `候補-${c.番号} は${r.答え}(${c.種類})`, 記載: `${c.上流のキー}${c.下流のキー ? ` → ${c.下流のキー}` : ''}` }); continue; }
  if (c.種類 === 'つながりの案' || c.種類 === '使えなくなった') addLink(c.上流のキー, c.下流のキー);
  else if (c.種類 === '中身が変わった') renewNumberLink(c.上流のキー, c.下流のキー);
  else if (c.種類 === '上流に無い') addNoUp(c.下流のキー);
  else if (c.種類 === '下流に無いの案' || c.種類 === '人が決める') addNoDown(c.上流のキー);
  else if (prev) {
    // 変わったかもしれない組を同じ仕様と承認したとき、なくなった記載のつながりと「下流に無い」を、新しい記載に付け替える
    const [old, nw] = [c.上流のキー, c.下流のキー];
    addApproval('引き継ぎ', old, nw, c.上流の指紋, c.下流の指紋);
    for (const l of prev.links.つながり) { if (l.上流のキー === old) addLink(nw, l.下流のキー); if (l.下流のキー === old) addLink(l.上流のキー, nw); }
    for (const n of prev.links.下流に無いと承認したもの) if (n.上流のキー === old) addNoDown(nw);
    for (const n of prev.links.上流に無いと承認したもの) if (n.下流のキー === old) addNoUp(nw);
  }
}
// 番号でつないだつながりのうち、両端の指紋の承認の行がないもの(初めてつないだもの)は、人に聞かずに承認の行を追記する
for (const l of links.values()) if (l.出どころ === '番号') addApproval('つながり', l.上流のキー, l.下流のキー, l.上流の指紋, l.下流の指紋, '番号', AUTO);
const finalLinks = renumber({ 版: '1', つながり: [...links.values()], 下流に無いと承認したもの: [...noDown.values()], 上流に無いと承認したもの: [...noUp.values()] });
const finalApprovals = { 版: '1', 承認: approvals };
const dest = path.join(outDir, stamp);
if (fs.existsSync(dest)) fail(`書く先 ${dest} が既にある`, '前の回のフォルダは書き換えないので、日時が違うフォルダになってから、もう一度実行する', 3);
writeJson(path.join(dest, '記載の一覧.json'), ledger);
writeJson(path.join(dest, 'つながり.json'), finalLinks);
writeJson(path.join(dest, '承認の記録.json'), finalApprovals);
writeJson(path.join(dest, '文書の読み方の設定.json'), config);
fs.writeFileSync(path.join(dest, '仕様のトレーサビリティの報告.html'), renderReport({ ledger, links: finalLinks, approvals: finalApprovals, newApprovals, waiting }));
for (const [s, f] of [['記載の一覧', '記載の一覧.json'], ['つながり', 'つながり.json'], ['承認の記録', '承認の記録.json'], ['文書の読み方の設定', '文書の読み方の設定.json']]) checkShape(s, path.join(dest, f));
console.log(JSON.stringify({ 仕様のトレーサビリティのフォルダ: dest, 記載の件数: ledger.記載.length, つながりの件数: finalLinks.つながり.length, 今回の承認の件数: newApprovals.filter((a) => a.出どころ !== '番号').length, 承認を待っているものの件数: waitingUpstream(ledger.記載, finalLinks.つながり, finalLinks.下流に無いと承認したもの).length + waiting.length }));
