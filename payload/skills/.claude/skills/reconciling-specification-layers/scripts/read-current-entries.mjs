#!/usr/bin/env node
// 目的: 仕様のトレーサビリティが持つ文書の読み方の設定で、今の文書を読み直して記載の一覧にし、消えた文書を一覧にし、検査の前の入力(設計の文書と仕様のトレーサビリティのフォルダのファイル)のハッシュを残す。文書が消えていても止まらず、消えた文書の記載は今の記載に入らない
// 引数: "<仕様のトレーサビリティのフォルダ>" "<一時フォルダのパス>"
// 読むもの: 仕様のトレーサビリティのフォルダの 文書の読み方の設定.json と、設定が指す設計の文書、仕様のトレーサビリティのフォルダの JSON と HTML
// 書くもの: <一時フォルダのパス>/今の記載.json(読み方の設定.json の写しの一時の設定は、メモリの上だけに持つ)
// 終了コード: 0 は書いた。1 は基準のフォルダがないか、書いた JSON が形に合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { extractEntries } from './extract-entries.mjs';
import { fail, readJson, shapeCheck, sha256File, listFiles } from './ledger-common.mjs';

const [ledgerDir, tmp] = process.argv.slice(2);
if (process.argv.length !== 4 || !ledgerDir || !tmp) fail('引数が足りない', 'node scripts/read-current-entries.mjs "<仕様のトレーサビリティのフォルダ>" "<一時フォルダのパス>" の形で実行する', 2);
const config = readJson(path.join(ledgerDir, '文書の読み方の設定.json'));
const base = path.resolve(config.基準のフォルダ);
if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) {
  fail(`設定の基準のフォルダ ${base} がない`, '文書のフォルダを元の場所に戻すか、仕様のトレーサビリティを作るスキル generating-specification-ledger で仕様のトレーサビリティを作り直してから、もう一度実行する');
}
const gone = [];
const places = [];
// 消えた文書は、記載が 0 件になるだけで、止めない(つながりが孤立として出る)
const effective = {
  ...config,
  工程: config.工程.map((l) => ({
    ...l,
    文書: l.文書.filter((d) => {
      const abs = path.resolve(base, d);
      if (fs.existsSync(abs)) { places.push(abs); return true; }
      gone.push(d);
      return false;
    }),
  })),
};
const r = extractEntries(effective);
const hashes = [...new Set(places.flatMap((p) => listFiles(p)))].sort();
for (const f of fs.readdirSync(ledgerDir).sort()) {
  const p = path.join(ledgerDir, f);
  if (fs.statSync(p).isFile()) hashes.push(p);
}
const out = {
  版: '1',
  記載: r.記載,
  読めなかった資料: r.読めなかった資料,
  番号の重複: r.番号の重複,
  消えた文書: gone,
  入力の場所: [...new Set([...places, path.resolve(ledgerDir)])].sort(),
  入力のハッシュ: [...new Set(hashes)].map((p) => ({ パス: p, ハッシュ: sha256File(p) })),
};
const target = path.join(tmp, '今の記載.json');
fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
shapeCheck('今の記載', target);
