#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-design-md-draft.sql が出した検査の結果のうち、決まった直し方がある指摘を、DESIGN.md の下書きに当てて直す。直し方は、解決しない参照の行を消す(追加した部品だけ)、追加した部品の、色の比が 4.5:1 より小さい文字の色を、比が 4.5:1 以上になる色のトークンに替えるか、そうした色がないときは背景と文字の色の行を消す、既にあるトークンの値が変わったものを元の値に戻す、既にあるトークンと同じ値で追加した新しい名前を消して参照を既にある名前に直す。直し方が決まらない指摘(色の値が CSS の色でない、既にある行が消えた、決定の記録の決定が下書きにない)は、直さずに残りとして出す
// 引数: --tools "<ツールのフォルダのパス>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>"
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、検査の結果.json、直した箇所.json(あるときだけ)、<プロジェクトのフォルダ>/DESIGN.md(あるときだけ)と DESIGN.mdの決定の記録.json と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)、一時フォルダの JSON の形のファイル(検査の結果 と 直した箇所 の .schema.json)
// 書くもの: <一時フォルダのパス>/DESIGN.mdの下書き.md(直したとき)、直した箇所.json(直した箇所の一覧を追加して書く)。標準出力に JSON の 1 行({"直した": [{rule, path, 前, 後}], "残り": [指摘の 1 文]})。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は残りが 0 件。5 は残りが 1 件以上(AI が直すか、中止する)。1 は決定の記録か画面の見た目の現状調査結果.json の形かつながりが外れた。2 は呼び出しの誤りか、読めないか書けないか、一時フォルダの JSON が形に合わない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inputStop } from './find-inputs.mjs';
import { frontTokensOf, parseRecord } from './decision-record.mjs';
import { childKeys, getLeaf, removeKey, setLeaf, splitDocument } from './front-matter.mjs';
import { judgeValue } from '../../共通/scripts/shared/確かめる.mjs';
import { DRAFT_NAME, readTemp, RECORD_NAME, Stop, writeTemp } from './build-design-md.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

export const RESULT_NAME = '検査の結果.json';
export const FIXED_NAME = '直した箇所.json';
const MIN = 4.5;

// #RRGGBB か #RRGGBBAA の色を、赤、緑、青、透明度にする。ほかの書き方は null。
function parseHex(hex) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

function luminance(c) {
  const f = (v) => {
    const s = v / 255;
    // WCAG の相対輝度の式で、暗い値と明るい値を分けて直す。
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function ratio(x, y) {
  const a = luminance(x);
  const b = luminance(y);
  // WCAG の比の式で、明るい方と暗い方の輝度から比を出す。
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
// front matter の値は、引用符があってもなくても同じ値なので、外して比べる。
const unq = (v) => String(v ?? '').trim().replace(/^["']|["']$/g, '');

// 指摘を直すか、残りにするか、残りの文、終了コードは 決まり/まとめ.sql/残りにする色の比の見分け.sql が決める
const SHARED = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../共通/scripts/shared');
const judge = (facts) => judgeValue(path.relative(SHARED, path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/残りにする色の比の見分け.sql')), facts).判定;

// 検査の結果と下書きと既にある DESIGN.md の全文から、直せる指摘を直した下書きの全文と、直した箇所と、残りと、終了コードを返す。
export function fix(draftText, existingText, result, decidedNames = new Set()) {
  const { front, body } = splitDocument(draftText);
  const F = front ?? [];
  const fixed = [];
  const remaining = [];
  const existingComps = existingText ? new Set(childKeys(splitDocument(existingText).front ?? [], ['components'])) : new Set();
  const colors = () => frontTokensOf(['---', ...F, '---'].join('\n')).filter((t) => t.name.startsWith('colors.') && parseHex(t.value));
  // 色のトークンの参照は、指す先の色の値に置き換えてから、比を計算する。
  const hexOf = (v) => { const m = String(v).match(/^\{colors\.([^}]+)\}$/); return m ? colors().find((t) => t.name === `colors.${m[1]}`)?.value : v; };

  for (const f of result.errorFindings ?? []) {
    // 解決しない参照の名前は、Google の検査のパッケージの指摘の文にだけある。
    const ref = f.message?.match(/^Reference (\{[^}]+\}) does not resolve/)?.[1];
    // 部品の全体を指す場所だけを、部品の指摘として扱う。
    const comp = f.path?.match(/^components\.([^.]+)$/)?.[1];
    const prop = ref && comp ? childKeys(F, ['components', comp]).find((p) => getLeaf(F, ['components', comp, p]) === ref) : undefined;
    const d = judge({ 種: 'error', 規則: f.rule, 参照あり: !!ref, 部品あり: !!comp, 既存: existingComps.has(comp), 消す行あり: !!prop, 規則の字: String(f.rule ?? 'error'), 場所の字: String(f.path ?? ''), 文: String(f.message) });
    if (d.扱い === '直す') { removeKey(F, ['components', comp, prop]); fixed.push({ rule: 'broken-ref', path: `components.${comp}.${prop}`, 前: ref, 後: '行を消した', 古い行: [] }); } else remaining.push(d.残り);
  }

  for (const c of (result.contrast?.items ?? []).filter((x) => x.category === 'new')) {
    // 部品の全体を指す場所だけを、部品の指摘として扱う。
    const comp = c.path.match(/^components\.([^.]+)$/)?.[1];
    // 既にある部品の行は変えない。
    const existing = !!comp && existingComps.has(comp);
    const own = !!comp && !existing;
    const bgRaw = own ? getLeaf(F, ['components', comp, 'backgroundColor']) : undefined;
    const fgRaw = own ? getLeaf(F, ['components', comp, 'textColor']) : undefined;
    const bg = own ? parseHex(hexOf(bgRaw) ?? '') : null;
    const d = judge({ 種: 'contrast', 部品あり: !!comp, 既存: existing, 決めた: existing ? (result.decidedContrast ?? []).map((v) => (typeof v === 'string' ? v : null)) : [], 背景あり: !!bg, 文字あり: fgRaw !== undefined, 場所の字: c.path, 文: String(c.message) });
    if (d.扱い === '残り') remaining.push(d.残り);
    if (d.扱い !== '直す') continue;
    // 背景が色のトークンを指すときは、その名前から「colors.on-<名前>」を最初の候補にする。
    const bgName = String(bgRaw).match(/^\{colors\.([^}]+)\}$/)?.[1];
    const want = [bgName ? `colors.on-${bgName}` : null, 'colors.on-primary', 'colors.white', 'colors.black', 'colors.text'].filter(Boolean);
    const ok = colors().map((t) => ({ t, r: ratio(parseHex(t.value), bg) })).filter((x) => x.r >= MIN);
    // 決まった名前の色が足りないときは、比が最も大きい色を選ぶ。
    const pick = want.map((n) => ok.find((x) => x.t.name === n)).find(Boolean) ?? ok.sort((x, y) => y.r - x.r)[0];
    const old = [`textColor: ${getLeaf(F, ['components', comp, 'textColor'])}`];
    if (pick) {
      // 元の値が参照なら参照で、色の値なら色の値で書き、書き方を変えない。
      const after = /^\{/.test(unq(fgRaw)) ? `{${pick.t.name}}` : pick.t.value;
      setLeaf(F, ['components', comp, 'textColor'], after, true);
      fixed.push({ rule: 'contrast-ratio', path: `components.${comp}`, 前: `textColor ${fgRaw}`, 後: `textColor ${after}`, 古い行: old });
    } else {
      removeKey(F, ['components', comp, 'textColor']);
      removeKey(F, ['components', comp, 'backgroundColor']);
      fixed.push({ rule: 'contrast-ratio', path: `components.${comp}`, 前: `textColor ${fgRaw}、backgroundColor ${bgRaw}`, 後: '2 つの行を消した', 古い行: old });
    }
  }

  const old = existingText ? splitDocument(existingText).front ?? [] : [];
  for (const v of result.violations ?? []) {
    const p = v.path.split('.');
    const d = judge({ 種: 'violation', 種類: v.kind, 旧あり: getLeaf(old, p) !== undefined, 決めた: decidedNames.has(v.path), 同じ値の名前あり: !!v.existing, 種類の字: String(v.kind), 場所の字: v.path });
    if (d.扱い === '戻す') {
      const before = getLeaf(F, p);
      setLeaf(F, p, getLeaf(old, p), true);
      fixed.push({ rule: v.kind, path: v.path, 前: before, 後: getLeaf(old, p), 古い行: [] });
    } else if (d.扱い === 'まとめる') {
      const was = getLeaf(F, p);
      removeKey(F, p);
      for (const c of childKeys(F, ['components'])) for (const prop of childKeys(F, ['components', c])) if (getLeaf(F, ['components', c, prop]) === `{${v.path}}`) setLeaf(F, ['components', c, prop], `{${v.existing}}`, true);
      fixed.push({ rule: v.kind, path: v.path, 前: was, 後: `${v.existing} を指す`, 古い行: [] });
    } else remaining.push(d.残り);
  }
  const end = judge({ 種: '終わり', 残り: remaining, missing: [...(result.missing ?? [])].map((m) => ({ 行: String(m.line), 文: String(m.text) })), unreflected: [...(result.unreflected ?? [])].map(String) });
  // 直す前と同じく、末尾の改行を 1 つにする。
  const text = [['---', ...F, '---'].join('\n'), ...body].join('\n').replace(/\n*$/, '\n');
  return { text, fixed, remaining: end.残り, 終了: end.終了 };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  const a = {};
  // 引数は「--名前 値」の組なので、名前から「--」を除いた語で引く。
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (!a.tools || !a.tmp || !a.project) return stop(2, '--tools、--tmp、--project がそろっていない。', 'node "<SKILL.md があるフォルダ>/scripts/fix-draft.mjs" --tools "<ツールのフォルダ>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const draftPath = path.join(a.tmp, DRAFT_NAME);
  const draft = read(draftPath);
  if (draft === null) return stop(2, `${draftPath} がない。`, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。');
  let result;
  try { result = readTemp('検査の結果', path.join(a.tmp, RESULT_NAME)); } catch (e) { if (e instanceof Stop) return stop(2, e.reason, e.next); throw e; }
  const record = read(path.join(a.project, RECORD_NAME));
  // 読む直前に、決定の記録と画面の見た目の現状調査結果の形とつながりを、共通の確かめのスクリプトで確かめる。
  const bad = record === null ? null : inputStop(a.project);
  if (bad) return stop(1, bad.reason, bad.next);
  const decided = new Set(record ? parseRecord(record).values.map((v) => v.token) : []);
  const r = fix(draft, read(path.join(a.project, 'DESIGN.md')), result, decided);
  try {
    if (r.fixed.length) {
      fs.writeFileSync(draftPath, r.text);
      const logPath = path.join(a.tmp, FIXED_NAME);
      const log = fs.existsSync(logPath) ? readTemp('直した箇所', logPath) : [];
      writeTemp('直した箇所', logPath, [...log, ...r.fixed]);
    }
  } catch (e) { if (e instanceof Stop) return stop(2, e.reason, e.next); return stop(2, `一時フォルダに書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify({ 直した: r.fixed, 残り: r.remaining }) + '\n');
  return r.終了;
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
