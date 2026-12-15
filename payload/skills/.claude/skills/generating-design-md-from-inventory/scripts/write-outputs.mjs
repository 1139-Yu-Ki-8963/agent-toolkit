#!/usr/bin/env node
// 目的: 一時フォルダの DESIGN.md の下書きと入れなかった決まりを、結果のフォルダと DESIGN.md に書く。--compare は、下書きを既にある DESIGN.md と比べ、同じときだけ結果のフォルダに書く。--compare も --yes もないときは、結果のフォルダに書き(中身が同じファイルは書かず、一時フォルダに入れなかった決まりがないときは結果のフォルダの入れなかった決まりを消す)、DESIGN.md を上書きするかを見る。--yes は、結果のフォルダの下書きを DESIGN.md に書く(中身が同じときは書かない)。結果のフォルダに決定の記録の下書き DESIGN.mdの決定の記録.md があるときは、DESIGN.md と同じに比べ、--yes で DESIGN.md と同じフォルダに書く
// 引数: --from "<一時フォルダのパス>" --result "<結果のフォルダ>" --design "<プロジェクトのフォルダ>/DESIGN.md" [--compare | --yes]
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、<一時フォルダのパス>/DESIGN.mdに入れなかった決まり.md(あるときだけ。空のファイルは、ないものとする)、結果のフォルダの同じ名前のファイル、DESIGN.md(あるときだけ)
// 書くもの: <結果のフォルダ>/DESIGN.mdの下書き.md、<結果のフォルダ>/DESIGN.mdに入れなかった決まり.md、--yes のときは DESIGN.md。標準出力に JSON の 1 行(--compare は「書き換えの有無」(書く|変更なし)、ほかは「上書きする DESIGN.md」(パスか null)、--yes は「DESIGN.md」(書いた|変更なし))。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は、--compare では下書きが既にある DESIGN.md と違う(何も書かない)、ほかでは書いた。3 は、--compare では下書きが既にある DESIGN.md と同じで結果のフォルダに書いた、引数なしでは既にある DESIGN.md を中身の違う下書きで上書きすることになる(上書きする DESIGN.md のパスを出す)。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';

const DRAFT = 'DESIGN.mdの下書き.md';
const EXCLUDED = 'DESIGN.mdに入れなかった決まり.md';
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };

const a = { from: null, result: null, design: null, compare: false, yes: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--from') a.from = argv[++i];
  else if (argv[i] === '--result') a.result = argv[++i];
  else if (argv[i] === '--design') a.design = argv[++i];
  else if (argv[i] === '--compare') a.compare = true;
  else if (argv[i] === '--yes') a.yes = true;
  else stop(`知らない引数 ${argv[i]} を渡した。`, 'node scripts/write-outputs.mjs --from "<一時フォルダのパス>" --result "<結果のフォルダ>" --design "<DESIGN.md のパス>" [--compare | --yes] の形で、もう一度実行する。');
}
if (!a.from || !a.result || !a.design || (a.compare && a.yes)) stop('--from、--result、--design がそろっていないか、--compare と --yes を両方渡した。', 'node scripts/write-outputs.mjs --from "<一時フォルダのパス>" --result "<結果のフォルダ>" --design "<DESIGN.md のパス>" [--compare | --yes] の形で、もう一度実行する。');

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const nextWrite = 'フォルダの権限を確かめてから、もう一度依頼する。';
// 決定の記録は、step 5-5 が結果のフォルダに下書きを書き、DESIGN.md と一緒にプロジェクトの直下に書く。
const RECORD = 'DESIGN.mdの決定の記録.md';
const resultRecord = path.join(a.result, RECORD);
const projectRecord = path.join(path.dirname(a.design), RECORD);
const recordChanges = () => read(resultRecord) !== null && read(resultRecord) !== read(projectRecord);
// 中身が同じファイルを書き直さないため、今の中身と比べて違うときだけ書く。
function put(file, text) {
  try {
    if (read(file) !== text) fs.writeFileSync(file, text);
  } catch (e) {
    stop(`${file} を書けない(${e.code ?? e.message})。`, nextWrite);
  }
}
// 一時フォルダの下書きと入れなかった決まりを、結果のフォルダに写す。入れなかった決まりが 0 件になったときは、結果のフォルダの前の回のファイルを消す。
function saveToResult() {
  const draft = read(path.join(a.from, DRAFT));
  if (draft === null) stop(`${path.join(a.from, DRAFT)} を読めない。`, 'DESIGN.md の下書きを一時フォルダに書く step を確かめてから、もう一度依頼する。');
  put(path.join(a.result, DRAFT), draft);
  // 実行者は、入れなかった決まりが 0 件になったときに、一時フォルダのファイルを空の中身で書くので、空のファイルは、ないファイルと同じに扱う。
  const raw = read(path.join(a.from, EXCLUDED));
  const excluded = raw !== null && raw.trim() !== '' ? raw : null;
  const target = path.join(a.result, EXCLUDED);
  if (excluded !== null) put(target, excluded);
  else if (fs.existsSync(target)) {
    try { fs.rmSync(target, { force: true }); } catch (e) { stop(`${target} を消せない(${e.code ?? e.message})。`, nextWrite); }
  }
  return draft;
}

if (a.compare) {
  const draft = read(path.join(a.from, DRAFT));
  if (draft === null) stop(`${path.join(a.from, DRAFT)} を読めない。`, 'DESIGN.md の下書きを一時フォルダに書く step を確かめてから、もう一度依頼する。');
  // 既にある DESIGN.md がないときは、同じでないとする。
  if (read(a.design) === draft && !recordChanges()) {
    saveToResult();
    console.log(JSON.stringify({ 書き換えの有無: '変更なし' }));
    process.exit(3);
  }
  console.log(JSON.stringify({ 書き換えの有無: '書く' }));
  process.exit(0);
}

if (a.yes) {
  const draft = read(path.join(a.result, DRAFT));
  if (draft === null) stop(`${path.join(a.result, DRAFT)} を読めない。`, '結果のフォルダの DESIGN.md の下書きを確かめてから、もう一度依頼する。');
  const same = read(a.design) === draft;
  const recordSame = !recordChanges();
  try {
    if (!same) fs.writeFileSync(a.design, draft);
    if (!recordSame) fs.writeFileSync(projectRecord, read(resultRecord));
  } catch (e) {
    stop(`${a.design} か ${projectRecord} を書けない(${e.code ?? e.message})。`, 'プロジェクトのフォルダの権限を確かめてから、もう一度依頼する。');
  }
  console.log(JSON.stringify({ 'DESIGN.md': same ? '変更なし' : '書いた', ...(read(resultRecord) === null ? {} : { 決定の記録: recordSame ? '変更なし' : '書いた' }) }));
  process.exit(0);
}

const draft = saveToResult();
const now = read(a.design);
// 既にある DESIGN.md を中身の違う下書きで上書きするときは、書く前にユーザーに聞くため、パスを出して 3 で終わる。
const overwrite = now !== null && now !== draft;
const overwriteRecord = read(projectRecord) !== null && recordChanges();
console.log(JSON.stringify({ '上書きする DESIGN.md': overwrite ? a.design : null, ...(read(resultRecord) === null ? {} : { '上書きする決定の記録': overwriteRecord ? projectRecord : null }) }));
if (overwrite || overwriteRecord) process.exit(3);
