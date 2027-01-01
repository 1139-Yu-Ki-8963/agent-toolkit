#!/usr/bin/env node
// 目的: リファレンス スキルの修正の決まり.md の「仕分けの指示文」か「戻す直しの指示文」の章の「指示」のコードブロックの空欄を、一時フォルダの値で埋め、その後ろに、章が続けると決めた節と章の全文と「サブエージェントが返す書式」のコードブロックを続けた委任の指示文を書く
// 引数: sort "<一時フォルダのパス>" "<対象のスキルのフォルダ>"(仕分けの指示文)か、revert "<一時フォルダのパス>" "<対象のスキルのフォルダ>"(戻す直しの判定の指示文)
// 読むもの: このスクリプトの 1 つ上のフォルダの references/スキルの修正の決まり.md。sort は <一時フォルダのパス>/出どころの内容.json。revert は <一時フォルダのパス>/差分の分け方.json、承認した直しの記録.json、仕分けの結果.json
// 書くもの: sort は <一時フォルダのパス>/仕分けの指示文.md、revert は <一時フォルダのパス>/戻す直しの判定の指示文.md。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。3 は渡すものが 0 件(sort は合否が「不合格」のケース、revert は判定する差分)で、書かなかった。1 は中止(リファレンスか一時フォルダのファイルを読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stop, markOutside, splitChapters, section } from './read-markdown.mjs';
import { diffNote, wordingDiff } from './wording-diff.mjs';

const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'スキルの修正の決まり.md');

// 章の中のコードブロックの中身を、出てくる順に返す
export function codeBlocks(lines) {
  const out = [];
  let cur = null;
  let inside = false;
  for (const { line, outside } of markOutside(lines.join('\n'))) {
    if (!outside && !inside) { inside = true; cur = []; continue; }
    if (outside && inside) { inside = false; out.push(cur.slice(0, -1).join('\n')); cur = null; }
    if (inside) cur.push(line);
  }
  if (inside && cur) out.push(cur.join('\n'));
  return out;
}

const readJson = (tmp, name) => {
  const p = path.join(tmp, name);
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(1, `${p} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); }
};
const one = (v) => (typeof v === 'string' ? v.replace(/\r?\n/g, '\\n') : JSON.stringify(v));
const indent = (lines) => lines.map((l) => `   ${l}`).join('\n');
// 文の中の空欄「<名前>」を、すべて値で置き換える
const fill = (text, name, value) => text.split(`<${name}>`).join(value);

export function sortPrompt(ref, tmp, target) {
  const src = readJson(tmp, '出どころの内容.json');
  const cases = (src.直す対象のケース ?? []).filter((c) => c.合否 === '不合格');
  if (cases.length === 0) return null;
  const ch = ref.get('仕分けの指示文');
  const [order, form] = codeBlocks(ch);
  const material = cases.map((c) => {
    const t = c.テストケース ?? {};
    const before = c.前の判定の記録の同じケース === 'なし' ? 'なし' : `${c.前の判定の記録の同じケース.合否}、${c.前の判定の記録の同じケース.根拠か未実施の理由}`;
    return `- ケースの番号: ${one(c.ケースの番号)} / phase: ${one(t.phase ?? '')} / 対象の番号: ${one(t.対象の番号 ?? '')} / 前提の状況: ${one(t.前提の状況 ?? '')} / 依頼の文: ${one(t.依頼の文 ?? '')} / 回答: ${one(t.回答 ?? '')} / 実行の回数: ${one(t.実行の回数 ?? '')} / 期待する結果: ${one(t.期待する結果 ?? '')} / 期待の根拠: ${one(t.期待の根拠 ?? '')} / 根拠か未実施の理由: ${one(c.根拠か未実施の理由)} / シナリオの番号: ${c.シナリオの番号.join('、')} / 実行の記録のパス: ${c.実行の記録のパス.join('、')} / 前の判定の記録の同じケースの合否と根拠か未実施の理由: ${one(before)}`;
  });
  let text = fill(order, 'テスト対象のスキルのフォルダ', target);
  text = text.replace(/^ *<不合格のケースの材料>$/m, () => indent(material));
  const failed = section(ref.get('判定の記録の仕分けの基準'), '不合格のケース');
  return [text, '', failed.join('\n').trim(), '', ref.get('動きの変更の基準').join('\n').trim(), '', 'サブエージェントが返す書式:', '', '```text', form, '```', ''].join('\n');
}

export function revertPrompt(ref, tmp, target) {
  const diff = readJson(tmp, '差分の分け方.json');
  if ((diff.判定する差分の一覧 ?? []).length === 0) return null;
  const fixes = readJson(tmp, '承認した直しの記録.json').直し ?? [];
  const sorted = readJson(tmp, '仕分けの結果.json').指摘 ?? [];
  const reasonOf = (no) => sorted.find((s) => String(s.番号) === String(no)) ?? {};
  const ch = ref.get('戻す直しの指示文');
  const [order, form] = codeBlocks(ch);
  const fixLines = fixes.map((f) => {
    const s = reasonOf(f.指摘の番号);
    return `- 指摘の番号: ${f.指摘の番号} / 直す理由: ${one(s.直す理由 ?? 'なし')} / 変わる動き: ${one(s.変わる動き ?? 'なし')} / ファイルのパス: ${f.ファイル} / 前の文: ${JSON.stringify(f.前の文)} / 後の文: ${JSON.stringify(f.後の文)}`;
  });
  // 変わる動きも step の変更もない直し(言い回しだけの直し)は、数字、「必ず」、否定などが変わった差分に、その違いを添える。違いがないときと、動きを変える直しには、何も添えない
  const wording = (d) => {
    const f = fixes[d.直しの番号];
    if (!f || (reasonOf(f.指摘の番号).変わる動き ?? 'なし') !== 'なし' || (f['step の変更'] ?? 'なし') !== 'なし') return '';
    const found = wordingDiff(f.前の文, f.後の文);
    return found.length > 0 ? ` / 言い回しの検査で見つけた違い: ${diffNote(found)}` : '';
  };
  const diffLines = diff.判定する差分の一覧.map((d) => `- 差分の番号: ${d.番号} / ファイルのパス: ${d.ファイル} / 消えた行: ${JSON.stringify(d.消えた行.map((l) => `- ${l}`))} / 追加した行: ${JSON.stringify(d.追加した行.map((l) => `+ ${l}`))}${wording(d)}`);
  let text = fill(order, '直す前の写しのフォルダのパス', path.join(tmp, '直す前の写し'));
  text = fill(text, '対象のスキルのフォルダ', target);
  text = text.replace(/^ *<承認した直しの記録>$/m, () => indent(fixLines));
  text = text.replace(/^ *<判定する差分の一覧>$/m, () => indent(diffLines));
  return [text, '', ref.get('動きの変更の基準').join('\n').trim(), '', 'サブエージェントが返す書式:', '', '```text', form, '```', ''].join('\n');
}

function main(argv) {
  const [kind, tmp, target] = argv;
  if (!['sort', 'revert'].includes(kind) || !tmp || !target) {
    process.stderr.write('呼び出しの誤り: node scripts/make-prompt.mjs sort|revert "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  let refText;
  try { refText = fs.readFileSync(REF, 'utf8'); } catch { stop(1, `${REF} を読めない。`, 'スキルのフォルダにこのファイルがあるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。'); }
  const ref = splitChapters(refText);
  const text = kind === 'sort' ? sortPrompt(ref, tmp, target) : revertPrompt(ref, tmp, target);
  if (text === null) { process.stdout.write('渡すものが 0 件なので、指示文を書かなかった。\n'); return 3; }
  const out = path.join(tmp, kind === 'sort' ? '仕分けの指示文.md' : '戻す直しの判定の指示文.md');
  fs.writeFileSync(out, text);
  process.stdout.write(`書いた: ${out}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
