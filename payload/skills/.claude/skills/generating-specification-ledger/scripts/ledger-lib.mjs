#!/usr/bin/env node
// 目的: このスキルのスクリプトが import して使う部品。止まり方、JSON の読み書きと形の確かめ、識別と指紋の作り方、文書の読み方の設定の確かめ、前の仕様のトレーサビリティの読み込みを持つ
// 引数: なし(import して使う)
// 読むもの: ../references/ の形のファイルと、引数で渡された JSON とフォルダ
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ ledger-cfg-(文書の読み方の設定の確かめのときだけ作り、終わる前に消す)
// 終了コード: 該当なし(import して使う部品。直接実行したときは 2)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as shapeRun } from './check-shape.mjs';
import { run as linksRun } from './check-links.mjs';
import { extractEntries, headingNames, LAYERS } from './extract-entries.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REF = path.join(HERE, '..', 'references');
export { LAYERS };

// 標準エラーに「理由:」と「ユーザーが次にすること:」の 2 行を出して、終了コードで止まる
export function fail(reason, next, code = 1) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
}

export function readJson(p, what = 'ファイル') {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return fail(`${what} ${p} を読めない(${e.message})`, 'パスと JSON の書き方を確かめてから、もう一度実行する', 1);
  }
}

export function writeJson(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
}

// 形のファイル(references/<名前>.schema.json)で JSON を確かめ、外れたら止まる
export function checkShape(name, jsonPath) {
  const r = shapeRun(path.join(REF, `${name}.schema.json`), jsonPath);
  if (r.code !== 0) fail(`${jsonPath} が ${name} の形に外れた(${r.lines.join(' / ')})`, '外れた欄の場所を確かめてから、もう一度実行する', r.code === 2 ? 2 : 1);
}

export const sha = (s, n) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);
export const linkId = (up, down) => sha(`${up}\n${down}`, 16);
export const approvalId = (kind, up, down, upFp, downFp) => sha([kind, up, down ?? '', upFp, downFp ?? ''].join('\n'), 16);
export const noDownId = (up, upFp) => sha(`下流に無い\n${up}\n${upFp}`, 16);
export const noUpId = (down, downFp) => sha(`上流に無い\n${down}\n${downFp}`, 16);
// 承認の候補の識別は、種類と両端のキーと両端の指紋から作る(同じ候補なら何度作っても同じになる)
export const candidateId = (kind, up, down, upFp, downFp) => sha(['候補', kind, up, down ?? '', upFp, downFp ?? ''].join('\n'), 16);

export function pad(n, w = 2) { return String(n).padStart(w, '0'); }
// つながりと下流に無いと承認したものと上流に無いと承認したものに、並びの順の通し番号(L001、N001、U001)を付ける
export function renumber(draft) {
  draft.つながり.forEach((l, i) => { l.番号 = `L${pad(i + 1, 3)}`; });
  draft.下流に無いと承認したもの.forEach((n, i) => { n.番号 = `N${pad(i + 1, 3)}`; });
  draft.上流に無いと承認したもの.forEach((n, i) => { n.番号 = `U${pad(i + 1, 3)}`; });
  return draft;
}
// 記載のキーから中身の文を引く表。文は仕様のトレーサビリティの下書きの 1 か所にだけあるので、文が要るスクリプトはこの表で引く(なくなった記載も含む)
export function textByKey(ledger) {
  return new Map([...ledger.記載, ...ledger.なくなった記載].map((e) => [e.キー, e.中身]));
}
// 環境変数 LEDGER_NOW(試験用)があるときはその日時、ないときは今の日時
export function now() { return process.env.LEDGER_NOW ? new Date(process.env.LEDGER_NOW) : new Date(); }
export function isoLocal(d = now()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
export function folderStamp(d = now()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; }
export function today(d = now()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

// --要件 <パス> --基本設計 <パス> --詳細設計 <パス> の並びを、工程ごとのパスの配列にする。ほかの引数は残す
export function parseDocArgs(args) {
  const docs = { 要件: [], 基本設計: [], 詳細設計: [] };
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const m = /^--(要件|基本設計|詳細設計)$/.exec(args[i]);
    if (m) { if (args[i + 1] === undefined) fail(`${args[i]} の値がない`, `${args[i]} "<パス>" の形で渡す`, 2); docs[m[1]].push(args[++i].replace(/\\/g, '/').replace(/\/$/, '')); } else rest.push(args[i]);
  }
  return { docs, rest };
}

// 日時のフォルダは YYYY-MM-DD-HHMMSS の形で、文字の順が時刻の順と同じになるので、sort の末尾がいちばん新しい。記載の一覧.json を持たないフォルダは除く
export const latestFolder = (outDir) => {
  if (!outDir || !fs.existsSync(outDir)) return null;
  const names = fs.readdirSync(outDir).filter((n) => /^\d{4}-\d{2}-\d{2}-\d{6}$/.test(n) && fs.existsSync(path.join(outDir, n, '記載の一覧.json'))).sort();
  return names.length ? path.join(outDir, names[names.length - 1]) : null;
};

// 前の回の 4 つの JSON を、形を確かめて読む。前の回がないときは null
export function loadPrevious(prevDir) {
  if (!prevDir || prevDir === 'なし') return null;
  const names = { ledger: ['記載の一覧', '記載の一覧.json'], links: ['つながり', 'つながり.json'], approvals: ['承認の記録', '承認の記録.json'], config: ['文書の読み方の設定', '文書の読み方の設定.json'] };
  const out = { dir: prevDir };
  for (const [k, [schema, file]] of Object.entries(names)) {
    const p = path.join(prevDir, file);
    checkShape(schema, p);
    out[k] = readJson(p);
  }
  return out;
}

// 正規表現の捕獲グループの数を数える。「|」で空の選択肢を足した正規表現を空の文字列に当てると、グループの数だけ空の一致が返るので、その長さから 1 を引く
const groupCount = (src) => new RegExp(`${src}|`).exec('').length - 1;
// 番号の書き方を当てる前に、記載の文の先頭の強調記号と空白を除く
export const stripLead = (t) => t.replace(/^[*_`\s]+/, '');
// 引用(行の文字)から、記載の文に近い形を作る。表の縦線と箇条書きの記号を先頭から除く
export const quoteToText = (q) => stripLead(q.replace(/^\s*(\|\s*|[-*+]\s+|\d+[.)]\s+)/, '')).replace(/\s*\|\s*/g, ' | ').replace(/\s*\|\s*$/, '').trim();

// 文書の読み方の設定を確かめた外れの一覧を返す。0 件なら、使える設定
export function checkReadingConfig(config) {
  const errs = [];
  const base = config.基準のフォルダ;
  let ex;
  try { ex = extractEntries(config); } catch (e) { return [`文書: ${e.message}。直し方: 設定の「文書」のパスを直す`]; }
  for (const layer of config.工程) {
    const li = LAYERS.indexOf(layer.名前);
    const ents = ex.記載.filter((e) => e.工程 === layer.名前);
    if (ents.length === 0) errs.push(`${layer.名前}: 切り出した記載が 0 件。直し方: 「文書」に読める文書(.md .markdown .txt)を指定する`);
    const ev = (target) => layer.根拠.filter((x) => x.対象 === target);
    const num = layer.番号の書き方;
    if (num === '決まらない' || layer.上流の番号の書き方 === '決まらない') errs.push(`${layer.名前}: 「決まらない」がある。直し方: 書き方が文書にないときは「なし」、あるのに決められないときは中止して文書を確かめる`);
    if (num !== 'なし' && num !== '決まらない') {
      try { if (groupCount(num) !== 1) errs.push(`${layer.名前}の番号の書き方: 捕獲グループが 1 つでない。直し方: 番号を囲む丸括弧を 1 つだけ持つ書き方にする`); } catch (e) { errs.push(`${layer.名前}の番号の書き方: 正規表現として読めない(${e.message})。直し方: 書き方を直す`); continue; }
      if (!ents.some((e) => e.文書の番号)) errs.push(`${layer.名前}の番号の書き方: どの記載にも当たらない。直し方: 当たる書き方にするか、「なし」と書く`);
      if (ev('番号の書き方').length === 0) errs.push(`${layer.名前}の番号の書き方: 根拠がない。直し方: 番号を持つ行のファイルと行と引用を、対象「番号の書き方」で足す`);
      for (const x of ev('番号の書き方')) if (!new RegExp(num).test(quoteToText(x.引用))) errs.push(`${layer.名前}の根拠 ${x.ファイル}:${x.行}: 引用に番号の書き方が当たらない。直し方: 当たる行を根拠にする`);
    }
    const up = layer.上流の番号の書き方;
    if (li === 0) { if (up !== 'なし') errs.push(`${layer.名前}の上流の番号の書き方: 要件は「なし」と書く。直し方: 「なし」にする`); } else if (up !== 'なし' && up !== '決まらない') {
      try { if (groupCount(up) !== 1) { errs.push(`${layer.名前}の上流の番号の書き方: 捕獲グループが 1 つでない。直し方: 上流の番号を囲む丸括弧を 1 つだけ持つ書き方にする`); continue; } } catch (e) { errs.push(`${layer.名前}の上流の番号の書き方: 正規表現として読めない(${e.message})。直し方: 書き方を直す`); continue; }
      const prevNums = new Set(ex.記載.filter((e) => e.工程 === LAYERS[li - 1] && e.文書の番号).map((e) => e.文書の番号));
      const re = new RegExp(up, 'g');
      const hit = ents.some((e) => [...e.中身.matchAll(re)].some((m) => prevNums.has(m[1])));
      if (!hit) errs.push(`${layer.名前}の上流の番号の書き方: 上流の記載の番号に 1 件も当たらない。直し方: 当たる書き方にするか、「なし」と書く`);
      if (ev('上流の番号の書き方').length === 0) errs.push(`${layer.名前}の上流の番号の書き方: 根拠がない。直し方: 上流の番号を書いた行を、対象「上流の番号の書き方」で足す`);
      for (const x of ev('上流の番号の書き方')) if (![...quoteToText(x.引用).matchAll(re)].length) errs.push(`${layer.名前}の根拠 ${x.ファイル}:${x.行}: 引用に上流の番号の書き方が当たらない。直し方: 当たる行を根拠にする`);
    }
    // 仕様でない章の見出し: 配列のときは、見出しごとに、その工程の記載の見出しの道筋に当たる記載と、見出しの文を含む根拠があるか。「決まらない」は止めない(1 件も除かない)
    const heads = layer.仕様でない章の見出し;
    if (Array.isArray(heads)) {
      for (const h of heads) {
        if (!ents.some((e) => headingNames(e.見出しの道筋).includes(h))) errs.push(`${layer.名前}の仕様でない章の見出し「${h}」: その見出しの下に記載がない。直し方: 文書にある見出しの文にするか、設定から外す`);
        if (!ev('仕様でない章の見出し').some((x) => x.引用.includes(h))) errs.push(`${layer.名前}の仕様でない章の見出し「${h}」: 根拠がない。直し方: 見出しの行のファイルと行と引用を、対象「仕様でない章の見出し」で追加する`);
      }
    }
  }
  // 根拠のファイルと行と引用が、文書にあるか
  const listPath = path.join(REF, '文書の読み方の設定.つながり.json');
  const tmp = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'ledger-cfg-')), 'c.json');
  try {
    fs.writeFileSync(tmp, JSON.stringify(config));
    const r = linksRun(listPath, tmp, base);
    if (r.code !== 0) errs.push(...r.lines);
  } finally { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }
  return errs;
}

// 次の工程へのつながりがなく、承認済みの「下流に無い」でもない上流の記載(承認を待っているもの)の一覧
export function waitingUpstream(entries, links, noDown) {
  const byKey = new Map(entries.map((e) => [e.キー, e]));
  const linked = new Set(links.filter((l) => byKey.has(l.下流のキー) && byKey.has(l.上流のキー) && LAYERS.indexOf(byKey.get(l.下流のキー).工程) === LAYERS.indexOf(byKey.get(l.上流のキー).工程) + 1).map((l) => l.上流のキー));
  const exempt = new Set(noDown.filter((n) => byKey.has(n.上流のキー) && byKey.get(n.上流のキー).中身の指紋 === n.上流の指紋).map((n) => n.上流のキー));
  return entries.filter((e) => e.工程 !== '詳細設計' && !e.仕様でない && !linked.has(e.キー) && !exempt.has(e.キー));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.error('理由: ledger-lib.mjs は、ほかのスクリプトが読む部品で、直接実行できない');
  console.error('ユーザーが次にすること: step が指すスクリプトを実行する');
  process.exit(2);
}
