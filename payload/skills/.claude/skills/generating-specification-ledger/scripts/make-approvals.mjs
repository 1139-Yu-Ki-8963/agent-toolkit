#!/usr/bin/env node
// 目的: 人の答えの文(組ごとのファイル)を 1 字も変えずに読み、候補ごとの答え(承認、承認しない、今は決めない)を承認の結果の JSON にする。書かなかった候補は今は決めないにする
// 引数: "<一時フォルダ>" "<決めた人の名前>" [--日 <YYYY-MM-DD>]
// 読むもの: <一時フォルダ>/聞いた組の一覧.json、<一時フォルダ>/使う人の答えの文-<組の番号>.txt
// 書くもの: <一時フォルダ>/承認の結果.json
// 終了コード: 0 は書いた。5 は答えの文が読めないか、聞いていない候補の番号がある(聞き直す)。1 は入力の JSON が形に外れる。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { checkShape, fail, readJson, today, writeJson } from './ledger-lib.mjs';

const args = process.argv.slice(2);
let day = today();
const pos = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--日') { day = args[++i] ?? ''; if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) fail('--日 の値が YYYY-MM-DD でない', '--日 2026-12-18 の形で渡す', 2); } else pos.push(args[i]); }
if (pos.length !== 2) fail('引数が合わない', 'node "<SKILL.md があるフォルダ>/scripts/make-approvals.mjs" "<一時フォルダ>" "<決めた人の名前>" の形で実行する', 2);
const [tmp, defaultName] = pos;
checkShape('聞いた組の一覧', path.join(tmp, '聞いた組の一覧.json'));
const groups = readJson(path.join(tmp, '聞いた組の一覧.json')).聞いた組;
const answers = new Map();
let name = defaultName;
const badLines = [];
for (const g of groups) {
  const p = path.join(tmp, `使う人の答えの文-${g.組の番号}.txt`);
  if (!fs.existsSync(p)) continue;
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const own = new Set(g.候補の番号);
  for (const l of lines) {
    let m;
    if (l === 'すべて承認') own.forEach((n) => answers.set(n, '承認'));
    else if (l === 'すべて今は決めない') own.forEach((n) => answers.set(n, '今は決めない'));
    else if ((m = /^決めた人[:：]\s*(.+)$/.exec(l))) name = m[1];
    // 「承認しない」を「承認」より先に並べる。逆に並べると、「承認しない」の先頭の「承認」に当たってしまう
    else if ((m = /^候補-([0-9]+)[:：]\s*(承認しない|承認|今は決めない)$/.exec(l))) { if (own.has(Number(m[1]))) answers.set(Number(m[1]), m[2]); else badLines.push(`${l}(この組で聞いていない候補の番号)`); } else badLines.push(`${l}(読めない行)`);
  }
}
// 聞き直しになる行を、実行者が人に伝えられるよう、標準エラーに出してから終了コード 5 で終わる
if (badLines.length) {
  console.error(`理由: 答えの文に読めない行か、聞いていない候補の番号がある(${badLines.join(' / ')})`);
  console.error('ユーザーが次にすること: 答えを「候補-<番号>: 承認」「候補-<番号>: 承認しない」「候補-<番号>: 今は決めない」の形で書き直す');
  process.exit(5);
}
const 結果 = groups.flatMap((g) => g.候補の番号).sort((a, b) => a - b).map((n) => ({ 候補の番号: n, 答え: answers.get(n) ?? '今は決めない' }));
writeJson(path.join(tmp, '承認の結果.json'), { 版: '1', 決めた人: name, 決めた日: day, 結果 });
checkShape('承認の結果', path.join(tmp, '承認の結果.json'));
