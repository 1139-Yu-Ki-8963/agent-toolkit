#!/usr/bin/env node
// 目的: 出力先のフォルダと工程から、テストケースの JSON と HTML を書くフォルダを 1 つに決める。単体は出力先そのもの、結合と総合は <出力先>/<業務の名前>(シナリオの JSON の欄「入力の定義」の「業務の名前」)
// 引数: "<出力先のフォルダ>" "<工程(単体、結合、総合)>" ["<シナリオの JSON のパス>"(結合と総合で必須)]
// 読むもの: 引数のシナリオの JSON(結合と総合だけ)
// 書くもの: なし(標準出力に、決めたフォルダのパスを 1 行で出す。相対の出力先は相対のまま出す)
// 終了コード: 0 は決めた。1 はシナリオの JSON を読めないか、業務の名前がないか、シナリオの JSON が決めたフォルダにない。2 は引数の誤り(1 と 2 は、標準エラーに「理由:」と「ユーザーが次にすること:」の行)
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [out, stage, scenario, ...rest] = process.argv.slice(2);
const combined = stage === '結合' || stage === '総合';
if (!out || !(combined || stage === '単体') || rest.length || (combined && !scenario)) die(2, '引数が、node decide-output-folder.mjs <出力先のフォルダ> <工程> [<シナリオの JSON のパス>] の形でない', '引数をこの形にそろえて、もう一度実行する');

if (!combined) {
  process.stdout.write(path.normalize(out).replace(/(?<=.)[/\\]+$/, '') + '\n');
  process.exit(0);
}
let business;
try { business = JSON.parse(fs.readFileSync(scenario, 'utf8'))?.['入力の定義']?.['業務の名前']; } catch (e) { die(1, `${scenario} を JSON として読めない(${e.code || e.message})`, 'シナリオの JSON のパスを確かめてから、もう一度頼む'); }
if (typeof business !== 'string' || business.trim() === '') die(1, `${scenario} に、欄「入力の定義」の「業務の名前」がない(古い版で作ったシナリオの JSON)`, 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度頼む');
if (/[/\\]/.test(business) || business === '.' || business === '..') die(1, `業務の名前「${business}」は、フォルダの名前にできない`, '入力の定義の業務の名前を直し、シナリオを作り直してから、もう一度頼む');
const folder = path.join(out, business);
// macOS は、同じ名前を NFC と NFD の 2 通りで返すことがあるので、実体のパスを NFC にそろえて比べる
const real = (p) => { try { return fs.realpathSync(p).normalize('NFC'); } catch { return path.resolve(p).normalize('NFC'); } };
if (real(folder) !== real(path.dirname(path.resolve(scenario)))) die(1, `シナリオの JSON ${scenario} が、出力先の下の業務の名前のフォルダ ${folder} にない`, '出力先のフォルダに、シナリオを作ったときの出力先(業務の名前のフォルダの 1 つ上のフォルダ)を指定して、もう一度頼む');
process.stdout.write(folder + '\n');
