#!/usr/bin/env node
// 目的: run-checks.mjs が出した検査の結果のうち、決まった直し方がある指摘を、DESIGN.md の下書きに当てて直す。直し方は、解決しない参照の行を消す(追加した部品だけ)、追加した部品の、色の比が 4.5:1 より小さい文字の色を、比が 4.5:1 以上になる色のトークンに替えるか、そうした色がないときは背景と文字の色の行を消す、既にあるトークンの値が変わったものを元の値に戻す、既にあるトークンと同じ値で追加した新しい名前を消して参照を既にある名前に直す。直し方が決まらない指摘(色の値が CSS の色でない、既にある行が消えた、決定の記録の決定が下書きにない)は、直さずに残りとして出す
// 引数: --tools "<ツールのフォルダのパス>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>"
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、検査の結果.json、直した箇所.json(あるときだけ)、<プロジェクトのフォルダ>/DESIGN.md(あるときだけ)と DESIGN.mdの決定の記録.json と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)、一時フォルダの JSON の形のファイル(検査の結果 と 直した箇所 の .schema.json)
// 書くもの: <一時フォルダのパス>/DESIGN.mdの下書き.md(直したとき)、直した箇所.json(直した箇所の一覧を追加して書く)。標準出力に JSON の 1 行({"直した": [{rule, path, 前, 後}], "残り": [指摘の 1 文]})。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は残りが 0 件。5 は残りが 1 件以上(AI が直すか、中止する)。1 は決定の記録か画面の見た目の現状調査結果.json の形かつながりが外れた。2 は呼び出しの誤りか、読めないか書けないか、一時フォルダの JSON が形に合わない
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inputStop } from './check-inputs.mjs';
import { frontTokensOf, parseRecord } from './decision-record.mjs';
import { readTemp, RETRY, TempError, writeTemp } from './temp-json.mjs';
import { childKeys, getLeaf, removeKey, setLeaf, splitDocument } from './front-matter.mjs';
import { DRAFT_NAME, RECORD_NAME } from './build-design-md.mjs';

const require = createRequire(import.meta.url);
const { parseHex, ratio } = require('./classify-contrast-findings.js');
export const RESULT_NAME = '検査の結果.json';
export const FIXED_NAME = '直した箇所.json';
const MIN = 4.5;
// front matter の値は、引用符があってもなくても同じ値なので、外して比べる。
const unq = (v) => String(v ?? '').trim().replace(/^["']|["']$/g, '');

// 検査の結果と下書きと既にある DESIGN.md の全文から、直せる指摘を直した下書きの全文と、直した箇所と、残りを返す。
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
    // 解決しない参照の名前は、Google の検査の道具の指摘の文にだけある。
    const ref = f.message?.match(/^Reference (\{[^}]+\}) does not resolve/)?.[1];
    // 部品の全体を指す場所だけを、部品の指摘として扱う。
    const comp = f.path?.match(/^components\.([^.]+)$/)?.[1];
    if (f.rule === 'broken-ref' && ref && comp && !existingComps.has(comp)) {
      const prop = childKeys(F, ['components', comp]).find((p) => getLeaf(F, ['components', comp, p]) === ref);
      if (prop) { removeKey(F, ['components', comp, prop]); fixed.push({ rule: 'broken-ref', path: `components.${comp}.${prop}`, 前: ref, 後: '行を消した', 古い行: [] }); continue; }
    }
    remaining.push(`${f.rule ?? 'error'} ${f.path ?? ''} ${f.message}`);
  }

  for (const c of (result.contrast?.items ?? []).filter((x) => x.category === 'new')) {
    // 部品の全体を指す場所だけを、部品の指摘として扱う。
    const comp = c.path.match(/^components\.([^.]+)$/)?.[1];
    if (!comp) { remaining.push(`contrast-ratio ${c.path}`); continue; }
    // 既にある部品の行は変えない。決めた値を指す部品の分は、承認の材料に並べるので、残りにしない。
    if (existingComps.has(comp)) { if (!(result.decidedContrast ?? []).includes(c.path)) remaining.push(`contrast-ratio ${c.path} ${c.message}`); continue; }
    const bgRaw = getLeaf(F, ['components', comp, 'backgroundColor']);
    const fgRaw = getLeaf(F, ['components', comp, 'textColor']);
    const bg = parseHex(hexOf(bgRaw) ?? '');
    if (!bg || fgRaw === undefined) { remaining.push(`contrast-ratio ${c.path} ${c.message}`); continue; }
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
    if (v.kind === '既にあるトークンの値が変わった' && getLeaf(old, p) !== undefined && !decidedNames.has(v.path)) {
      const before = getLeaf(F, p);
      setLeaf(F, p, getLeaf(old, p), true);
      fixed.push({ rule: v.kind, path: v.path, 前: before, 後: getLeaf(old, p), 古い行: [] });
    } else if (v.kind === '既にあるトークンと同じ値の新しい名前' && v.existing) {
      const was = getLeaf(F, p);
      removeKey(F, p);
      for (const c of childKeys(F, ['components'])) for (const prop of childKeys(F, ['components', c])) if (getLeaf(F, ['components', c, prop]) === `{${v.path}}`) setLeaf(F, ['components', c, prop], `{${v.existing}}`, true);
      fixed.push({ rule: v.kind, path: v.path, 前: was, 後: `${v.existing} を指す`, 古い行: [] });
    } else remaining.push(`${v.kind} ${v.path}`);
  }
  for (const m of result.missing ?? []) remaining.push(`missing ${m.line} ${m.text}`);
  for (const u of result.unreflected ?? []) remaining.push(`unreflected ${u}`);
  // 直す前と同じく、末尾の改行を 1 つにする。
  const text = [['---', ...F, '---'].join('\n'), ...body].join('\n').replace(/\n*$/, '\n');
  return { text, fixed, remaining };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const a = {};
  // 引数は「--名前 値」の組なので、名前から「--」を除いた語で引く。
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (!a.tools || !a.tmp || !a.project) return stop(2, '--tools、--tmp、--project がそろっていない。', 'node "<SKILL.md があるフォルダ>/scripts/fix-draft.mjs" --tools "<ツールのフォルダ>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const draftPath = path.join(a.tmp, DRAFT_NAME);
  const draft = read(draftPath);
  if (draft === null) return stop(2, `${draftPath} がない。`, RETRY);
  let result;
  try { result = readTemp('検査の結果', path.join(a.tmp, RESULT_NAME)); } catch (e) { if (e instanceof TempError) return stop(2, e.reason, e.next); throw e; }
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
  } catch (e) { if (e instanceof TempError) return stop(2, e.reason, e.next); return stop(2, `一時フォルダに書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify({ 直した: r.fixed, 残り: r.remaining }) + '\n');
  return r.remaining.length === 0 ? 0 : 5;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
