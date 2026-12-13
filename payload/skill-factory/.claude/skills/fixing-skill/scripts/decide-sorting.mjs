#!/usr/bin/env node
// 目的: 判定の記録の直す対象のケースを、リファレンスの章「判定の記録の仕分けの基準」の節「判定できないのケース」と節「2 体の判定から仕分けの結果を決める」のとおりに仕分け、ケースの番号の小さい順に、ケースの番号、合否、種類、添える値を 2 体の判定の結果.json に書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/出どころの内容.json、合否が「不合格」のケースがあるときは <一時フォルダのパス>/仕分けの判定者の返り値-1.md と仕分けの判定者の返り値-2.md
// 書くもの: <一時フォルダのパス>/2 体の判定の結果.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(返り値が決めた形と違う、一時フォルダのファイルを読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, firstTable } from './read-markdown.mjs';

export const KINDS = ['判定の材料の不足', 'テストの期待の誤り', '規約か雛形が原因', '実行者の揺れ', 'スキルの誤り'];

// 返り値の表を、ケースの番号から {種類, 添える値} への対応にする。形が違うときは null
export function readReturn(text, numbers) {
  const t = firstTable(String(text).split(/\r?\n/));
  if (!t || !['ケースの番号', '種類', '添える値'].every((h) => t.head.includes(h))) return null;
  const map = new Map();
  for (const r of t.rows) {
    if (!KINDS.includes(r['種類']) || map.has(r['ケースの番号'])) return null;
    map.set(r['ケースの番号'], { 種類: r['種類'], 添える値: r['添える値'] });
  }
  return numbers.every((n) => map.has(n)) ? map : null;
}

// 筋書きが指す step の番号(リファレンスの文なら章の名前)と、変わる動きの番号
const target = (v) => { const s = /step (\d+-\d+)/.exec(v); if (s) return `step ${s[1]}`; const c = /章「([^」]+)」/.exec(v); return c ? `章 ${c[1]}` : ''; };
const motion = (v) => (/変わる動き:\s*(\d+)/.exec(v) ?? [])[1] ?? '';
// 根拠の文が指す step の番号の並び。番号がないときは、文そのもの
const roots = (v) => { const m = [...String(v).matchAll(/step (\d+-\d+)/g)].map((x) => x[1]); return m.length > 0 ? [...new Set(m)].sort().join('、') : String(v).trim(); };

// 前の判定の記録で、同じケースが同じ根拠で不合格だったか
export const sameRootBefore = (c) => c.前の判定の記録の同じケース !== 'なし' && c.前の判定の記録の同じケース.合否 === '不合格' && roots(c.前の判定の記録の同じケース.根拠か未実施の理由) === roots(c.根拠か未実施の理由);

export function decide(c, a, b) {
  if (a.種類 === b.種類) {
    if (a.種類 === 'スキルの誤り' && (target(a.添える値) !== target(b.添える値) || motion(a.添える値) !== motion(b.添える値))) return { 種類: '実行者の揺れ', 添える値: 'なし' };
    return { 種類: a.種類, 添える値: a.添える値 };
  }
  const skill = a.種類 === 'スキルの誤り' ? a : b.種類 === 'スキルの誤り' ? b : null;
  if (skill && sameRootBefore(c)) return { 種類: 'スキルの誤り', 添える値: skill.添える値 };
  return { 種類: '実行者の揺れ', 添える値: 'なし' };
}

function main(argv) {
  const [tmp] = argv;
  if (!tmp) {
    process.stderr.write('呼び出しの誤り: node scripts/decide-sorting.mjs "<一時フォルダのパス>" の形で実行してください。\n');
    return 2;
  }
  let src;
  try { src = JSON.parse(fs.readFileSync(path.join(tmp, '出どころの内容.json'), 'utf8')); } catch { stop(1, `${path.join(tmp, '出どころの内容.json')} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); }
  const cases = src.直す対象のケース ?? [];
  const failed = cases.filter((c) => c.合否 === '不合格').map((c) => c.ケースの番号);
  const returns = [];
  if (failed.length > 0) {
    for (const n of [1, 2]) {
      const p = path.join(tmp, `仕分けの判定者の返り値-${n}.md`);
      let text = '';
      try { text = fs.readFileSync(p, 'utf8'); } catch { stop(1, `判定者の返り値が決めた形と違う(${p} を読めない)。`, 'もう一度実行する。'); }
      const map = readReturn(text, failed);
      if (!map) stop(1, `判定者の返り値が決めた形と違う(${text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '空の返り値'})。`, 'もう一度実行する。');
      returns.push(map);
    }
  }
  const out = cases.map((c) => {
    if (c.合否 === '判定できない') {
      const expect = c.テストケース?.期待する結果 ?? '';
      return { ケースの番号: c.ケースの番号, 合否: c.合否, 種類: 'テストの期待の誤り', 添える値: `2 体の判定が一致しない(1 回目: ${c['1 回目']}、2 回目: ${c['2 回目']})。期待の文「${expect}」が 2 つに読める` };
    }
    const d = decide(c, returns[0].get(c.ケースの番号), returns[1].get(c.ケースの番号));
    return { ケースの番号: c.ケースの番号, 合否: c.合否, ...d };
  }).sort((x, y) => Number(x.ケースの番号) - Number(y.ケースの番号) || String(x.ケースの番号).localeCompare(String(y.ケースの番号)));
  fs.writeFileSync(path.join(tmp, '2 体の判定の結果.json'), JSON.stringify({ ケース: out }, null, 2) + '\n');
  process.stdout.write(`仕分けたケース: ${out.length} 件\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
