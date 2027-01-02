#!/usr/bin/env node
// 目的: 突き合わせの指摘の一覧かユーザーの依頼の一覧の行に、上から 1 から指摘の番号を付け、指摘に引用された文を対象のスキルのフォルダの中から探し、見つからない指摘の欄「古い指摘」を true にし、見つかった箇所が同じ指摘を番号の最も小さい 1 件にまとめて、探した指摘の一覧.json に書く
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>"
// 読むもの: <一時フォルダのパス>/出どころの内容.json、指摘の行の「対象の箇所」か「ファイル:行」が指すファイル、対象のスキルのフォルダの下の全階層のファイル(名前が . で始まるファイルとフォルダと、直下の tests/、ui/、要件定義書.md、分割設計書.md、構成の案.md、依頼の一覧.md を除く)
// 書くもの: <一時フォルダのパス>/探した指摘の一覧.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(指摘の行が指すファイルを読めない、出どころの内容.json を読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath, unwrapCode } from './read-markdown.mjs';

const SKIP_TOP = new Set(['tests', 'ui', '要件定義書.md', '分割設計書.md', '構成の案.md', '依頼の一覧.md']);

export function listFiles(root) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.name.startsWith('.')) continue;
      if (rel === '' && SKIP_TOP.has(e.name)) continue;
      const r = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else out.push(r);
    }
  };
  walk(root, '');
  return out;
}

// 「<ファイル>:<行の番号>」か「<ファイル>:<行>-<行>」を、ファイルと最初の行の番号に分ける。行の番号がないときは、行を null にする
export function parsePlace(place) {
  const s = unwrapCode(place);
  const m = /^(.*?):(\d+)(?:\s*[-–〜]\s*\d+)?\s*$/.exec(s);
  return m ? { file: m[1], line: Number(m[2]) } : { file: s, line: null };
}

// 指摘の行のファイルのパスを、絶対パス、作業フォルダからのパス、対象のスキルのフォルダからのパスの順に探す
function locate(file, target) {
  const tries = path.isAbsolute(file) ? [file] : [resolvePath(file), path.join(target, file)];
  return tries.find((p) => fs.existsSync(p)) ?? tries[tries.length - 1];
}

function main(argv) {
  const [tmp, targetArg] = argv;
  if (!tmp || !targetArg) {
    process.stderr.write('呼び出しの誤り: node scripts/find-quotes.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  const target = resolvePath(targetArg);
  let src;
  try { src = JSON.parse(fs.readFileSync(path.join(tmp, '出どころの内容.json'), 'utf8')); } catch { stop(1, `${path.join(tmp, '出どころの内容.json')} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); }
  const unread = [];
  const items = (src.指摘 ?? []).map((f, i) => {
    const v = f.値;
    let quote = null;
    let pointed = null;
    let pointedLine = null;
    if (f.表 === '雛形の突き合わせ' || f.表 === '規約の突き合わせ') {
      const { file, line } = parsePlace(f.表 === '雛形の突き合わせ' ? v['対象の箇所'] : v['ファイル:行']);
      pointed = locate(file, target);
      pointedLine = line;
      if (line !== null) {
        try { quote = (fs.readFileSync(pointed, 'utf8').split(/\r?\n/)[line - 1] ?? '').trim(); } catch { unread.push(pointed); }
      }
    } else if (f.表 === '文書の突き合わせ') {
      quote = unwrapCode(v['引用']);
      const at = parsePlace(v['ファイル:行']);
      pointed = locate(at.file, target);
      pointedLine = at.line;
    } else {
      quote = unwrapCode(v['前の文']);
      pointed = locate(v['ファイルのパス'], target);
    }
    return { 番号: i + 1, 表: f.表, 値: v, 引用された文: quote, 指したファイル: pointed, 指した行: pointedLine };
  });
  if (unread.length > 0) stop(1, `指摘の行が指す ${[...new Set(unread)].join('、')} を読めない。`, '指摘の一覧の「対象の箇所」と「ファイル:行」のパスと、ファイルの権限を確かめてから、もう一度実行する。');

  const files = fs.existsSync(target) ? listFiles(target) : [];
  const texts = new Map(files.map((f) => { try { return [f, fs.readFileSync(path.join(target, f), 'utf8')]; } catch { return [f, '']; } }));
  // 文の中の、引用された文が始まるすべての行の番号
  const linesOf = (text, q) => { const out = []; for (let at = text.indexOf(q); at !== -1; at = text.indexOf(q, at + 1)) out.push(text.slice(0, at).split('\n').length); return out; };
  const found = items.map((it) => {
    const places = [];
    if (it.引用された文 !== null && it.引用された文.trim() !== '') {
      // 指したファイルが対象のスキルのフォルダの中にあり、引用された文を持つときは、指した行に最も近い箇所を、最初の見つかった箇所にする(同じ文の行が 2 つ以上あるファイルで、別の行を指す指摘をまとめないため)
      const rel = path.relative(target, it.指したファイル ?? '').split(path.sep).join('/');
      if (texts.has(rel)) {
        const ls = linesOf(texts.get(rel), it.引用された文);
        if (ls.length > 0) {
          const near = it.指した行 === null ? ls[0] : ls.reduce((a, b) => (Math.abs(b - it.指した行) < Math.abs(a - it.指した行) ? b : a));
          places.push({ ファイル: rel, 行: near });
        }
      }
      for (const [f, t] of texts) {
        if (places.length > 0 && f === places[0].ファイル) continue;
        const ls = linesOf(t, it.引用された文);
        if (ls.length > 0) places.push({ ファイル: f, 行: ls[0] });
      }
      return { ...it, 見つかった箇所: places, 古い指摘: places.length === 0 };
    }
    // 引用された文を持たない指摘は、指したファイルがあるかで決める
    return { ...it, 見つかった箇所: places, 古い指摘: !fs.existsSync(it.指したファイル) };
  });
  // 見つかった最初の箇所(ファイルと行)が同じ指摘は、番号の最も小さい 1 件にまとめる
  const kept = [];
  const byPlace = new Map();
  for (const it of found) {
    const key = !it.古い指摘 && it.見つかった箇所.length > 0 ? `${it.見つかった箇所[0].ファイル}:${it.見つかった箇所[0].行}` : null;
    if (key !== null && byPlace.has(key)) { byPlace.get(key).まとめた指摘の番号.push(it.番号); continue; }
    const row = { 番号: it.番号, 表: it.表, 値: it.値, 引用された文: it.引用された文, 見つかった箇所: it.見つかった箇所, 古い指摘: it.古い指摘, まとめた指摘の番号: [] };
    if (key !== null) byPlace.set(key, row);
    kept.push(row);
  }
  fs.writeFileSync(path.join(tmp, '探した指摘の一覧.json'), JSON.stringify({ 出どころの種類: src.出どころの種類, 指摘: kept }, null, 2) + '\n');
  process.stdout.write(`指摘: ${kept.length} 件(古い指摘 ${kept.filter((k) => k.古い指摘).length} 件)\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
