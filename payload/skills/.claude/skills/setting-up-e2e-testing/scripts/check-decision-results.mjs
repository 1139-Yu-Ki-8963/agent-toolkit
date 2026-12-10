#!/usr/bin/env node
// 目的: SKILL.md の決める手順(調べた結果、テストデータの計画、準備のファイルの決定、突き合わせの下書き)が書いた結果の JSON を、形、選択肢、根拠の行の引用、件数、結果の間の食い違いで確かめる
// 引数: <survey か plan か prep か draft> "<アプリのリポジトリのパス>" "<結果の JSON>" ["<元のテストケースの md>"](plan と draft は元の md が要る)
// 読むもの: 結果の JSON、結果の根拠が指すファイル、<アプリのリポジトリのパス>/e2e の下のファイル、元のテストケースの md
// 書くもの: なし(外れた箇所を、直す箇所と直し方を添えて標準エラーに出す)
// 終了コード: 0 は合格。1 は外れた箇所があるか、結果が「決まらない」を持つ。2 は呼び出しの誤りか、読むファイルがない
// 結果の形は、このファイルの定数 SHAPES が決め、同じ形をリファレンス references/決めた結果の JSON の形.md が書く(テストが 2 つの選択肢の一致を確かめる)。形は、閉じた選択肢の欄、根拠(file、line、quote)の欄、文の欄のどれかだけを持つ。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 決める step が、値を決められないときに書く語。結果がこの語を 1 つでも持つと、確かめる step が中止する
export const UNDECIDED = '決まらない';
// 4 つの結果の形を 1 か所で決め、SKILL.md の step と、このスクリプトのテストが同じ形を使うため。閉じた選択肢は、決められないときの語を持つ
export const SHAPES = {
  survey: { 実行の種類: ['md ありの実行', '土台の実行', UNDECIDED] },
  plan: { 作るデータなしの値: 'なし' },
  prep: {},
  draft: { 種類: ['一致', '値を決めていない', 'できない', '不一致', UNDECIDED] },
};
// アプリの標準の文書の名前。リポジトリの直下にあるものは、すべて読む決まりなので、結果と一致するかを見る
export const STANDARD_DOCS = ['CLAUDE.md', 'AGENTS.md', 'README.md'];
const PASSWORD_MARK = '<パスワードの字>';

const usage = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
const exists = (p) => fs.existsSync(p);

// 元の md の最初の表の列「ID」の値を上から集める。ID の列を持たない md は、呼び出しの誤りとする
export function mdIds(mdText) {
  const lines = mdText.split(/\r?\n/);
  const head = lines.findIndex((l) => l.trim().startsWith('|') && l.split('|').map((c) => c.trim()).includes('ID'));
  if (head < 0) return null;
  const col = lines[head].split('|').map((c) => c.trim()).indexOf('ID');
  const ids = [];
  for (let i = head + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) ids.push(lines[i].split('|')[col].trim());
  return ids;
}

// 外れた箇所の 1 行を足す。where は直す箇所(結果の JSON の欄か行)、what は外れた中身、fix は直し方
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);

// 根拠 { file, line, quote } の行が、quote の文字を持つかを確かめる。伏せた字を含む引用は、伏せた字で分けた部分がすべて行にあればよい
function checkEvidence(ev, baseDir, where, errors) {
  if (!ev || typeof ev !== 'object' || !ev.file || !Number.isInteger(ev.line) || !ev.quote) {
    ng(errors, where, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(整数)と、その行にある字 quote の 3 つにする');
    return;
  }
  const full = path.resolve(baseDir, ev.file);
  if (!exists(full)) { ng(errors, where, `根拠のファイル ${ev.file} がない`, `file を、${baseDir} からのパスで、あるファイルにする`); return; }
  const text = fs.readFileSync(full, 'utf8').split(/\r?\n/)[ev.line - 1];
  if (text === undefined) { ng(errors, where, `${ev.file} に ${ev.line} 行目がない`, `line を、${ev.file} の行の数以下にする`); return; }
  const parts = ev.quote.split(PASSWORD_MARK).filter((s) => s !== '');
  if (!parts.every((s) => text.includes(s))) ng(errors, where, `${ev.file} の ${ev.line} 行目が、引用「${ev.quote}」を持たない`, `quote を、${ev.file} の ${ev.line} 行目にある字にするか、line を、引用がある行にする`);
}

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function checkSurvey(r, repo, errors) {
  const kinds = SHAPES.survey.実行の種類.filter((k) => k !== UNDECIDED);
  if (!SHAPES.survey.実行の種類.includes(r.実行の種類)) ng(errors, '実行の種類', `実行の種類が ${kinds.join('か')} でない`, `実行の種類を、${kinds.join('か')} のどちらかにする`);
  if (typeof r.工程 !== 'string' || r.工程 === '') ng(errors, '工程', '工程が空', '工程を、元の md の工程(土台の実行は「土台」)にする');
  const base = r.実行の種類 === '土台の実行';
  if (base) {
    if (r.工程 !== '土台') ng(errors, '工程', '土台の実行の工程が「土台」でない', '工程を「土台」にする');
    for (const k of ['元の md の絶対パス', '場所のファイルのパス']) if (r[k] !== 'なし') ng(errors, k, `土台の実行の ${k} が「なし」でない`, `${k} を「なし」にする`);
  } else {
    if (!path.isAbsolute(String(r['元の md の絶対パス'])) || !exists(r['元の md の絶対パス'])) ng(errors, '元の md の絶対パス', '元の md の絶対パスが、絶対パスでないか、ファイルがない', '元の md の絶対パスを、依頼のテストケースの md の、あるファイルの絶対パスにする');
    const place = path.join(repo, 'e2e', 'cases', String(r.工程), 'テストケースの場所.txt');
    if (r.場所のファイルのパス !== place) ng(errors, '場所のファイルのパス', `場所のファイルのパスが ${place} でない`, `場所のファイルのパスを ${place} にする`);
  }
  if (!Array.isArray(r.標準の文書)) { ng(errors, '標準の文書', '標準の文書が配列でない', '標準の文書を、読んだファイルの名前の配列にする'); return; }
  for (const d of r.標準の文書) if (!STANDARD_DOCS.includes(d)) ng(errors, '標準の文書', `標準の文書 ${d} が ${STANDARD_DOCS.join('、')} のどれでもない`, `${d} を消し、${STANDARD_DOCS.join('、')} のうち、リポジトリの直下にあるファイルだけを並べる`);
  const present = STANDARD_DOCS.filter((d) => exists(path.join(repo, d)));
  if (!sameList([...r.標準の文書].sort(), [...present].sort())) ng(errors, '標準の文書', `標準の文書が、リポジトリの直下にあるファイル(${present.join('、') || 'なし'})と同じでない`, `標準の文書を、${present.join('、') || '空の配列'} にする`);
  if (!Array.isArray(r.読まなかった範囲)) ng(errors, '読まなかった範囲', '読まなかった範囲が配列でない', '読まなかった範囲を、配列(なければ空の配列)にする');
}

function checkPlan(r, repo, ids, errors) {
  if (!Array.isArray(r.行)) { ng(errors, '行', '行が配列でない', '行を、元の md の行の順に 1 件ずつ並べた配列にする'); return; }
  if (!sameList(r.行.map((x) => x.ID), ids)) ng(errors, '行の ID', '行の ID が、元の md の ID と、件数か並びで違う', `行を、元の md の ID(${ids.join('、')})の順に 1 件ずつ並べる`);
  for (const x of r.行) {
    const where = `行 ${x.ID}`;
    for (const k of ['作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture']) if (typeof x[k] !== 'string' || x[k] === '') ng(errors, where, `列「${k}」が空`, `列「${k}」に、値か「なし」を書く`);
    if (x.作るデータ === SHAPES.plan.作るデータなしの値) {
      for (const k of ['作るとき', '消すとき', '消し方', 'fixture']) if (x[k] !== 'なし') ng(errors, where, `作るデータが「なし」なのに、列「${k}」が「なし」でない`, `列「${k}」を「なし」の 2 字だけにするか、作るデータを書く`);
    } else checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
  }
}

function checkPrep(r, repo, errors) {
  const e2e = path.join(repo, 'e2e');
  if (!Array.isArray(r.書いたファイル) || r.書いたファイル.length === 0) ng(errors, '書いたファイル', '書いたファイルが空', '書いたファイルを、e2e/ からのパスの配列にする');
  else for (const f of r.書いたファイル) if (!exists(path.join(e2e, f))) ng(errors, '書いたファイル', `書いたファイル ${f} が e2e/ にない`, `${f} を、e2e/ にあるファイルのパスにするか、そのファイルを書く`);
  if (typeof r.addedInTest !== 'boolean') ng(errors, 'addedInTest', 'addedInTest が真偽でない', 'addedInTest を、lib/users.mjs の ADDED_IN_TEST と同じ true か false にする');
  const loc = r.locale;
  if (!loc || !loc.value) ng(errors, 'locale', 'locale の値がない', 'locale の value に、e2e.config.ts の web の locale の値を書く');
  else {
    checkEvidence({ file: loc.file, line: loc.line, quote: loc.quote }, e2e, 'locale の根拠', errors);
    if (loc.quote && !loc.quote.includes(loc.value)) ng(errors, 'locale', 'locale の引用が、値を持たない', 'quote を、value を含む行の字にする');
  }
  const users = path.join(e2e, 'lib', 'users.mjs');
  if (exists(users) && typeof r.addedInTest === 'boolean') {
    const m = fs.readFileSync(users, 'utf8').match(/const ADDED_IN_TEST = (true|false);/);
    if (!m) ng(errors, 'lib/users.mjs', 'lib/users.mjs に「const ADDED_IN_TEST = true か false;」の行がない', 'lib/users.mjs に、その行を書く');
    else if ((m[1] === 'true') !== r.addedInTest) ng(errors, 'addedInTest', `addedInTest が lib/users.mjs の ADDED_IN_TEST(${m[1]})と違う`, `addedInTest を ${m[1]} にするか、lib/users.mjs の ADDED_IN_TEST を直す`);
  }
}

function checkDraft(r, repo, ids, errors) {
  if (!Array.isArray(r.行)) { ng(errors, '行', '行が配列でない', '行を、元の md の行の順に 1 件ずつ並べた配列にする'); return; }
  if (!sameList(r.行.map((x) => x.ID), ids)) ng(errors, '行の ID', '行の ID が、元の md の ID と、件数か並びで違う', `行を、元の md の ID(${ids.join('、')})の順に 1 件ずつ並べる`);
  const kinds = SHAPES.draft.種類.filter((k) => k !== UNDECIDED);
  for (const x of r.行) {
    const where = `行 ${x.ID}`;
    if (!SHAPES.draft.種類.includes(x.種類)) { ng(errors, where, `種類が ${kinds.join('、')} のどれでもない`, `種類を ${kinds.join('、')} のどれかにする`); continue; }
    if (typeof x.試しを書く !== 'boolean') ng(errors, where, '試しを書くが真偽でない', '試しを書くを true か false にする');
    if (x.種類 === '値を決めていない' && x.試しを書く === true) ng(errors, where, '値を決めていない行に試しを書く', '試しを書くを false にする');
    if (x.種類 === '不一致' || x.種類 === 'できない') {
      if (typeof x.アプリの実際 !== 'string' || x.アプリの実際 === '' || x.アプリの実際 === 'なし') ng(errors, where, `種類が ${x.種類} なのに、アプリの実際が空か「なし」`, 'アプリの実際に、アプリが実際にする振る舞いを書く');
      checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
    }
  }
}

// 結果の中で、値が「決まらない」の箇所を集める(欄の名前の道筋を where に持つ)
function findUndecided(v, where, out) {
  if (v === UNDECIDED) out.push(where);
  else if (Array.isArray(v)) v.forEach((x, i) => findUndecided(x, `${where}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) findUndecided(x, where ? `${where}.${k}` : k, out);
}

export function check(kind, repo, result, ids) {
  const errors = [];
  const undecided = [];
  findUndecided(result, '', undecided);
  if (undecided.length > 0) {
    for (const w of undecided) ng(errors, w, `値が「${UNDECIDED}」で、決めていない`, '決めるのに要る材料(テストケースの md、アプリのコード、アプリの文書)を足して、決める step からやり直す');
    return errors;
  }
  if (kind === 'survey') checkSurvey(result, repo, errors);
  else if (kind === 'plan') checkPlan(result, repo, ids, errors);
  else if (kind === 'prep') checkPrep(result, repo, errors);
  else checkDraft(result, repo, ids, errors);
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [kind, repo, jsonPath, mdPath] = process.argv.slice(2);
  if (!Object.keys(SHAPES).includes(kind) || !repo || !jsonPath) usage('引数が足りないか、結果の種類が違う', 'node check-decision-results.mjs <survey か plan か prep か draft> "<アプリのリポジトリのパス>" "<結果の JSON>" ["<元の md>"] の形で実行し直す');
  let result;
  try { result = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { usage(`結果の JSON を読めない: ${jsonPath}(${e.message})`, '結果の JSON を、リファレンス「決めた結果の JSON の形」の形で書き直して、パスを渡し直す'); }
  let ids = null;
  if (kind === 'plan' || kind === 'draft') {
    if (!mdPath) usage(`${kind} は元のテストケースの md が要る`, '4 つ目の引数に元の md のパスを渡して実行し直す');
    try { ids = mdIds(fs.readFileSync(mdPath, 'utf8')); } catch { usage(`元の md を読めない: ${mdPath}`, '元の md のパスを直して実行し直す'); }
    if (!ids) usage(`元の md に列「ID」の表がない: ${mdPath}`, 'designing-black-box-test-cases で、列「ID」を持つテストケースの表を持つ md に作り直してから実行し直す');
  }
  const errors = check(kind, path.resolve(repo), result, ids);
  for (const m of errors) console.error(m);
  process.exit(errors.length > 0 ? 1 : 0);
}
