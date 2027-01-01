#!/usr/bin/env node
// 目的: 写真の確かめの結果を確定する。判定「崩れている」の指摘の番号を含むファイル(直す前に開けた画面を、直したあとに開けなかったときは、書いたすべてのファイル)を、書く前に取っておいた元のファイルに戻し、直した行.json から戻したファイルと、戻した番号の件(番号と指摘の識別コードと規則の件と、番号だけの前の形の件)を除き、写真の一覧.json に戻した番号とファイルを書く。写真の確かめをしていないときは、何もしない。戻すファイルが持つほかの番号も戻すので、その番号を持つほかのファイルも戻す。写しと記録をすべて読んで形を確かめ、直しを書いたあとに中身が変わったファイルがないときだけ戻し、戻した直後に読み直して、元の中身とバイト単位で同じかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/写真の一覧.json、写真の判定.json、直しの案.json、元のファイルの一覧.json、元のファイル/、直しの案の folder の直した行.json と、その target の一覧(指紋と規則を持つ件があるときだけ)。指摘を指すかの確かめのための 決まり/まとめ.sql/指摘の識別.sql。止まる理由と次にすることを決める 決まり/まとめ.sql/写真の確定の止まり.sql、決まり/まとめ.sql/写真の記録の読み.sql、shared/まとめ.sql/書いた中身.sql。形の確かめのための references/ の 写真の一覧.schema.json、写真の判定.schema.json、直しの案.schema.json、元のファイルの一覧.schema.json、直した行.schema.json(確かめる.mjs の形 がと一緒に読む)。部品の sarif-findings.js
// 書くもの: 戻したファイル(判定「崩れている」のファイルだけ)、直しの案の folder の 直した行.json(戻した分を除く)、その形を確かめるための <一時フォルダのパス>/直した行の候補.json、<一時フォルダのパス>/写真の一覧.json。標準出力に {"元に戻した番号", "元に戻したファイル"} の 1 行の JSON(戻す前から中身が元と同じで、書かなかったファイルがあるときは、欄「変更がないファイル」も持つ)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確定し、戻したファイルがない(写真の確かめをしていないときを含む)。5 は確定し、1 つ以上のファイルを元に戻した(画面に反映し直す)。2 は呼び出しの誤りか、読む JSON が形に合わないか、直した行.json の件が一覧の指摘とつながらないか、読めないか、戻せないか、想定していない誤り
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fixedLinks } from './sarif-findings.js';
import { judgeSync, runShape, writeChanged, 字を替える } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 止めるかと、止める理由、次にすること、終了コードは、決まりの .sql が決める。NUL と片方だけのサロゲートは、SQL を通すと欠けるので、私用領域の字に替えて渡し、戻す
function decide(rules, 材料) {
  const { 替える, 戻す } = 字を替える(材料);
  const sent = 替える(材料);
  const got = judgeSync({ rules: path.join(HERE, rules), inputs: { 材料: { 中身: sent } } });
  const [p] = got.問題;
  return p && 戻す({ reason: p.理由, next: p.直し方, code: p.終了, lines: got.出す物?.行 ?? [] });
}
const toError = (t) => Object.assign(new Error(t.reason), t, { 止める: true });
const halt = (t) => { if (t) throw toError(t); };
const stopIf = (材料) => halt(decide('決まり/まとめ.sql/写真の確定の止まり.sql', 材料));
const readStop = (材料) => halt(decide('決まり/まとめ.sql/写真の記録の読み.sql', 材料));

// 形のファイルに合うかで止める
const mustFit = (file, form, 次の材料) => readStop({ 道: file, 形: form, 外れ: runShape(path.join(スキル.dir(), 'references', `${form}.schema.json`), file), ...次の材料 });

// JSON を読む。読めない、JSON でない、形に合わない、で止める
// 次の材料: 次にすることの文を 決まり/まとめ.sql/写真の記録の読み.sql が選ぶための {記録, ファイル}
function readChecked(file, form, 次の材料) {
  let text, value;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { readStop({ 道: file, コード: String(e.code), ...次の材料 }); }
  try { value = JSON.parse(text); } catch (e) { readStop({ 道: file, 誤り: e.message, ...次の材料 }); }
  mustFit(file, form, 次の材料);
  return value;
}

function stop(t) {
  for (const l of t.lines) console.error(l);
  console.error(止まる文(t.reason, t.next));
  process.exit(t.code);
}

// 直した行の件が、target の一覧の同じ 1 件の指摘を、番号と指紋と規則で指すことを確かめる
function mustLink(rec, file) {
  const r = fixedLinks(rec);
  const t = decide('決まり/まとめ.sql/写真の確定の止まり.sql', { 段: 'つながり', 道: file, 先: rec.target, 結果: r.code });
  halt(t && { ...t, lines: r.lines });
}

// 直した指摘の番号(直しの案の files のうち、status が「書く」のファイルの fixes の番号)を、小さい順に返す
function fixedNumbers(draft) {
  const out = new Set();
  for (const f of draft.files ?? []) if (f.status === '書く') for (const x of f.fixes ?? []) out.add(x.number);
  return [...out].sort((a, b) => a - b);
}

// 元に戻す番号と、戻すファイルを決める。直す前に開けて、直したあとに開けなかった画面があるときは、直したすべての番号を戻す
export function decideRevert(list, judgement, draft) {
  const fixed = fixedNumbers(draft);
  const brokenAfter = list.直したあとに開けなかった画面.length > 0;
  const bad = new Set(brokenAfter ? fixed : (judgement?.判定 ?? []).filter((j) => j.判定 === '崩れている').flatMap((j) => j.指摘の番号));
  // 戻すファイルが持つほかの番号も戻すので、その番号を持つほかのファイルも戻すために、増えなくなるまで繰り返す
  let files = [];
  for (let n = -1; n !== files.length;) {
    n = files.length;
    files = (draft.files ?? []).filter((f) => f.status === '書く' && (f.fixes ?? []).some((x) => bad.has(x.number)));
    files.forEach((f) => (f.fixes ?? []).forEach((x) => bad.add(x.number)));
  }
  // 戻した番号を、直しの報告で読みやすいように小さい順に並べる
  const numbers = [...new Set(files.flatMap((f) => (f.fixes ?? []).map((x) => x.number)))].sort((a, b) => a - b);
  return { files, numbers };
}

export function settle(tmp) {
  const listPath = path.join(tmp, '写真の一覧.json');
  const list = readChecked(listPath, '写真の一覧');
  const planPath = path.join(tmp, '直しの案.json');
  const draft = readChecked(planPath, '直しの案', { 記録: '直しの案' });
  if (!list.確かめる || fixedNumbers(draft).length === 0) return { 元に戻した番号: [], 元に戻したファイル: [] };
  let judgement = null;
  if (fs.existsSync(path.join(tmp, '写真の判定.json'))) judgement = readChecked(path.join(tmp, '写真の判定.json'), '写真の判定', { 記録: '写真の判定' });
  const { files, numbers } = decideRevert(list, judgement, draft);
  // 戻す前から中身が元と同じで、書かなかったファイル
  const unchanged = [];
  if (files.length > 0) {
    const backupList = path.join(tmp, '元のファイルの一覧.json');
    const backups = readChecked(backupList, '元のファイルの一覧', { 記録: '元のファイルの一覧', ファイル: files.map((f) => f.path) });
    const record = path.join(draft.folder, '直した行.json');
    // 途中のファイルで止まらないように、写しと記録をすべて読んでから戻す
    const rec = fs.existsSync(record) ? readChecked(record, '直した行', { 記録: '直した行' }) : null;
    if (rec) mustLink(rec, record);
    const originals = files.map((f) => {
      const b = backups.find((x) => x.path === f.path);
      stopIf({ 段: '写しなし', 道: backupList, 先: f.path, 写しのある道: backups.map((x) => x.path) });
      let original;
      try { original = fs.readFileSync(b.backup); } catch (e) { stopIf({ 段: '写し読めない', 道: f.path, 先: b.backup, コード: String(e.code) }); }
      // 直しを書いたあとに人が直した中身は、元に戻す処理で消さないように、書いた中身のままのファイルだけを戻す
      const now = fs.readFileSync(f.path);
      stopIf({ 段: '変わった', 道: f.path, 先: b.backup, 書いた: b.written, 元と同じ: now.equals(original), 今: crypto.createHash('sha256').update(now).digest('hex') });
      return [f.path, original];
    });
    for (const [file, body] of originals) if (!writeChanged(file, body)) unchanged.push(file);
    if (rec) {
      rec.files = rec.files.filter((x) => !files.some((f) => f.path === x.path));
      rec.fixed_numbers = rec.fixed_numbers.filter((x) => !numbers.includes(typeof x === 'object' ? x.number : x));
      // 形に外れた記録で、前の記録を置き換えないために、一時フォルダの候補を形とつながりで確かめてから書く
      const candidate = path.join(tmp, '直した行の候補.json');
      const body = `${JSON.stringify(rec, null, 2)}\n`;
      writeChanged(candidate, body);
      mustFit(candidate, '直した行');
      mustLink(rec, candidate);
      if (!writeChanged(record, body)) unchanged.push(record);
    }
  }
  list.元に戻した番号 = numbers;
  list.元に戻したファイル = files.map((f) => f.path);
  writeChanged(listPath, `${JSON.stringify(list, null, 2)}\n`);
  mustFit(listPath, '写真の一覧');
  return { 元に戻した番号: numbers, 元に戻したファイル: list.元に戻したファイル, ...(unchanged.length ? { 変更がないファイル: unchanged } : {}) };
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) stop(decide('決まり/まとめ.sql/写真の確定の止まり.sql', { 段: '引数' }));
  try {
    const r = settle(argv[0]);
    process.stdout.write(`${JSON.stringify(r)}\n`);
    const t = decide('決まり/まとめ.sql/写真の確定の止まり.sql', { 段: '戻した', ファイル: r.元に戻したファイル });
    if (t) stop(t);
  } catch (e) {
    // 決まりで止めた誤りと、書けないか書いた中身が違う誤り(writeChanged)は、理由と次にすることを持つ。ほかは、想定していない誤りとして、起きた場所を 1 つだけ出す
    let t = e?.止める || e?.reason && e?.next ? e : null;
    if (!t) {
      const at = /\n\s+at /.test(String(e && e.stack)) ? e.stack.split('\n').find((l) => /^\s+at /.test(l)).trim() : null;
      t = { ...decide('決まり/まとめ.sql/写真の記録の読み.sql', { 想定外: String((e && e.message) || e), 名: 'settle-photo-check.mjs' }), lines: at ? [`誤りの場所: ${at}`] : [] };
    }
    stop({ ...t, reason: decide('決まり/まとめ.sql/写真の確定の止まり.sql', { 段: '確定できない', 道: t.reason }).reason });
  }
}

if (直接か(import.meta.url)) main(process.argv.slice(2));
