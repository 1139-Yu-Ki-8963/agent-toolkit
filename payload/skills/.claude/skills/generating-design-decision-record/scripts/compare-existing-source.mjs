#!/usr/bin/env node
// 目的: step 4-4 で、読んだルールの文書の出典の場所と version を、既にある DESIGN.md の出典の行と比べ、新規(行がない)、版更新(場所が同じで version が違う)、作り直さない(場所と version が同じ)のどれかを決めて、一時フォルダの source-<番号>.json に、題名、出典の場所、version、状態、既にある出典の番号を追加する
// 引数: "<一時フォルダのパス>" <ルールの文書の番号>
// 読むもの: <一時フォルダのパス>/rule-<番号>.json(read-rule-document.js の出力。URL のときは、source の代わりに source-<番号>.json の場所を使う)、source-<番号>.json、既にある DESIGN.md.json
// 書くもの: <一時フォルダのパス>/source-<番号>.json(題名、出典の場所、version、状態、既にある番号を追加する)。標準出力に同じ JSON の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は新規か版更新なので、決まりを取り出す。3 は作り直さないので、決まりを取り出さない。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXISTING_NAME } from './read-existing-design.mjs';
import { sourceFile } from './decide-rule-source.mjs';

// 出典の場所の書き方は read-rule-document.js の source に合わせる(URL はそのまま)。
export function compare(source, doc, existing) {
  const location = source.種類 === 'URL' ? source.場所 : doc.source ?? source.場所;
  const hit = (existing?.出典 ?? []).find((s) => s.location === location);
  const base = { ...source, 題名: doc.title, 出典の場所: location, version: doc.version, 既にある番号: hit?.id ?? null };
  if (!hit) return { ...base, 状態: '新規' };
  return { ...base, 状態: hit.version === doc.version ? '作り直さない' : '版更新' };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a) || !/^\d+$/.test(argv[1])) return stop(2, 'compare-existing-source.mjs の引数が、一時フォルダと番号の 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/compare-existing-source.mjs" "<一時フォルダのパス>" <番号> の形で、もう一度実行する。');
  const [tmp, number] = argv;
  let source;
  let doc;
  let existing;
  try {
    source = JSON.parse(fs.readFileSync(sourceFile(tmp, number), 'utf8'));
    doc = JSON.parse(fs.readFileSync(path.join(tmp, `rule-${number}.json`), 'utf8'));
    existing = JSON.parse(fs.readFileSync(path.join(tmp, EXISTING_NAME), 'utf8'));
  } catch (e) { return stop(2, `一時フォルダの source-${number}.json、rule-${number}.json、${EXISTING_NAME} のどれかを読めない(${e.code ?? 'JSON の形でない'})。`, 'step 3-2、4-2、4-3 を終えてから、もう一度実行する。'); }
  const r = compare(source, doc, existing);
  try { fs.writeFileSync(sourceFile(tmp, number), JSON.stringify(r, null, 2) + '\n'); } catch (e) { return stop(2, `${sourceFile(tmp, number)} を書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify(r) + '\n');
  return r.状態 === '作り直さない' ? 3 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
