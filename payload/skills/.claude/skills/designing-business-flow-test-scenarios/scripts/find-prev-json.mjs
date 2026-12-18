#!/usr/bin/env node
// 目的: 出力先のフォルダの直下に、前の回のシナリオの JSON(シナリオ-<工程>.json)があるかを探し、あれば形が決まりに合うかを確かめる。
// 引数: "<出力先のフォルダ>" "<工程(結合か総合)>"
// 読むもの: <出力先のフォルダ>/シナリオ-<工程>.json、check-scenarios-json.js
// 書くもの: なし(標準出力に、前の回の JSON のパスか「なし」を 1 行出す)
// 終了コード: 0 は、ないか、あって形が合う。1 は、あって形が合わないか読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { validate } = require(path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-scenarios-json.js'));
const [dir, stage] = process.argv.slice(2);
if (process.argv.length !== 4 || !dir || !['結合', '総合'].includes(stage)) {
  process.stderr.write('理由: 引数が、node find-prev-json.mjs <出力先のフォルダ> <結合か総合> の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
  process.exit(2);
}
const file = path.join(dir, `シナリオ-${stage}.json`);
if (!fs.existsSync(file)) { process.stdout.write('なし\n'); process.exit(0); }
let errors;
try { errors = validate(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { errors = [`JSON として読めない(${e.code || e.message})`]; }
if (errors.length > 0) {
  process.stderr.write(`理由: 前の回の JSON ${file} の形が決まりと違う(${errors[0]})\nユーザーが次にすること: 前の回の JSON を別のフォルダへ移すか名前を変えてから、もう一度頼む\n`);
  process.exit(1);
}
process.stdout.write(`${file}\n`);
