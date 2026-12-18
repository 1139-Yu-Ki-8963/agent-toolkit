#!/usr/bin/env node
// 目的: 下流の記載の文が上流の番号を書いているとき、その番号を持つ上流の記載との間に、出どころ「番号」のつながりを作り、つながりの下書きに書く。上流の記載にない番号の参照は、一覧に出す
// 引数: "<一時フォルダ>"
// 読むもの: <一時フォルダ>/記載の一覧の下書き.json、<一時フォルダ>/文書の読み方の設定.json
// 書くもの: <一時フォルダ>/つながりの下書き.json(標準出力に番号のつながりの件数と、参照先がない番号の一覧の JSON)
// 終了コード: 0 は書いた。1 は入力の JSON が形に外れる。2 は引数の誤り
import path from 'node:path';
import { LAYERS, checkShape, fail, linkId, readJson, renumber, writeJson } from './ledger-lib.mjs';

if (process.argv.length !== 3) fail('引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/link-by-number.mjs" "<一時フォルダ>" の形で実行する', 2);
const tmp = process.argv[2];
checkShape('記載の一覧', path.join(tmp, '記載の一覧の下書き.json'));
checkShape('文書の読み方の設定', path.join(tmp, '文書の読み方の設定.json'));
const ledger = readJson(path.join(tmp, '記載の一覧の下書き.json'));
const config = readJson(path.join(tmp, '文書の読み方の設定.json'));
const links = new Map();
const missing = [];
for (const layer of config.工程) {
  const li = LAYERS.indexOf(layer.名前);
  if (li === 0 || layer.上流の番号の書き方 === 'なし') continue;
  // 仕様でない記載は、上流にも下流にも使わない
  const upByNumber = new Map(ledger.記載.filter((e) => e.工程 === LAYERS[li - 1] && e.文書の番号 && !e.仕様でない).map((e) => [e.文書の番号, e]));
  const re = new RegExp(layer.上流の番号の書き方, 'g');
  for (const d of ledger.記載.filter((e) => e.工程 === layer.名前 && !e.仕様でない)) {
    for (const m of d.中身.matchAll(re)) {
      const u = upByNumber.get(m[1]);
      if (!u) { missing.push({ 下流のキー: d.キー, 文書の番号: m[1] }); continue; }
      const id = linkId(u.キー, d.キー);
      if (!links.has(id)) links.set(id, { 識別: id, 上流のキー: u.キー, 下流のキー: d.キー, 出どころ: '番号', 上流の指紋: u.中身の指紋, 下流の指紋: d.中身の指紋 });
    }
  }
}
writeJson(path.join(tmp, 'つながりの下書き.json'), renumber({ 版: '1', つながり: [...links.values()], 下流に無いと承認したもの: [], 上流に無いと承認したもの: [] }));
checkShape('つながり', path.join(tmp, 'つながりの下書き.json'));
console.log(JSON.stringify({ 番号のつながりの件数: links.size, 参照先がない番号: missing }));
