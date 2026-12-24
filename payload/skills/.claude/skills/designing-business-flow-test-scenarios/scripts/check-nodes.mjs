#!/usr/bin/env node
// 目的: 承認のノードの表で、「許可」の操作、差戻し先、分かれる条件のすべてに、業務の資料との照らし合わせの行があり、「無い」と「食い違い」の行に指摘があることを確かめる。
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/承認のノードの表.json、指摘.json(なくてもよい)
// 書くもの: なし(外れを標準エラーに 1 件 1 行で出す)
// 終了コード: 0 は合う。1 は外れがあるか、ファイルを読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir] = process.argv.slice(2);
if (process.argv.length !== 3 || !dir) die(2, '引数が、node check-nodes.mjs <一時フォルダのパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { return die(1, `${name} を JSON として読めない(${e.code || e.message})`, 'ファイルを書いてから、もう一度実行する'); } };
const table = read('承認のノードの表.json');
const findings = fs.existsSync(path.join(dir, '指摘.json')) ? read('指摘.json')['指摘'] || [] : [];
const keys = new Set(findings.map((f) => f['key']));

const errors = [];
const err = (where, what, fix) => errors.push(`${where}: ${what}。直し方: ${fix}`);
const blank = (v) => typeof v !== 'string' || v.trim() === '';
const nodes = Array.isArray(table['ノード']) ? table['ノード'] : [];
const matches = Array.isArray(table['照らし合わせ']) ? table['照らし合わせ'] : [];
const has = (node, target) => matches.some((m) => m['ノード'] === node && m['対象'] === target);
for (const n of nodes) {
  const where = `ノード「${n['ノード']}」`;
  for (const k of ['ノード', '順の位置', '分かれる条件', '差戻し先', '根拠']) if (blank(n[k])) err(where, `欄 ${k} が空`, '値がないときは「—」を書く');
  for (const k of ['引戻し', '取止め', '否認', '保留', '代理']) {
    if (!['許可', '不許可', '—'].includes(n[k])) err(where, `欄 ${k} が「許可」「不許可」「—」のどれでもない`, '3 つのどれかにする');
    else if (n[k] === '許可' && !has(n['ノード'], k)) err(where, `「許可」の ${k} の照らし合わせがない`, `照らし合わせに、対象「${k}」の行を書く`);
  }
  for (const k of ['差戻し先', '分かれる条件']) if (!blank(n[k]) && n[k] !== '—' && !has(n['ノード'], k)) err(where, `${k}の照らし合わせがない`, `照らし合わせに、対象「${k}」の行を書く`);
}
for (const m of matches) {
  const where = `照らし合わせ「${m['ノード']}」の ${m['対象']}`;
  if (!['ある', '無い', '食い違い'].includes(m['業務の資料'])) err(where, '欄 業務の資料 が「ある」「無い」「食い違い」のどれでもない', '3 つのどれかにする');
  else if (m['業務の資料'] !== 'ある' && !keys.has(m['指摘'])) err(where, `「${m['業務の資料']}」なのに指摘がない`, '指摘.json に指摘を書き、欄 指摘 にその key を書く');
}
if (errors.length > 0) { process.stderr.write(errors.join('\n') + '\n'); process.exit(1); }
process.stdout.write(`承認のノードの表の確かめに合った(${nodes.length} 件)。\n`);
