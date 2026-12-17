#!/usr/bin/env node
// 目的: step 4-3 で、run-checks.mjs が出した検査の結果のうち、決まった直し方がある指摘を、DESIGN.md の下書きに当てて直す。直し方は、解決しない参照の行を消す(追加した部品だけ)、追加した部品の、色の比が 4.5:1 より小さい文字の色を、比が 4.5:1 以上になる色のトークンに替えるか、そうした色がないときは背景と文字の色の行を消す、既にあるトークンの値が変わったものを元の値に戻す、既にあるトークンと同じ値で追加した新しい名前を消して参照を既にある名前に直す。直し方が決まらない指摘(色の値が CSS の色でない、既にある行が消えた、決定の記録の決定が下書きにない)は、直さずに残りとして出す
// 引数: --tools "<ツールのフォルダのパス>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>"
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、検査の結果.json、直した箇所.json(あるときだけ)、<プロジェクトのフォルダ>/DESIGN.md(あるときだけ)と DESIGN.mdの決定の記録.json と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)
// 書くもの: <一時フォルダのパス>/DESIGN.mdの下書き.md(直したとき)、直した箇所.json(直した箇所の一覧を追加して書く)。標準出力に JSON の 1 行({"直した": [{rule, path, 前, 後}], "残り": [指摘の 1 文]})。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は残りが 0 件。3 は残りが 1 件以上(AI が直すか、中止する)。2 は呼び出しの誤りか、読めないか書けない(決定の記録と画面の見た目の現状調査結果.json の形かつながりが外れたときも、読む直前の確かめで止まる)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inputStop } from './check-inputs.mjs';
import { frontTokensOf, parseRecord } from './decision-record.mjs';
import { childKeys, getLeaf, removeKey, setLeaf, splitDocument } from './front-matter.mjs';
import { DRAFT_NAME, RECORD_NAME } from './build-design-md.mjs';

const require = createRequire(import.meta.url);
const { parseHex, ratio } = require('./classify-contrast-findings.js');
export const RESULT_NAME = '検査の結果.json';
export const FIXED_NAME = '直した箇所.json';
const MIN = 4.5;
const unq = (v) => String(v ?? '').trim().replace(/^["']|["']$/g, '');

// 検査の結果と下書きと既にある DESIGN.md の全文から、直せる指摘を直した下書きの全文と、直した箇所と、残りを返す。
export function fix(draftText, existingText, result, decidedNames = new Set()) {
  const { front, body } = splitDocument(draftText);
  const F = front ?? [];
  const fixed = [];
  const remaining = [];
  const existingComps = existingText ? new Set(childKeys(splitDocument(existingText).front ?? [], ['components'])) : new Set();
  const colors = () => frontTokensOf(['---', ...F, '---'].join('\n')).filter((t) => t.name.startsWith('colors.') && parseHex(t.value));
  const hexOf = (v) => { const m = String(v).match(/^\{colors\.([^}]+)\}$/); return m ? colors().find((t) => t.name === `colors.${m[1]}`)?.value : v; };

  for (const f of result.errorFindings ?? []) {
    const ref = f.message?.match(/^Reference (\{[^}]+\}) does not resolve/)?.[1];
    const comp = f.path?.match(/^components\.([^.]+)$/)?.[1];
    if (f.rule === 'broken-ref' && ref && comp && !existingComps.has(comp)) {
      const prop = childKeys(F, ['components', comp]).find((p) => getLeaf(F, ['components', comp, p]) === ref);
      if (prop) { removeKey(F, ['components', comp, prop]); fixed.push({ rule: 'broken-ref', path: `components.${comp}.${prop}`, 前: ref, 後: '行を消した', 古い行: [] }); continue; }
    }
    remaining.push(`${f.rule ?? 'error'} ${f.path ?? ''} ${f.message}`);
  }

  for (const c of (result.contrast?.items ?? []).filter((x) => x.category === 'new')) {
    const comp = c.path.match(/^components\.([^.]+)$/)?.[1];
    if (!comp) { remaining.push(`contrast-ratio ${c.path}`); continue; }
    // 既にある部品の行は変えない。決めた値を指す部品の分は、承認の材料に並べるので、残りにしない。
    if (existingComps.has(comp)) { if (!(result.decidedContrast ?? []).includes(c.path)) remaining.push(`contrast-ratio ${c.path} ${c.message}`); continue; }
    const bgRaw = getLeaf(F, ['components', comp, 'backgroundColor']);
    const fgRaw = getLeaf(F, ['components', comp, 'textColor']);
    const bg = parseHex(hexOf(bgRaw) ?? '');
    if (!bg || fgRaw === undefined) { remaining.push(`contrast-ratio ${c.path} ${c.message}`); continue; }
    const bgName = String(bgRaw).match(/^\{colors\.([^}]+)\}$/)?.[1];
    const want = [bgName ? `colors.on-${bgName}` : null, 'colors.on-primary', 'colors.white', 'colors.black', 'colors.text'].filter(Boolean);
    const ok = colors().map((t) => ({ t, r: ratio(parseHex(t.value), bg) })).filter((x) => x.r >= MIN);
    const pick = want.map((n) => ok.find((x) => x.t.name === n)).find(Boolean) ?? ok.sort((x, y) => y.r - x.r)[0];
    const old = [`textColor: ${getLeaf(F, ['components', comp, 'textColor'])}`];
    if (pick) {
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
  const text = [['---', ...F, '---'].join('\n'), ...body].join('\n').replace(/\n*$/, '\n');
  return { text, fixed, remaining };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const a = {};
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (!a.tools || !a.tmp || !a.project) return stop(2, '--tools、--tmp、--project がそろっていない。', 'node "<SKILL.md があるフォルダ>/scripts/fix-draft.mjs" --tools "<ツールのフォルダ>" --tmp "<一時フォルダのパス>" --project "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const draftPath = path.join(a.tmp, DRAFT_NAME);
  const draft = read(draftPath);
  const result = (() => { try { return JSON.parse(read(path.join(a.tmp, RESULT_NAME))); } catch { return null; } })();
  if (draft === null || result === null) return stop(2, `${draftPath} か ${RESULT_NAME} を読めない。`, 'step 4-1 を行ってから、もう一度実行する。');
  const record = read(path.join(a.project, RECORD_NAME));
  // 読む直前に、決定の記録と画面の見た目の現状調査結果の形とつながりを、共通の確かめのスクリプトで確かめる。
  const bad = record === null ? null : inputStop(a.project);
  if (bad) return stop(1, bad.reason, bad.next);
  const decided = new Set(record ? parseRecord(record).values.map((v) => v.token) : []);
  const r = fix(draft, read(path.join(a.project, 'DESIGN.md')), result, decided);
  try {
    if (r.fixed.length) {
      fs.writeFileSync(draftPath, r.text);
      const log = (() => { try { return JSON.parse(read(path.join(a.tmp, FIXED_NAME))) ?? []; } catch { return []; } })();
      fs.writeFileSync(path.join(a.tmp, FIXED_NAME), JSON.stringify([...log, ...r.fixed], null, 2) + '\n');
    }
  } catch (e) { return stop(2, `一時フォルダに書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify({ 直した: r.fixed, 残り: r.remaining }) + '\n');
  return r.remaining.length === 0 ? 0 : 3;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
