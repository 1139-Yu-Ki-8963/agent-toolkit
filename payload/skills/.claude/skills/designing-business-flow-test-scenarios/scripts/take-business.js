#!/usr/bin/env node
// 目的: シナリオ 1 件の流れの最初の段の出典から、業務の資料の見出しの名前とフォルダの名前を決まりの表のとおりに読み取り、欄「業務」と欄「ドメイン」の値を返す。AI は、この 2 欄の名前を作らない。
// 引数: なし(require して使う。export: takeBusiness(root, source, allFiles, designated) と、同じ値を検査する expectedFields(root, scenario, allFiles, designated)。designated は、依頼の文の「業務の指定」の語の配列(無いときは空の配列))
// 読むもの: 出典のファイル(業務の資料)
// 書くもの: なし
// 終了コード: なし(require して使う)
//
// 決まりの表(references/シナリオの割り出しの決まり.md の章「業務とドメインの取り方」と同じ):
// 業務: 業務の指定が 1 つのときは、必ずその語。2 つ以上のときは、出典のファイルのパスか、出典の見出しから上の見出しの名前に、指定の語を持つとき、その語。
//       指定がないとき(か、2 つ以上の指定のどれにも当たらないとき)は、出典のファイルの種類で決める。種類は、共通のフォルダより下のパスで見分ける。
//         業務の流れの資料(フォルダの名前かファイルの名前に、flow、業務フロー、業務の流れ の語を持つもの): ファイルの最初の見出しから、末尾の「の業務フロー」「の業務の流れ」「の業務」「の状態の移り変わり」「の状態遷移」「のフロー」「の流れ」「のユースケース」「のシーケンス」を除いた名前。
//         シーケンスの資料(sequence、シーケンス の語を持つフォルダの下): 見出しから取らない。同じファイル名の業務の流れの資料がちょうど 1 つあるときは、その最初の見出しから取る。
//         設計書(設計、design の語を持つもの): 見出しから取らない。
//         ほかの資料: 出典の見出しから上の見出しへたどり、最初に見つかった「<名前>の業務フロー」「<名前>の業務の流れ」「<名前>の業務」の見出しの <名前>。見つからないときは、ファイルの最初の見出し(深さ 1)から、上の語尾を除いた名前。
//       見出しの先頭の番号(「1 」「2.1 」)は、除いて照らす。取れないファイルは、ファイル名から拡張子を除いた名前とし、取れなかった印(取れた: false)を返す。
// ドメイン: 出典の見出しから上の見出しへたどり、最初に見つかった「<名前>ドメイン」の見出しの <名前>(末尾の「の」は除く)。
//       見つからないときは、業務の資料のすべてのファイルの共通のフォルダより下で、出典のファイルがある最初のフォルダの名前(数字で始まるフォルダは飛ばす)。当たるフォルダがなければ、空の文字列。
'use strict';
const fs = require('fs');
const path = require('path');

// 見出しの先頭の「1.」「2.3」のような通し番号を、業務の名前に入れないため、番号と区切りを正規表現で除く。
const NUM = /^\d+(?:\.\d+)*[.\s　]+/;
const stripNum = (s) => String(s).replace(NUM, '').trim();
// 見出しの名前から「〜の業務フロー」「〜の業務」の語尾を除いた業務の名前を取るため、語尾を正規表現で分ける。
const BUSINESS_HEAD = /^(.+?)の?(?:業務フロー|業務の流れ|業務)$/;
const TAIL = /(?:の業務フロー|の業務の流れ|の業務|の状態の移り変わり|の状態遷移|のフロー|の流れ|のユースケース|のシーケンス)$/;
// 見出しの名前から「〜のドメイン」の語尾を除いたドメインの名前を取るため、語尾を正規表現で分ける。
const DOMAIN_HEAD = /^(.+?)の?ドメイン$/;

function headingsOf(text) {
  const out = [];
  let fence = '';
  // 改行が CRLF の資料でも、見出しの名前と行の番号が LF の資料と同じになるようにする
  text.split(/\r?\n/).forEach((l, i) => {
    // コードブロックの中の「#」を見出しに数えないため、囲みの記号の行を見つけて、囲みの中の行を飛ばす。
    const f = l.match(/^(`{3,}|~{3,})/);
    if (f) { fence = fence === f[1][0] ? '' : (fence || f[1][0]); return; }
    if (fence) return;
    // 見出しの深さで上下の見出しをたどるので、「#」の数と名前を分けて取る
    const m = l.match(/^(#{1,6})\s+(.*?)\s*$/);
    if (m) out.push({ line: i + 1, depth: m[1].length, name: m[2] });
  });
  return out;
}

// 行 line の本文が属する見出しから、上の見出しへ(近い順)並べる
function chainAt(heads, line) {
  let idx = -1;
  heads.forEach((h, i) => { if (h.line <= line) idx = i; });
  if (idx < 0) return [];
  const chain = [heads[idx]];
  let depth = heads[idx].depth;
  for (let i = idx - 1; i >= 0 && depth > 1; i--) if (heads[i].depth < depth) { chain.push(heads[i]); depth = heads[i].depth; }
  return chain;
}

function commonDir(files) {
  const parts = files.map((f) => path.posix.dirname(String(f).split(path.sep).join('/')).split('/').filter((x) => x && x !== '.'));
  if (parts.length === 0) return [];
  const first = parts[0];
  let n = first.length;
  for (const p of parts) { let k = 0; while (k < n && k < p.length && p[k] === first[k]) k++; n = k; }
  return first.slice(0, n);
}

// 業務の資料の種類。共通のフォルダより下のパスで、業務の流れの資料(flow)、シーケンスの資料(sequence)、設計書(design)、ほか(other)に分ける
const FLOW_RE = /flow|業務フロー|業務の流れ/i;
const SEQ_RE = /sequence|シーケンス/i;
const DESIGN_RE = /設計|design/i;
function kindOf(file, allFiles) {
  const base = commonDir(allFiles);
  const rel = String(file).split(path.sep).join('/').split('/').filter((x) => x && x !== '.').slice(base.length);
  const dirs = rel.slice(0, -1);
  const name = rel[rel.length - 1] || '';
  if (dirs.some((d) => SEQ_RE.test(d)) || SEQ_RE.test(name)) return 'sequence';
  if (FLOW_RE.test(rel.join('/'))) return 'flow';
  if (DESIGN_RE.test(rel.join('/'))) return 'design';
  return 'other';
}
// ファイルの最初の見出しから、語尾を除いた名前を取る。見出しがないときは null
function firstHeadingName(root, file) {
  let text = null;
  try { text = fs.readFileSync(path.resolve(root, file), 'utf8'); } catch { return null; }
  const h = headingsOf(text)[0];
  if (!h) return null;
  const n = stripNum(h.name);
  return n.replace(TAIL, '') || n;
}

function takeBusiness(root, source, allFiles, designated = []) {
  const file = source['ファイル'];
  let text = null;
  try { text = fs.readFileSync(path.resolve(root, file), 'utf8'); } catch { text = null; }
  const heads = text === null ? [] : headingsOf(text);
  const start = Number(String(source['行の範囲']).split('-')[0]) || 1;
  const chain = chainAt(heads, start);
  let business = null;
  let taken = true;
  // 業務の名前に拡張子が残らないようにする
  const baseName = path.basename(file).replace(/\.[^.]+$/, '');
  // 業務の指定が 1 つのときは必ずその名前。2 つ以上のときは、当たる指定の語を先に使う
  if (designated.length === 1) business = designated[0];
  else for (const d of designated) if (String(file).includes(d) || chain.some((h) => h.name.includes(d))) { business = d; break; }
  if (business === null) {
    const kind = kindOf(file, allFiles);
    if (kind === 'flow') {
      business = firstHeadingName(root, file);
    } else if (kind === 'sequence') {
      const same = allFiles.filter((f) => f !== file && path.basename(f) === path.basename(file) && kindOf(f, allFiles) === 'flow');
      if (same.length === 1) business = firstHeadingName(root, same[0]);
    } else if (kind === 'other') {
      for (const h of chain) { const m = stripNum(h.name).match(BUSINESS_HEAD); if (m) { business = m[1]; break; } }
      if (business === null) { const h1 = heads.find((h) => h.depth === 1) || heads[0]; if (h1) { const n = stripNum(h1.name); business = n.replace(TAIL, '') || n; } }
    }
    if (business === null) { business = baseName; taken = false; }
  }
  let domain = null;
  for (const h of chain) { const m = stripNum(h.name).match(DOMAIN_HEAD); if (m) { domain = m[1]; break; } }
  if (domain === null) {
    const dir = String(file).split(path.sep).join('/').split('/').filter((x) => x && x !== '.');
    dir.pop();
    const base = commonDir(allFiles);
    // 「01-手順」のように数字で始まるフォルダは、並び順の番号を持つ区切りで、ドメインではない
    domain = dir.slice(base.length).find((d) => !/^[0-9０-９]/.test(d)) || '';
  }
  return { 業務: business, ドメイン: domain, 取れた: taken };
}

// シナリオ 1 件の欄「業務」と欄「ドメイン」の正しい値は、流れの最初の段の出典(流れが空のときはシナリオの出典の最初)から取る
function expectedFields(root, scenario, allFiles, designated = []) {
  const src = (scenario['流れ'] && scenario['流れ'][0] && scenario['流れ'][0]['出典']) || (scenario['出典'] && scenario['出典'][0]);
  return takeBusiness(root, src, allFiles, designated);
}

module.exports = { takeBusiness, expectedFields };
