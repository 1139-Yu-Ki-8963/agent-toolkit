#!/usr/bin/env node
// 目的: このスキルのスクリプトが作る JSON の値を、references/ の形のファイルで、check-shape.mjs と同じ確かめ(Ajv)で確かめる部品。値を一時のファイルに書いて check-shape.mjs の run に渡し、外れた箇所を「<欄の場所>: <外れの内容>。直し方: <直し方>」の文の一覧にする。JSON をファイルに書く関数 writeShaped は、書いた直後のファイルを読み直して、同じ確かめをする。Ajv 一式が .tools/ にないときは、理由と次にすることを持つ止まる誤りを投げる
// 引数: なし(ほかのスクリプトが import して checkShape(<形の名前>, <値>) か writeShaped(<形の名前>, <書く先のパス>, <値>) を呼ぶ)。直接実行すると何もせず終了コード 0 で終わる
// 読むもの: writeShaped が書いたファイル、../references/<形の名前>.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: writeShaped の引数の、書く先のパスのファイル。環境変数 TMPDIR の下の一時のファイル(確かめたあとに消す)
// 終了コード: 0 は正常(部品として読み込まれたときは、呼び出し側のスクリプトが終了コードを決める)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LedgerError, isMain } from './ledger-db.mjs';
import { run } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 形の名前は「つながりの案」のように、.schema.json を除いたもの。合うときは空の配列、外れるときは外れの文の一覧を返す
export function checkShape(name, data) {
  const schemaPath = path.join(HERE, '..', 'references', `${name}.schema.json`);
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-guard-'));
  try {
    const file = path.join(dir, 'value.json');
    fs.writeFileSync(file, JSON.stringify(data));
    const r = run(schemaPath, file);
    // 終了コード 2 は、形のファイルか確かめる JSON を読めない、または Ajv を読めない。理由は check-shape.mjs の文をそのまま使う
    if (r.code === 2) throw new LedgerError(1, `形の確かめを行えない(${r.lines.join(' ')})`, 'step 1-2 からやり直して前提ツール(ajv、ajv-formats、ajv-keywords)を入れてから、もう一度実行する');
    return r.lines;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// 値を JSON のファイルに書き、書いた直後のファイルを読み直して、形のファイルで確かめる。合うときは空の配列、外れるときは外れの文の一覧を返す
export function writeShaped(name, file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
  return checkShape(name, JSON.parse(fs.readFileSync(file, 'utf8')));
}
if (isMain(import.meta.url)) process.exit(0);
