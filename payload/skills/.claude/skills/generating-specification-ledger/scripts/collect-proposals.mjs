#!/usr/bin/env node
// 目的: 組ごとのつながりの案と、変わったかもしれない組と、使えなくなったつながり(番号でつないだつながりは「中身が変わった」)と、上流に無いかを聞く記載を集め、人に承認してもらう候補を番号付きで 1 つの JSON にまとめる。案が「人が決める」の上流の記載は、下流に無いかを人に聞く候補にする。候補は、記載の文を持たず、キーと指紋と根拠だけを持つ
// 引数: "<一時フォルダ>"
// 読むもの: <一時フォルダ>/記載の一覧の下書き.json、つながりの下書き.json、使えなくなった承認の一覧.json、案-<組の番号>.json(案の材料-<組の番号>.json がある組)
// 書くもの: <一時フォルダ>/承認の候補.json(標準出力に候補の件数と人が決めるの件数の JSON)
// 終了コード: 0 は書いた。1 は入力の JSON が形に外れるか、組の案がない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { LAYERS, candidateId, checkShape, fail, readJson, writeJson } from './ledger-lib.mjs';

if (process.argv.length !== 3) fail('引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/collect-proposals.mjs" "<一時フォルダ>" の形で実行する', 2);
const tmp = process.argv[2];
checkShape('記載の一覧', path.join(tmp, '記載の一覧の下書き.json'));
checkShape('使えなくなった承認の一覧', path.join(tmp, '使えなくなった承認の一覧.json'));
checkShape('つながり', path.join(tmp, 'つながりの下書き.json'));
const draft = readJson(path.join(tmp, 'つながりの下書き.json'));
const ledger = readJson(path.join(tmp, '記載の一覧の下書き.json'));
const stale = readJson(path.join(tmp, '使えなくなった承認の一覧.json')).使えなくなった;
const cur = new Map(ledger.記載.map((e) => [e.キー, e]));
// 空白の連続を 1 つにして、根拠を 1 行にする
const one = (s) => String(s).replace(/\s+/g, ' ').trim();
const cands = [];
let humanCount = 0;
const add = (c) => cands.push({ 識別: '', 番号: 0, 下流のキー: null, 下流の指紋: null, ...c });
// 案の材料-<組の番号>.json の組の番号を数として取り出し、小さい順に処理する(文字の順だと 10 が 2 より前になる)
const groups = fs.readdirSync(tmp).map((n) => /^案の材料-([0-9]+)\.json$/.exec(n)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
for (const n of groups) {
  if (!fs.existsSync(path.join(tmp, `案-${n}.json`))) fail(`組 ${n} の案がない(案-${n}.json)`, '組ごとの案を書いてから、もう一度実行する', 1);
  checkShape('つながりの案', path.join(tmp, `案-${n}.json`));
  const plan = readJson(path.join(tmp, `案-${n}.json`));
  const key = (x) => [x.上流のキー, x.下流のキー ?? ''].join('\n');
  // 並びを入力の順に依らず同じにするため、キーの順に並べる
  for (const x of [...plan.つながりの案].sort((a, b) => (key(a) < key(b) ? -1 : 1))) {
    const u = cur.get(x.上流のキー); const d = cur.get(x.下流のキー);
    add({ 種類: 'つながりの案', 上流のキー: u.キー, 下流のキー: d.キー, 上流の指紋: u.中身の指紋, 下流の指紋: d.中身の指紋, 根拠: one(`${x.ファイル}:${x.行} ${x.引用}`) });
  }
  for (const x of [...plan.下流に無い].sort((a, b) => (a.上流のキー < b.上流のキー ? -1 : 1))) {
    const u = cur.get(x.上流のキー);
    add({ 種類: '下流に無いの案', 上流のキー: u.キー, 上流の指紋: u.中身の指紋, 根拠: one(`${x.ファイル}:${x.行} ${x.引用}`) });
  }
  for (const x of [...plan.人が決める].sort((a, b) => (a.上流のキー < b.上流のキー ? -1 : 1))) {
    const u = cur.get(x.上流のキー);
    humanCount += 1;
    add({ 種類: '人が決める', 上流のキー: u.キー, 上流の指紋: u.中身の指紋, 根拠: 'AI は、下流の候補から引き継いだ記載を決められなかった。承認すると、下流に引き継がれていないものとして記録する' });
  }
}
for (const p of ledger.変わったかもしれない組) {
  const old = ledger.なくなった記載.find((e) => e.キー === p.旧キー); const nw = cur.get(p.新キー);
  add({ 種類: '変わったかもしれない', 上流のキー: old.キー, 下流のキー: nw.キー, 上流の指紋: old.中身の指紋, 下流の指紋: nw.中身の指紋, 根拠: one(`${p.文書}(${p.見出しの道筋 || '見出しなし'})の同じ見出しの中の、なくなった記載と新しく出た記載`) });
}
for (const s of stale.filter((x) => x.種類 === 'つながり' && cur.has(x.上流のキー) && cur.has(x.下流のキー))) {
  const u = cur.get(s.上流のキー); const d = cur.get(s.下流のキー);
  // 番号でつないだつながりの指紋が変わったものは「中身が変わった」、人が承認した案のつながりは「使えなくなった」として聞く
  add({ 種類: s.出どころ === '番号' ? '中身が変わった' : '使えなくなった', 上流のキー: u.キー, 下流のキー: d.キー, 上流の指紋: u.中身の指紋, 下流の指紋: d.中身の指紋, 根拠: one(`前の回に承認したつながりで、${s.理由}`) });
}
// 上流に無いかを聞く候補: 基本設計と詳細設計の、欄「仕様でない」が false の記載のうち、隣の工程からのつながりがなく、上流に無いと承認したものでもなく、この回のほかの候補の下流側でもないもの
const hasUp = new Set(draft.つながり.filter((l) => cur.has(l.上流のキー) && cur.has(l.下流のキー) && LAYERS.indexOf(cur.get(l.下流のキー).工程) === LAYERS.indexOf(cur.get(l.上流のキー).工程) + 1).map((l) => l.下流のキー));
const approvedNoUp = new Set(draft.上流に無いと承認したもの.filter((n) => cur.get(n.下流のキー)?.中身の指紋 === n.下流の指紋).map((n) => n.下流のキー));
const asked = new Set(cands.map((c) => c.下流のキー).filter(Boolean));
for (const e of ledger.記載.filter((x) => x.工程 !== '要件' && !x.仕様でない && !hasUp.has(x.キー) && !approvedNoUp.has(x.キー) && !asked.has(x.キー))) {
  add({ 種類: '上流に無い', 上流のキー: null, 上流の指紋: null, 下流のキー: e.キー, 下流の指紋: e.中身の指紋, 根拠: '上流の記載に引き継ぎ元がない。承認すると、下流の工程で足した仕様として記録する' });
}
cands.forEach((c, i) => { c.番号 = i + 1; c.識別 = candidateId(c.種類, c.上流のキー, c.下流のキー, c.上流の指紋, c.下流の指紋); });
writeJson(path.join(tmp, '承認の候補.json'), { 版: '1', 候補: cands });
checkShape('承認の候補', path.join(tmp, '承認の候補.json'));
console.log(JSON.stringify({ 候補の件数: cands.length, 人が決めるの件数: humanCount }));
