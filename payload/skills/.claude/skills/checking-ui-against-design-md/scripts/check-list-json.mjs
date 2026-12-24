#!/usr/bin/env node
// 目的: 指摘の一覧.json(調べ直しの結果.json)を、共通の確かめ(check-shape.mjs で形、check-links.mjs で ruleId が DESIGN.md にあること)と、このスキルが持つ確かめ(指摘の引用が、そのファイルのその行にあること)で確かめる。check-links.mjs は、SARIF の入れ子の場所の引用と複数行の引用を確かめられないので、引用の確かめだけをこのスクリプトが持つ。規則が DESIGN.md から消えた結果(規則が消えた)は、ruleId が DESIGN.md にないので、番号の確かめから外し、前の回の写しのなくなった結果は、引用の確かめから外す
// 引数: "<一覧の JSON>" "<DESIGN.md のパス>" "<プロジェクトのフォルダ>" [--no-links](前の回の一覧を読むとき。DESIGN.md が変わると規則の番号が消えるため) [--no-quotes](前の回の一覧を読むとき。画面のファイルが直されて引用が変わるため)
// 読むもの: 引数の 3 つ、references/指摘の一覧.schema.json、references/指摘の一覧.つながり.json、引用の確かめで、指摘の場所のファイル
// 書くもの: 一時フォルダ(終わる前に消す)。標準エラーに、外れを 1 件 1 行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 0 は合う。1 は外れ。2 は引数の誤りか、読めないファイル
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';
import { reportStop, stopLines } from './json-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SHAPE_FILE = path.join(HERE, '..', 'references', '指摘の一覧.schema.json');
export const LINKS_FILE = path.join(HERE, '..', 'references', '指摘の一覧.つながり.json');
// 改行と空白の並びの違いだけで別の引用としないため、1 つの空白にそろえる。
const squash = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

// 結果ごとの引用の確かめ。引用は、行の範囲(startLine から endLine)の中にある
export function checkQuotes(list, root, readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } }) {
  const out = [];
  const cache = new Map();
  (list.runs?.[0]?.results ?? []).forEach((res, i) => {
    const loc = res.locations?.[0]?.physicalLocation;
    const region = loc?.region;
    const p = res.properties ?? {};
    if (!loc || !region || !Number.isInteger(region.startLine) || p['前の回との比較'] === 'なくなった' || p.kind === 'insert' || p.画面?.file_guessed === true) return;
    const uri = loc.artifactLocation.uri;
    const full = path.isAbsolute(uri) ? uri : path.join(root, uri);
    // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
    if (!cache.has(full)) { const t = readText(full); cache.set(full, t === null ? null : t.split(/\r?\n/)); }
    const lines = cache.get(full);
    const at = `/runs/0/results/${i}/locations/0/physicalLocation/region/snippet/text`;
    if (lines === null) { out.push(`${at}: ファイル ${uri} がない。直し方: ファイルのパスを直す`); return; }
    const start = region.startLine;
    const end = Number.isInteger(region.endLine) ? region.endLine : start;
    if (start > lines.length) { out.push(`${at}: ${uri} は ${lines.length} 行で、${start} 行がない。直し方: 行の番号を直す`); return; }
    if (!squash(lines.slice(start - 1, end).join('\n')).includes(squash(region.snippet.text))) out.push(`${at}: ${uri} の ${start} 行から ${end} 行に引用がない。直し方: 行の番号か引用を直す`);
  });
  return out;
}

// つながりの確かめに渡す一覧の写し。規則が消えた結果と、その結果だけが指す規則を除く
function linkCopy(list) {
  const run = list.runs[0];
  const results = run.results.filter((r) => r.properties?.規則が消えた !== true);
  const used = new Set(results.flatMap((r) => [r.ruleId, ...(r.properties?.related_rules ?? [])]));
  const gone = new Set(run.results.filter((r) => r.properties?.規則が消えた === true).flatMap((r) => [r.ruleId, ...(r.properties?.related_rules ?? [])]).filter((id) => !used.has(id)));
  return { ...list, runs: [{ ...run, results, tool: { driver: { ...run.tool.driver, rules: run.tool.driver.rules.filter((r) => !gone.has(r.id)) } } }] };
}

export function checkListJson(listFile, designFile, root, opts = {}) {
  const { links = true, quotes = true } = opts;
  const shape = checkShape(SHAPE_FILE, listFile);
  if (shape.code !== 0) return shape;
  const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  const lines = [];
  if (links) {
    const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-list-json-'));
    try {
      let design;
      try { design = fs.readFileSync(designFile, 'utf8'); } catch (e) { return { code: 2, lines: [`DESIGN.md ${designFile} を読めない(${e.code ?? e.message})。直し方: パスを確かめる`] }; }
      fs.writeFileSync(path.join(tmp, 'DESIGN.md'), design);
      const copy = path.join(tmp, '一覧の写し.json');
      fs.writeFileSync(copy, JSON.stringify(linkCopy(list)));
      const r = checkLinks(LINKS_FILE, copy, tmp);
      lines.push(...r.lines);
      if (r.code === 2) return r;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  if (quotes) lines.push(...checkQuotes(list, root));
  return { code: lines.length ? 1 : 0, lines };
}

function main(argv) {
  const flags = argv.filter((a) => a.startsWith('--'));
  const pos = argv.filter((a) => !a.startsWith('--'));
  if (pos.length !== 3 || flags.some((f) => !['--no-links', '--no-quotes'].includes(f))) {
    console.error('引数が合わない。直し方: node check-list-json.mjs "<一覧の JSON>" "<DESIGN.md のパス>" "<プロジェクトのフォルダ>" [--no-links] [--no-quotes] の形で渡す');
    process.stderr.write(stopLines('check-list-json.mjs の引数が合わない', '上の行の形で、もう一度実行する。'));
    return 2;
  }
  const r = checkListJson(pos[0], pos[1], pos[2], { links: !flags.includes('--no-links'), quotes: !flags.includes('--no-quotes') });
  if (r.lines.length) {
    console.error(r.lines.join('\n'));
    process.stderr.write(stopLines(`${pos[0]} が、指摘の一覧の確かめに合わない(上の行)`, '上の行の直し方に沿って直してから、もう一度実行する。'));
  }
  return r.code;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { process.exitCode = reportStop(e, 'check-list-json.mjs'); }
}
