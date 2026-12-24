#!/usr/bin/env node
// 目的: 値と、plan-lint.mjs の結果と、規則の仕分けと、settings.json の登録の結果と、hook の確かめの結果から、チャットに出す報告の文を作る。コードで確かめられない規則は、確かめる場所ごとに 1 行にまとめる
// 引数: "<値と規則の JSON>" "<lint の計画の JSON>" "<規則の仕分け結果の JSON か、なしを表す - >" "<登録結果の JSON>" "<確かめ結果の JSON>"
// 読むもの: 引数の JSON、references/ の形のファイル(値、lintの計画、規則の仕分け結果、登録結果、確かめ結果)
// 書くもの: なし(標準出力に報告の文)
// 終了コード: 0 は作った。1 は入力の JSON を読めないか、形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

export function makeReport(tokens, plan, mapping, register, verify) {
  const lines = [];
  const copied = mapping ? mapping.規則.filter((r) => r.答え === 'はい') : [];
  const notCopied = [];
  const byPlace = new Map();
  let notCopiedCount = 0;
  for (const r of tokens.規則) {
    if (!r.候補) {
      notCopiedCount++;
      if (!byPlace.has(r.確かめる場所)) { byPlace.set(r.確かめる場所, { 場所: r.確かめる場所, 番号: [] }); notCopied.push(byPlace.get(r.確かめる場所)); }
      byPlace.get(r.確かめる場所).番号.push(r.番号);
      continue;
    }
    const m = mapping && mapping.規則.find((x) => x.規則の番号 === r.番号);
    if (!m || m.答え !== 'はい') { notCopiedCount++; notCopied.push(`${r.番号}(${m ? `答え: ${m.答え}。${m.根拠}` : '規則の仕分け結果がない'})`); }
  }
  const ok = verify.確かめた.filter((c) => c.合否 === '合格').length;
  lines.push('DESIGN.md の値を lint に写し、PostToolUse hook に登録しました。');
  lines.push(`写した規則: ${copied.length} 件`);
  for (const r of copied) lines.push(`- ${r.規則の番号} → ${r.写し先}`);
  lines.push(`写せなかった規則: ${notCopiedCount} 件`);
  // 候補の規則の理由は 1 件ずつ違い、先に読む中身なので、確かめる場所ごとにまとめた行より前に出す
  notCopied.sort((a, b) => (typeof a === 'string' ? 0 : 1) - (typeof b === 'string' ? 0 : 1));
  for (const n of notCopied) lines.push(typeof n === 'string' ? `- ${n}` : `- ${n.番号.join('、')}(確かめる場所が「${n.場所}」で、コードでは確かめられない)`);
  const groups = Object.entries(tokens.トークン).filter(([, v]) => Object.keys(v).length).map(([k]) => k);
  lines.push(`トークンの値から写した対象: ${groups.length ? groups.join('、') : 'なし'}`);
  lines.push(`使う lint: ${plan.ツール.length ? plan.ツール.map((t) => `${t.名前}(${t.種類.join('、')})`).join('、') : 'なし'}`);
  lines.push(`対応外の種類: ${plan.対応外.length ? plan.対応外.map((x) => `${x.種類}(${x.理由})`).join('、') : 'なし'}`);
  lines.push(`入れたパッケージ: ${plan.入れるパッケージ.length ? plan.入れるパッケージ.map((p) => `${p.名前}@${p.版}`).join('、') : 'なし'}`);
  lines.push(`すでにあったパッケージ(確かめた版と違う可能性がある): ${plan.すでにあるパッケージ.length ? plan.すでにあるパッケージ.map((p) => `${p.名前} ${p.版の指定}(確かめた版 ${p.確かめた版})`).join('、') : 'なし'}`);
  lines.push(`.claude/settings.json: ${register.変更 ? '登録を追加した' : '同じ登録が既にあり、変更なし'}`);
  lines.push(`hook の確かめ: ${verify.確かめた.length} 件中 ${ok} 件が期待の終了コード`);
  if (verify.構文の誤りのファイル && verify.構文の誤りのファイル.length) lines.push(`構文の誤りで検査できないファイル: ${verify.構文の誤りのファイル.length}(${verify.構文の誤りのファイル.map((x) => `${x.ファイル}:${x.行}`).join('、')})`);
  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  if (args.length < 5) stop(2, '引数が 5 つない', '値、lint の計画、規則の仕分け結果(なければ -)、登録結果、確かめ結果の JSON を渡す');
  const [t, p, m, r, v] = args;
  console.log(makeReport(readJson('値', t), readJson('lintの計画', p), m === '-' ? null : readJson('規則の仕分け結果', m), readJson('登録結果', r), readJson('確かめ結果', v)));
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '理由の行の誤りを確かめてから、もう一度実行する');
