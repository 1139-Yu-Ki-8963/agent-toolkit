#!/usr/bin/env node
// 目的: 終わり方が「修正まで」のときに、直し、写真の確かめ、調べ直しの結果を 1 つにまとめた最終報告を作る。どの基準のチェックのスキルも、同じ形の報告を出す
// 引数: "<最終報告の記入のパス>"
// 読むもの: <最終報告の記入のパス>(形は references/最終報告の記入.schema.json)。部品の check-shape.mjs(子のプロセスで実行する)
// 書くもの: なし(標準出力に最終報告の行)
// 終了コード: 0 は表示を出した。1 は記入が形に合わないか、同じ番号が 2 つの欄にある。2 は引数の誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const stop = (code, reason, next) => { console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`); process.exit(code); };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file || process.argv.length !== 3) stop(2, 'show-final-report.mjs の引数が、最終報告の記入のパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/show-final-report.mjs" "<最終報告の記入のパス>" の形で、もう一度実行する。');
if (!fs.existsSync(file)) stop(2, `${file} がない。`, '最終報告の記入を書いてから、もう一度実行する。');
const shape = spawnSync(process.execPath, [path.join(HERE, 'check-shape.mjs'), path.join(HERE, '..', 'references', '最終報告の記入.schema.json'), file], { encoding: 'utf8' });
if (shape.status !== 0) { process.stderr.write(shape.stdout + shape.stderr); stop(shape.status === 1 ? 1 : 2, '最終報告の記入が形に合わない。', '上の行の欄を直してから、もう一度実行する。'); }
const v = JSON.parse(fs.readFileSync(file, 'utf8'));
// 同じ指摘を、直したとも残ったとも読める報告にしないため
const numbers = [...v.直した指摘, ...v.残った指摘, ...v.人が決める件].map((x) => x.番号);
const twice = numbers.filter((n, i) => numbers.indexOf(n) !== i);
if (twice.length) stop(1, `番号 ${twice.join('、')} が、直した指摘、残った指摘、人が決める件の 2 つ以上にある。`, '1 つの番号を 1 つの欄だけに書いてから、もう一度実行する。');
const section = (title, rows, line) => [`${title}: ${rows.length ? `${rows.length} 件` : 'なし'}`, ...rows.map((x) => `- ${line(x)}`)];
console.log([
  '**修正の最終報告**',
  `調べた基準: ${v.調べた基準}`,
  ...section('直した指摘', v.直した指摘, (x) => `${x.番号}. ${x.題}(調べ直しの結果: ${x.調べ直しの結果})`),
  ...section('残った指摘', v.残った指摘, (x) => `${x.番号}. ${x.題}。理由: ${x.理由}`),
  ...section('調べ直しで新しく出た指摘', v.新しく出た指摘, (x) => `${x.番号}. ${x.題}。理由: ${x.理由}`),
  ...section('人が決める件', v.人が決める件, (x) => `${x.番号}. ${x.題}。理由: ${x.理由}`),
  ...section('写真で確かめていない画面', v.写真で確かめていない画面, (x) => `${x.画面}。理由: ${x.理由}`),
  ...section('調べていない基準', v.調べていない基準, (x) => `${x.基準}。続けて調べるときの頼み方: ${x.頼み方}`),
  ...section('レポート', v.レポート, (x) => `${x.名前}: ${x.パス}`),
].join('\n'));
