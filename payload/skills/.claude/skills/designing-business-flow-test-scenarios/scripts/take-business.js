#!/usr/bin/env node
// 目的: シナリオ 1 件の流れの最初の段の出典から、業務の資料の見出しの名前とフォルダの名前を決まりの表のとおりに読み取り、欄「業務」と欄「ドメイン」の値を返す。AI は、この 2 欄の名前を作らない。
// 引数: なし(require して使う。export: takeBusiness(root, source, allFiles) と、同じ値を検査する expectedFields(root, scenario, allFiles))
// 読むもの: 出典のファイル(業務の資料)
// 書くもの: なし
// 終了コード: なし(require して使う)
//
// 決まりの表(references/シナリオの割り出しの決まり.md の章「業務とドメインの取り方」と同じ):
// 業務: 出典の見出しから上の見出しへたどり、最初に見つかった「<名前>の業務フロー」「<名前>の業務の流れ」「<名前>の業務」の見出しの <名前>。見出しの先頭の番号(「1 」「2.1 」)は、除いて照らす。
//       見つからないときは、ファイルの最初の見出し(深さ 1)から、末尾の「の業務フロー」「の業務の流れ」「の業務」「の状態の移り変わり」「の状態遷移」「のフロー」「の流れ」「のユースケース」「のシーケンス」を除いた名前。
//       見出しがないファイルは、ファイル名から拡張子を除いた名前とし、取れなかった印(取れた: false)を返す。
// ドメイン: 出典の見出しから上の見出しへたどり、最初に見つかった「<名前>ドメイン」の見出しの <名前>(末尾の「の」は除く)。
//       見つからないときは、業務の資料のすべてのファイルの共通のフォルダより下で、出典のファイルがある最初のフォルダの名前。共通のフォルダの直下のファイルは、空の文字列。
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
  text.split(/\r?\n/).forEach((l, i) => {
    // コードブロックの中の「#」を見出しに数えないため、囲みの記号の行を見つけて、囲みの中の行を飛ばす。
    const f = l.match(/^(`{3,}|~{3,})/);
    if (f) { fence = fence === f[1][0] ? '' : (fence || f[1][0]); return; }
    if (fence) return;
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

function takeBusiness(root, source, allFiles) {
  const file = source['ファイル'];
  let text = null;
  try { text = fs.readFileSync(path.resolve(root, file), 'utf8'); } catch { text = null; }
  const heads = text === null ? [] : headingsOf(text);
  const start = Number(String(source['行の範囲']).split('-')[0]) || 1;
  const chain = chainAt(heads, start);
  let business = null;
  for (const h of chain) { const m = stripNum(h.name).match(BUSINESS_HEAD); if (m) { business = m[1]; break; } }
  let taken = true;
  if (business === null) {
    const h1 = heads.find((h) => h.depth === 1) || heads[0];
    if (h1) { const n = stripNum(h1.name); business = n.replace(TAIL, '') || n; } else { business = path.basename(file).replace(/\.[^.]+$/, ''); taken = false; }
  }
  let domain = null;
  for (const h of chain) { const m = stripNum(h.name).match(DOMAIN_HEAD); if (m) { domain = m[1]; break; } }
  if (domain === null) {
    const dir = String(file).split(path.sep).join('/').split('/').filter((x) => x && x !== '.');
    dir.pop();
    const base = commonDir(allFiles);
    domain = dir.length > base.length ? dir[base.length] : '';
  }
  return { 業務: business, ドメイン: domain, 取れた: taken };
}

// シナリオ 1 件の欄「業務」と欄「ドメイン」の正しい値は、流れの最初の段の出典(流れが空のときはシナリオの出典の最初)から取る
function expectedFields(root, scenario, allFiles) {
  const src = (scenario['流れ'] && scenario['流れ'][0] && scenario['流れ'][0]['出典']) || (scenario['出典'] && scenario['出典'][0]);
  return takeBusiness(root, src, allFiles);
}

module.exports = { takeBusiness, expectedFields };
