#!/usr/bin/env node
// 目的: step 3-2 で、書いたデザインシステムの HTML を 5 つの点で確かめる。タグの属性と style の中の外を読む参照が srcdoc の中も含めて 0 件(# で始まる href と、data: の src と url() は数えない)、front matter のすべてのトークンが色と文字と余白と角と影と動きの章にある、決定の記録の部品の行のすべての作りが見本か保留か使わないの印でちょうど 1 回ずつある、DESIGN.md の Components の規則のすべての番号が部品の画面か部品に結び付かない規則にちょうど 1 回ずつある、埋めた script が node --check に通る
// 引数: "<HTML のパス>" "<プロジェクトのフォルダ>"
// 読むもの: <HTML のパス>、<プロジェクトのフォルダ>/DESIGN.md、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダに script を 1 ファイル書き、終わる前に消す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は 5 つの点がすべて合格。1 は合わない点がある(スキルの誤り)。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readDesign } from './read-design-md.mjs';
import { parseDecisions } from './read-decisions.mjs';
import { flatten, esc } from './build-html.mjs';

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// 読み込みが起きる所(タグの属性と style の中身)だけを取り出す。画面に出る文と、data- と title の属性の値は、何も読まない。
function loadingParts(html) {
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  const tags = [...html.matchAll(/<[A-Za-z](?:"[^"]*"|'[^']*'|[^>"'])*>/g)].map((m) => m[0].replace(/\s(?:data-[\w-]+|title)="[^"]*"/g, ''));
  return [...tags, ...styles];
}

// 外を読む要素と属性の数と、見つけたものの一覧を返す。srcdoc の中の HTML も同じ決まりで見る。引用符は、あってもなくても同じに扱う。
export function externalReferences(html) {
  const texts = loadingParts(html.replace(/\bsrcdoc="[^"]*"/g, 'srcdoc=""'));
  for (const m of html.matchAll(/\bsrcdoc="([^"]*)"/g)) texts.push(...loadingParts(unesc(m[1])));
  const found = [];
  const rules = [
    [/<link\b/gi, 'link 要素'],
    [/\bsrc(?:set)?\s*=(?!\s*["']?data:)/gi, 'data: でない src'],
    [/\bhref\s*=(?!\s*["']?#)/gi, '# で始まらない href'],
    [/url\((?!\s*["']?(?:#|data:))/gi, 'data: でない url()'],
    [/@import\b/gi, '@import'],
  ];
  for (const t of texts) for (const [re, label] of rules) for (const m of t.matchAll(re)) found.push(`${label}(${t.slice(m.index, m.index + 40).replace(/\s+/g, ' ')})`);
  return found;
}

export function checkHtml(html, project) {
  const problems = [];
  const ext = externalReferences(html);
  if (ext.length > 0) problems.push(`外を読む要素と属性が ${ext.length} 件ある(${ext.slice(0, 3).join(' / ')})`);

  const design = readDesign(fs.readFileSync(path.join(project, 'DESIGN.md'), 'utf8'));
  const front = design.front;
  const section = (id) => (html.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`)) ?? [''])[0];
  const groups = [['ch-colors', 'colors', flatten(front.colors).map(([n]) => n)], ['ch-typography', 'typography', Object.keys(front.typography ?? {})],
    ['ch-spacing', 'spacing', flatten(front.spacing).map(([n]) => n)], ['ch-spacing', 'rounded', flatten(front.rounded).map(([n]) => n)], ['ch-spacing', 'elevation', flatten(front.elevation).map(([n]) => n)], ['ch-spacing', 'motion', flatten(front.motion).map(([n]) => n)]];
  for (const [id, key, names] of groups) {
    const s = section(id);
    for (const n of names) if (!s.includes(`data-token="${esc(`${key}.${n}`)}"`)) problems.push(`トークン ${key}.${n} が章 ${id} にない`);
  }

  const decisionPath = path.join(project, 'DESIGN.mdの決定の記録.md');
  const parts = fs.existsSync(decisionPath) ? parseDecisions(fs.readFileSync(decisionPath, 'utf8')).parts : [];
  for (const p of parts) for (const b of p.builds) {
    const n = html.split(`data-build-id="${esc(`${p.id}|${b.build}`)}"`).length - 1;
    if (n !== 1) problems.push(`作り ${b.build}(${p.id}、${b.kind})が見本か保留か使わないの印で ${n} 回ある(1 回であるべき)`);
  }
  for (const r of design.rules.filter((x) => x.section === 'Components')) {
    const n = html.split(`data-rule-id="${esc(r.id)}"`).length - 1;
    if (n !== 1) problems.push(`規則 ${r.id} が部品の画面か部品に結び付かない規則に ${n} 回ある(1 回であるべき)`);
  }

  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-html-'));
  try {
    scripts.forEach((code, i) => {
      const f = path.join(dir, `s${i}.js`);
      fs.writeFileSync(f, code);
      const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
      if (r.status !== 0) problems.push(`script ${i + 1} が node --check に通らない(${String(r.stderr).split('\n').find((l) => l.includes('Error')) ?? '構文の誤り'})`);
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return problems;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2) return stop(2, 'check-html.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-html.mjs" "<HTML のパス>" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  let html;
  try { html = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(2, `HTML ${argv[0]} を読めない(${e.code ?? e.message})`, 'HTML のパスを確かめてから、もう一度実行する。'); }
  let problems;
  try { problems = checkHtml(html, path.resolve(argv[1])); } catch (e) { return stop(2, `check-html.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, 'プロジェクトのフォルダの DESIGN.md を確かめてから、もう一度実行する。'); }
  if (problems.length > 0) return stop(1, `HTML の確かめに合わない点が ${problems.length} 件ある(${problems.join(' / ')})。スキルの誤りである。`, '標準エラーの点をスキルを直す人に伝え、スキルを直してから、もう一度実行する。');
  process.stdout.write(`確かめた: ${argv[0]}\n`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
