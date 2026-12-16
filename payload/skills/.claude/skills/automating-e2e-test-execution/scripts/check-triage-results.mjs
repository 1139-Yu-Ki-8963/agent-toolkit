#!/usr/bin/env node
// 目的: AI が決めた失敗の仕分けの案(分類の案)と直し方の案の JSON を、形、選択肢、根拠の行の引用、テストケースの ID、直すファイルの置き場と全文、追加する提案、仕分けの行の 11 の欄、案の間の食い違いで確かめる(step 5-2、5-8)
// 引数: <classify か fix> "<e2e のフォルダ>" "<結果の JSON>"
// 読むもの: 結果の JSON、<e2e のフォルダ>/cases/<工程>/テストケースの場所.txt が指す元の md(ID の列だけ)、根拠の file が指すファイル(根拠の行だけ)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: なし(外れた箇所を、直す箇所と直し方を添えて標準エラーに出す。合格のときは標準出力に 1 行出す。終了コード 1 と 2 のときは、そのあとに、中止の表示に写す「理由: <分類の案か直し方の案が確かめに合わない(直す箇所の行)>」と「ユーザーが次にすること: <すること>」の 2 行を出す)
// 終了コード: 0 は合格。1 は外れた箇所がある。2 は呼び出しの誤りか、読むファイルがない
// 結果の形は、リファレンス references/仕分けの JSON の形.md が書く。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath } from './e2e-layout.mjs';

export const SKILL = 'automating-e2e-test-execution';
// 落ちた実行の output は、定義 assets/e2e-layout.json の work/results/** の下のパスとする。
const RESULTS_DIR = e2ePath('.', 'work/results/**');
export const KINDS = ['コードの誤り', '準備の不足', '時々落ちる', 'アプリの不具合', '保留(テストケースの修正の提案)', '保留(設計書への質問)'];
export const POINTS = ['操作する人', '事前データと場面', '手順のとおり', '確かめる文'];
export const MARKS = ['通った', '外れた', '見ていない'];
// 直したかが「はい」になる分類。ほかの分類は「不要」になる。
const FIXED = ['コードの誤り', '準備の不足', '時々落ちる'];
const PASSWORD_MARK = '<パスワードの字>';

// 中止の表示に写す理由と、ユーザーが次にすることの 2 行を標準エラーに出す。理由の文は、classify と fix で違う。
// detail は直す箇所の行、stage は結果の JSON の工程(読めないときは <工程> のまま)とする。
export function abortLines(mode, detail, stage) {
  const what = mode === 'classify' ? '分類の案' : mode === 'fix' ? '直し方の案' : '分類の案か直し方の案';
  console.error(`理由: ${what}が確かめに合わない(${detail})。\nユーザーが次にすること: 標準エラーの行が指す根拠のファイルか、場所のファイル \`cases/${stage || '<工程>'}/テストケースの場所.txt\` が指す元の md を直してから、もう一度実行する。`);
}
const usage = (m, fix, mode, stage) => {
  console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`);
  abortLines(mode, `呼び出しの誤り: ${m}`, stage);
  process.exit(2);
};
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
const text = (v) => typeof v === 'string' && v.trim() !== '';

// 元の md の最初の表の列「ID」の値を、上から集める。ID の列がないときは null。列が足りない行の ID は空の字にする。
export function mdIds(mdText) {
  const lines = mdText.split(/\r?\n/);
  const head = lines.findIndex((l) => l.trim().startsWith('|') && l.split('|').map((c) => c.trim()).includes('ID'));
  if (head < 0) return null;
  const col = lines[head].split('|').map((c) => c.trim()).indexOf('ID');
  const ids = [];
  for (let i = head + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) ids.push((lines[i].split('|')[col] ?? '').trim());
  return ids;
}

// 根拠 { file, line, quote } の行が、quote の字を持つかを確かめる。file は、e2e のフォルダからのパス、アプリのリポジトリからのパス、絶対パスの順に探す。
// 伏せて読んだ字「<パスワードの字>」を含む引用は、その字で分けた部分が、行の中に引用の順にあればよい。
function checkEvidence(ev, e2e, where, errors) {
  if (!ev || typeof ev !== 'object' || !text(ev.file) || !Number.isInteger(ev.line) || ev.line < 1 || !text(ev.quote)) {
    ng(errors, where, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(1 以上の整数)と、その行にある字 quote の 3 つにする');
    return;
  }
  const full = [path.resolve(e2e, ev.file), path.resolve(e2e, '..', ev.file)].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!full) { ng(errors, where, `根拠のファイル ${ev.file} がない`, 'file を、e2e のフォルダかアプリのリポジトリからのパスで、あるファイルにする'); return; }
  const line = fs.readFileSync(full, 'utf8').split(/\r?\n/)[ev.line - 1];
  if (line === undefined) { ng(errors, where, `${ev.file} に ${ev.line} 行目がない`, `line を、${ev.file} の行の数以下にする`); return; }
  const parts = ev.quote.split(PASSWORD_MARK).filter((s) => s !== '');
  // 分けた部分を、行の中で引用の順に探す。伏せた字のほかの字が 2 字より少ない引用は、どの行にも当たりうるので受けない。
  let at = 0;
  const inOrder = parts.every((p) => { const i = line.indexOf(p, at); if (i < 0) return false; at = i + p.length; return true; });
  if (parts.join('').length < 2 || !inOrder) ng(errors, where, `${ev.file} の ${ev.line} 行目が、引用「${ev.quote}」を持たない`, `quote を、${ev.file} の ${ev.line} 行目にある 2 字以上の字にするか、line を、引用がある行にする`);
}
function checkEvidenceList(list, e2e, where, errors) {
  if (!Array.isArray(list) || list.length === 0) { ng(errors, where, '根拠が 1 件もない', '確かめた場所を { file, line, quote } の配列で 1 件以上書く'); return; }
  list.forEach((ev, k) => checkEvidence(ev, e2e, `${where}.根拠[${k}]`, errors));
}

// 定義の置き場の path(<…> と末尾の **)を、e2e のフォルダからの相対のパスに当てる正規表現にする。values の <名前> は、その値の字に当てる。
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
const placeRe = (p, values) => new RegExp(`^${p.split(/(<[^>]+>|\*\*)/).map((x) => {
  if (x === '**') return '.+';
  const name = x.match(/^<([^>]+)>$/)?.[1];
  if (name === undefined) return esc(x);
  return values[name] !== undefined ? esc(values[name]) : '[^/]+';
}).join('')}$`);
// パスに当たる置き場のうち、いちばん細かい置き場(型の <…> と ** の数が少なく、型のほかの字が長い置き場)を返す。lib/data.ts は、lib/<部品>.ts でなく lib/data.ts の置き場に当てる。
// 絶対パスと、..、.、空の区切りを持つパスは、どの置き場にも当てない。
export function placeOf(file, values = {}) {
  if (typeof file !== 'string' || path.isAbsolute(file) || file.split('/').some((x) => x === '..' || x === '.' || x === '')) return null;
  const wild = (p) => (p.match(/<[^>]+>|\*\*/g) ?? []).length;
  const literal = (p) => p.replace(/<[^>]+>|\*\*/g, '').length;
  return layout.places.filter((p) => placeRe(p.path, values).test(file)).sort((a, b) => wild(a.path) - wild(b.path) || literal(b.path) - literal(a.path))[0] ?? null;
}
// このスキルが作るか書き換える置き場に当たるかを見る。project が true のときは、持ち主がプロジェクトの置き場だけに限る。
export function writable(file, project = false, values = {}) {
  const p = placeOf(file, values);
  return Boolean(p) && (p.create.includes(SKILL) || p.rewrite.includes(SKILL)) && (!project || p.owner === 'プロジェクト');
}

export function checkClassify(r, e2e, ids, errors) {
  if (!Array.isArray(r.行)) { ng(errors, '行', '欄「行」が配列でない', '落ちたテスト 1 件ごとの組を、欄「行」の配列に並べる'); return; }
  r.行.forEach((row, k) => {
    const where = `行[${k}](${row?.ID ?? 'ID なし'})`;
    if (!ids.includes(row?.ID)) ng(errors, where, `ID「${row?.ID}」が元の md の列「ID」にない`, 'ID を、元の md の列「ID」の値にする');
    if (!text(row?.落ちた実行) || !row.落ちた実行.startsWith(RESULTS_DIR) || row.落ちた実行.split('/').includes('..')) ng(errors, where, '落ちた実行が work/results/ で始まるパスでない', '落ちた実行を、実行の結果の要約の output のパスにする');
    if (!KINDS.includes(row?.分類)) ng(errors, where, `分類「${row?.分類}」が ${KINDS.join('、')} のどれでもない`, `分類を、${KINDS.join('、')} のどれかにする`);
    if (!text(row?.原因)) ng(errors, where, '原因がない', '原因に、アプリの動作か、落ちたときに画面で起きたことを書く');
    const pt = row?.['4 点の点検'] ?? {};
    for (const p of POINTS) if (!MARKS.includes(pt[p])) ng(errors, where, `4 点の点検の「${p}」が ${MARKS.join('、')} のどれでもない`, `「${p}」を、${MARKS.join('、')} のどれかにする`);
    checkEvidenceList(row?.根拠, e2e, where, errors);
    const out = POINTS.filter((p) => pt[p] === '外れた');
    if (row?.分類 === 'アプリの不具合' && POINTS.some((p) => pt[p] !== '通った')) ng(errors, where, '分類がアプリの不具合なのに、4 点の点検に「通った」でない点がある', '4 点がすべて通ったときだけ、アプリの不具合にする');
    if (['コードの誤り', '準備の不足'].includes(row?.分類) && out.length === 0) ng(errors, where, `分類が${row.分類}なのに、4 点の点検に「外れた」点がない`, '外れた点を点検の結果に書くか、分類を見直す');
    if (row?.分類 === '保留(テストケースの修正の提案)') {
      if (row.提案 !== null && !['元の文', '直す案', '根拠'].every((x) => text(row.提案?.[x]))) ng(errors, where, '提案が、元の文、直す案、根拠の 3 つを持たない', '提案を { 元の文, 直す案, 根拠 } にするか、突き合わせに同じ行があるときは null にする');
    } else if (row?.提案 !== null) ng(errors, where, '分類が保留(テストケースの修正の提案)でないのに、提案が null でない', '提案を null にする');
    if (pt.確かめる文 === '外れた') {
      if (!text(row?.変える前の確かめる文) || typeof row?.照らした期待結果の番号 !== 'string' || !/^\d+$/.test(row.照らした期待結果の番号)) ng(errors, where, '確かめる文が外れたのに、変える前の確かめる文か、照らした期待結果の番号(数字の字)がない', '落ちた expect の文と、それが確かめる期待結果の番号を書く');
    } else if (row?.変える前の確かめる文 !== null || row?.照らした期待結果の番号 !== null) ng(errors, where, '確かめる文が外れていないのに、変える前の確かめる文か、照らした期待結果の番号が null でない', '2 つを null にする');
  });
  const want = r.行.filter((x) => x?.分類 === 'アプリの不具合').map((x) => x.ID).sort();
  const got = Array.isArray(r.判定にかける行) ? [...r.判定にかける行].sort() : null;
  if (!got || got.length !== want.length || got.some((v, i) => v !== want[i])) ng(errors, '判定にかける行', `判定にかける行(${got ? got.join('、') || 'なし' : '配列でない'})が、分類がアプリの不具合の行の ID(${want.join('、') || 'なし'})と同じでない`, '判定にかける行を、分類がアプリの不具合の行の ID の配列にする');
}

// 直すファイルにしてよい置き場(lib/ の部品のほか)。突き合わせは欄「追加する提案」から、仕分けは欄「仕分けの行」から、スクリプト write-case-files.mjs が今の全文に行を追加して書くので、直すファイルに入れない。
const FIX_PLACES = ['cases/<工程>/<工程>-<ID>.e2e.ts', 'cases/<工程>/テストデータの計画.md'];
const FIX_NOT = ['cases/<工程>/突き合わせ.md', 'cases/<工程>/仕分け.md'];
// 仕分けの行の欄。write-case-files.mjs が仕分けの表の列に並べるので、リファレンス references/書くファイルの形.md の「仕分けの雛形」の章の 11 列の名前と順と同じにする。
export const TRIAGE_COLS = ['ID', '落ちた実行', '分類', '原因', '4 点の点検', '判定(はいの数/人数)', '根拠', '直したファイル', '直したか', '変える前の確かめる文', '変えた後の確かめる文'];
const PROPOSAL_KEYS = ['ID', '元の文', '直す案', '根拠'];

export function checkFix(r, e2e, ids, errors) {
  const values = { 工程: r.工程 };
  const files = Array.isArray(r.直すファイル) ? r.直すファイル : null;
  if (!files) ng(errors, '直すファイル', '欄「直すファイル」が配列でない', '直すファイルを { パス, ID, 根拠, 全文 } の配列にする(0 件のときは [])');
  (files ?? []).forEach((f, k) => {
    const where = `直すファイル[${k}](${f?.パス ?? 'パスなし'})`;
    if (!text(f?.パス) || !writable(f.パス, false, values)) ng(errors, where, `パス「${f?.パス}」が、定義 assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない`, 'パスを、e2e のフォルダからの相対のパスで、このスキルが作るか書き換える置き場にする');
    else {
      const place = placeOf(f.パス, values).path;
      if (FIX_NOT.includes(place)) ng(errors, where, `パス「${f.パス}」は突き合わせか仕分けなので、直すファイルに入れられない`, '突き合わせに追加する行は欄「追加する提案」に、仕分けに追加する行は欄「仕分けの行」に書き、このパスを直すファイルから外す');
      else if (!FIX_PLACES.includes(place) && !place.startsWith('lib/')) ng(errors, where, `パス「${f.パス}」が、テストのファイル、lib/ の部品、テストデータの計画のどれでもない`, 'パスを、cases/<工程>/<工程>-<ID>.e2e.ts か、lib/ の部品か、cases/<工程>/テストデータの計画.md にする');
    }
    if (!Array.isArray(f?.ID) || f.ID.length === 0 || f.ID.some((id) => !ids.includes(id))) ng(errors, where, 'ID が、元の md の列「ID」の値の 1 件以上の配列でない', 'ID を、そのファイルを直す理由の行の ID の配列にする');
    if (!text(f?.全文)) ng(errors, where, '全文が空でない文字でない', '全文に、そのファイルに書く中身の全文を書く');
    checkEvidenceList(f?.根拠, e2e, where, errors);
  });
  const adds = Array.isArray(r.追加する提案) ? r.追加する提案 : null;
  if (!adds) ng(errors, '追加する提案', '欄「追加する提案」が配列でない', '追加する提案を { ID, 元の文, 直す案, 根拠 } の配列にする(0 件のときは [])');
  (adds ?? []).forEach((a, k) => {
    const where = `追加する提案[${k}](${a?.ID ?? 'ID なし'})`;
    const missing = PROPOSAL_KEYS.filter((x) => !text(a?.[x]));
    if (missing.length > 0) ng(errors, where, `欄 ${missing.join('、')} が空でない文字でない`, `${PROPOSAL_KEYS.join('、')}の 4 つを、空でない文字にする`);
    if (text(a?.ID) && !ids.includes(a.ID)) ng(errors, where, `ID「${a.ID}」が元の md の列「ID」にない`, 'ID を、元の md の列「ID」の値にする');
  });
  const paths = (files ?? []).map((f) => f?.パス);
  const parts = Array.isArray(r.改造した部品) ? r.改造した部品 : null;
  if (!parts) ng(errors, '改造した部品', '欄「改造した部品」が配列でない', '改造した部品を { パス, 何を調べて書いたか } の配列にする(0 件のときは [])');
  (parts ?? []).forEach((p, k) => {
    const where = `改造した部品[${k}](${p?.パス ?? 'パスなし'})`;
    if (!text(p?.パス) || !writable(p.パス, true, values)) ng(errors, where, `パス「${p?.パス}」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない`, 'パスを、このスキルが改造してよいプロジェクトの部品のパスにする');
    else if (!paths.includes(p.パス)) ng(errors, where, `パス「${p.パス}」が、直すファイルにない`, '改造した部品を、直すファイルにも入れる');
    if (!text(p?.何を調べて書いたか)) ng(errors, where, '何を調べて書いたかがない', '何を調べて書いたかを 1 行で書く');
  });
  for (const f of paths) if (text(f) && writable(f, true, values) && !(parts ?? []).some((p) => p?.パス === f)) ng(errors, `直すファイル(${f})`, 'プロジェクトの部品を直すのに、改造した部品にない', 'その部品を、改造した部品に { パス, 何を調べて書いたか } で追加する');
  const rows = Array.isArray(r.仕分けの行) ? r.仕分けの行 : null;
  if (!rows) { ng(errors, '仕分けの行', '欄「仕分けの行」が配列でない', `今回追加する仕分けの行を、欄 ${TRIAGE_COLS.join('、')} を持つ組の配列にする`); return; }
  rows.forEach((row, k) => {
    const where = `仕分けの行[${k}](${row?.ID ?? 'ID なし'})`;
    const empty = TRIAGE_COLS.filter((c) => !text(row?.[c]));
    if (empty.length > 0) ng(errors, where, `欄 ${empty.join('、')} が空でない文字でない`, '仕分けの表の 11 列を、列の名前をそのまま欄の名前にして、空でない文字で書く(値のない列は「なし」)');
    if (!ids.includes(row?.ID)) ng(errors, where, `ID「${row?.ID}」が元の md の列「ID」にない`, 'ID を、元の md の列「ID」の値にする');
    if (!KINDS.includes(row?.分類)) { ng(errors, where, `分類「${row?.分類}」が ${KINDS.join('、')} のどれでもない`, `分類を、${KINDS.join('、')} のどれかにする`); return; }
    const want = FIXED.includes(row.分類) ? 'はい' : '不要';
    if (row.直したか !== want) ng(errors, where, `分類が${row.分類}なのに、直したかが「${row.直したか}」`, `直したかを「${want}」にする`);
    if (want === '不要' && row.直したファイル !== 'なし') ng(errors, where, '直したかが「不要」なのに、直したファイルが「なし」でない', '直したファイルを「なし」にする');
    if (want === 'はい' && !paths.includes(row.直したファイル)) ng(errors, where, `直したファイル「${row.直したファイル}」が、直すファイルにない`, '直したファイルを、直すファイルのパスのどれかにする');
  });
}

export function main(argv) {
  const [mode, dir, json] = argv;
  if (argv.length !== 3 || !['classify', 'fix'].includes(mode)) usage('引数が足りないか、1 つ目が classify か fix でない', 'node check-triage-results.mjs <classify か fix> "<e2e のフォルダ>" "<結果の JSON>" の形で実行し直す', mode);
  let r;
  try { r = JSON.parse(fs.readFileSync(json, 'utf8')); } catch (e) { usage(`${json} を JSON として読めない(${e.code ?? e.message})`, '結果の JSON を書く step で、リファレンス references/仕分けの JSON の形.md の形の JSON を書き直す', mode); }
  if (!text(r?.工程)) usage(`${json} に欄「工程」がない`, '欄「工程」に、確定した依頼の工程を書く', mode);
  const place = e2ePath(dir, 'cases/<工程>/テストケースの場所.txt', { 工程: r.工程 });
  let md;
  try { md = fs.readFileSync(fs.readFileSync(place, 'utf8').split('\n')[0].trim(), 'utf8'); } catch (e) { usage(`${place} か、それが指す元の md を読めない(${e.code ?? e.message})`, 'e2e のフォルダと工程を確かめて実行し直す', mode, r.工程); }
  const ids = mdIds(md);
  if (!ids) usage('元の md の最初の表に列「ID」がない', '元の md を確かめる', mode, r.工程);
  const errors = [];
  (mode === 'classify' ? checkClassify : checkFix)(r, dir, ids, errors);
  for (const e of errors) console.error(e);
  if (errors.length === 0) console.log(`合格: ${mode} ${json}`);
  // 外れた箇所があるときは、直す箇所の行のすべてを「 / 」で並べて、中止の表示の理由に入れる。
  else abortLines(mode, errors.join(' / '), r.工程);
  return errors.length > 0 ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
