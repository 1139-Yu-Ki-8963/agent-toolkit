#!/usr/bin/env node
// 目的: 入力の定義の JSON を確かめ、定義のパスの形に、業務のページと業務の名前から決めた値を当てて、読むファイルと見出し(確定した置き場)と、工程のテストの決めごとを確定する。読む範囲を、実行者の選び方で変えないようにする。
// 引数: "<一時フォルダのパス>" "<作業フォルダ>" "<この定義のファイル>" "<業務の名前>" "<工程(結合か総合)>" [--request "<依頼の文面>"] [--value "{名前}=中身"]...
// 読むもの: 入力の定義、資料のフォルダの下のファイル、assets/シナリオに要る情報の項目.json、../共通/assets/テストの決めごと.json、この 3 つの形のファイル(references/ の下の、同じ名前の .schema.json)、確かめる.mjs が読む Ajv 一式、<一時フォルダのパス>/値の選び.json(実行者が候補から選んだ値。[{"値": "{名前}", "選び": [{"中身": "…", "使う": "はい|いいえ", "理由": "…", "根拠": [{"ファイル": "…", "行": 1}]}]}])
// 書くもの: 確定できたときだけ <一時フォルダのパス>/置き場.json。標準出力に、確定した結果か、選ぶ候補の JSON を 1 つ出す
// 終了コード: 0 は確定した。1 は定義に外れがある(全件を標準エラーに出す)。6 は値の選びに外れがある(実行者が値の選び.json を直す。全件を標準エラーに出す)。2 は引数の誤りか、定義かスキルのファイルか Ajv 一式を読めない。3 は実行者が値を候補から選ぶ必要がある(標準出力に候補)。4 はチャットで渡す値が足りない(標準出力に名前)。5 は無いと止める情報の資料が無い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeError, judgeSync, runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';
import { loadAjv } from '../../共通/scripts/shared/確かめる.mjs';
import { placesToHeadings, readHeadings, resolvePlace } from './places-to-headings.mjs';
import { cleanValue } from './read-request.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { 正規表現に逃がす } from '../../共通/scripts/shared/決まった値.mjs';

// 入力の定義の欄の名前と、欄が取る値。このスクリプトでは、ここだけに書く
const F = { chat: 'チャットで渡す情報', folders: '資料のフォルダ', values: 'パスの中の値', mapping: '資料との対応', rules: 'テストの決めごと' };
const HOW = { chat: 'チャットで渡す', page: '業務の流れのページから', all: 'フォルダにあるものを全部' };
const KINDS = ['業務の資料', '詳細設計'];
const PHASES = ['結合', '総合'];
// 業務の結果を変える条件の表を指す工程と情報。ここからだけ指すファイルは、業務のページに数えない
const CONDITION = { phase: '総合', info: '業務の結果を変える条件' };
const BUSINESS = '{業務}';

const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const ASSETS = path.join(REF, '..', 'assets');
const die = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); process.exit(code); };
// 業務の名前、スキルのファイル、入力の定義、値の選び、足りない値で止めるかと、その文と終了コードは、決まり/定義の止まり.sql が決める
function stop(material) {
  const { 問題: [bad], 出す物 } = judgeSync({ rules: fileURLToPath(new URL('決まり/定義の止まり.sql', import.meta.url)), inputs: { 材料: { 中身: material } }, 守る: ['材料'] });
  if (bad) die(bad.終了, bad.理由, bad.直し方);
  // 止まるときに標準出力へ出す値(足りない値の名前、値の候補)
  const { 出す, 終了 } = Object.values(出す物)[0] ?? {};
  if (!出す) return;
  process.stdout.write(JSON.stringify(出す, null, material.選ぶ ? 2 : 0) + '\n');
  process.exit(終了);
}
// スキルが持つ決まりの JSON を、形のファイルに合うかを確かめてから読む
const ref = (name) => {
  const file = スキル.part(path.join(ASSETS, `${name}.json`));
  const shape = checkShape(スキル.part(path.join(REF, `${name}.schema.json`)), file);
  stop({ スキルのファイル: { 道: file, code: shape.code, lines: shape.lines } });
  return JSON.parse(fs.readFileSync(file, 'utf8'));
};
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v !== '';
const nfc = (s) => String(s).normalize('NFC');
const slash = (p) => p.split(path.sep).join('/');
// 同じ {名前} が 1 つのパスに 2 回あっても、値を決める処理を 1 回にする
const holes = (p) => [...new Set(String(p).match(/\{[^{}]*\}/g) ?? [])];
// パスや名前の中の記号(かっこ、点など)が、正規表現の記号として働かないようにする

// パスの 1 区切りを正規表現にする。決まった値は文字のとおりに、決まっていない {名前} は取り出す組にする
function segmentRe(seg, fixed) {
  const names = [];
  // {名前} の所と文字のままの所を交互に取り出し、文字の所だけの記号を無効にする
  const body = nfc(seg).split(/(\{[^{}]*\})/).map((part, i) => {
    if (i % 2 === 0) return 正規表現に逃がす(part);
    if (fixed[part] !== undefined) return 正規表現に逃がす(nfc(fixed[part]));
    names.push(part);
    return '(.+?)';
  }).join('');
  // 名前の一部だけが当たるファイルを拾わないように、区切り 1 つの全体で比べる
  return { re: new RegExp(`^${body}$`), names };
}

// root の下で、パスの形に当たるファイルと、その形の {名前} に当たった中身を返す(名前の順)
export function matchFiles(root, pattern, fixed = {}) {
  const segs = pattern.split('/').filter((s) => s !== '' && s !== '.');
  let found = [{ dir: root, rel: [], got: {} }];
  segs.forEach((seg, i) => {
    const last = i === segs.length - 1;
    const { re, names } = segmentRe(seg, fixed);
    const next = [];
    for (const f of found) {
      let entries;
      // フォルダを読む順は OS で変わるので、名前の順にして、どの PC でも同じ結果にする
      try { entries = fs.readdirSync(f.dir).sort(); } catch { continue; }
      for (const name of entries) {
        const m = nfc(name).match(re);
        if (!m) continue;
        const full = path.join(f.dir, name);
        let st;
        try { st = fs.statSync(full); } catch { continue; }
        if (!(last ? st.isFile() : st.isDirectory())) continue;
        const got = { ...f.got };
        if (names.some((n, k) => got[n] !== undefined && got[n] !== m[k + 1])) continue;
        names.forEach((n, k) => { got[n] = m[k + 1]; });
        next.push({ dir: full, rel: [...f.rel, name], got });
      }
    }
    found = next;
  });
  return segs.length ? found.map((f) => ({ full: f.dir, rel: f.rel.join('/'), got: f.got })) : [];
}

function walk(dir) {
  let entries;
  // フォルダを読む順は OS で変わるので、名前の順にして、どの PC でも同じ結果にする
  try { entries = fs.readdirSync(dir).sort(); } catch { return []; }
  return entries.filter((n) => !n.startsWith('.') && n !== 'node_modules').flatMap((n) => {
    const full = path.join(dir, n);
    let st;
    try { st = fs.statSync(full); } catch { return []; }
    if (st.isDirectory()) return walk(full);
    // 見出しを読めるのは文字の資料だけなので、画像などを業務のページの候補に入れない
    return /\.(md|txt)$/i.test(n) ? [full] : [];
  });
}

// ファイルの最初の見出しから、通し番号と「の業務フロー」などの語尾を除いた名前と、その行
function pageTitle(file) {
  const h = readHeadings(fs.readFileSync(file, 'utf8')).headings[0];
  if (!h) return null;
  // 依頼の業務の名前は、章の番号も「の業務フロー」も持たないので、見出しから両方を外して比べる
  const name = h.名前.replace(/^\d+(?:[.-]\d+)*[.)]?\s+/, '').replace(/(?:の業務フロー|の業務の流れ|の業務|の流れ|のフロー)$/, '');
  return { name, line: h.開始 };
}

// 定義の形、名前、値、実在を確かめる。外れは errors に全件、知らない情報の名前は notices に積む
// 読むファイルの合否を、読むファイルの確かめ.sql に決めさせる。facts は、その段で調べた事実(中身で渡す)
const judgeFiles = (business, facts, values = {}) => judgeSync({ 守る: ['探し'], rules: fileURLToPath(new URL('決まり/読むファイルの確かめ.sql', import.meta.url)), inputs: { 業務: { 値: business }, ...Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, { 中身: v }])), ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { 値: String(v) }])) } });

// 入力の定義が形のファイルに合わない所を、Ajv の外れの全件で返す(止めるかは 読むファイルの確かめ.sql が決める)
function shapeOf(def) {
  let check;
  try {
    const { Ajv, addFormats, ajvKeywords } = loadAjv();
    const ajv = new Ajv({ strict: true, allErrors: true });
    addFormats(ajv);
    ajvKeywords(ajv);
    check = ajv.compile(JSON.parse(fs.readFileSync(スキル.part(path.join(REF, '入力の定義.schema.json')), 'utf8')));
  } catch (e) { die(2, `入力の定義の形を確かめられない(${e.message})`, '前提ツールの ajv、ajv-formats、ajv-keywords があるかを確かめてから、もう一度実行する'); }
  return check(def) ? [] : check.errors.map((e) => ({ 種: e.keyword, 道: e.instancePath, 余分: e.params.additionalProperty ?? null, 文: describeError(e) }));
}

// 定義を確かめる(合否は 決まり/入力の定義の確かめ.sql が決める)。ここでは、資料ごとに、当たったファイルの件数と、見出しの外れだけを調べる
export function validate(def, items, rules, work, base, business) {
  const folders = {};
  if (isObj(def) && isObj(def[F.folders])) for (const [kind, dir] of Object.entries(def[F.folders])) {
    const full = KINDS.includes(kind) && isStr(dir) && path.resolve(base, dir);
    if (full && fs.existsSync(full) && fs.statSync(full).isDirectory()) folders[kind] = full;
  }
  const found = {};
  for (const phase of PHASES) for (const [i, row] of (Array.isArray(def?.[F.mapping]?.[phase]) ? def[F.mapping][phase] : []).entries()) for (const [n, doc] of (Array.isArray(row?.資料) ? row.資料 : []).entries()) {
    if (!isObj(doc) || !isStr(doc.パス) || !Object.hasOwn(folders, doc.種類)) continue;
    const all = matchFiles(folders[doc.種類], doc.パス);
    const at = found[`/${F.mapping}/${phase}/${i}/資料/${n}`] = { 件数: all.length, 全部に要る: false, ファイルごと: [] };
    if (!all.length || !doc.見出し) continue;
    // {業務} のほかに {名前} が無いパスは、この業務のファイルの全部に見出しが要る。ほかの {名前} があるパスは、どれか 1 件にあればよい
    const exact = holes(doc.パス).every((h) => h === BUSINESS);
    const files = exact ? matchFiles(folders[doc.種類], doc.パス, { [BUSINESS]: business }) : all;
    // どの外れを出すかは、決まり/入力の定義の確かめ.sql が決める。見出しがあるファイルは null
    at.全部に要る = exact;
    at.ファイルごと = files.map((f) => resolvePlace({ ファイル: showFrom(work, f.full), 見出し: doc.見出し }, work).errors ?? null);
  }
  const r = judgeSync({ rules: fileURLToPath(new URL('決まり/入力の定義の確かめ.sql', import.meta.url)), inputs: { 定義: { 中身: def }, 項目: { 中身: items }, 決めごと: { 中身: rules }, 当たり: { 中身: found }, 場所: { 値: path.resolve(base) } } });
  return { errors: r.問題.map((p) => p.理由), notices: r.知らせ, folders };
}

const showFrom = (work, full) => { const r = path.relative(work, full); return slash(r.startsWith('..') || path.isAbsolute(r) ? full : r); };

// 依頼の文の「<名前>は<中身>」から、チャットで渡す値を取る
function fromRequest(request, name) {
  const key = 正規表現に逃がす(name.slice(1, -1));
  // 値は、引用の記号の中ならその中の全部、記号が無ければ次の句読点までとし、後ろに続く文を値に混ぜない
  const m = String(request).match(new RegExp(`${key}(?:の名前)?は\\s*(?:[「『"]([^」』"]+)[」』"]|([^、。\\n]+))`));
  return m ? m[1]?.trim() ?? cleanValue(m[2]) : null;
}

function main(argv) {
  const args = [...argv];
  const take = (flag) => { const i = args.indexOf(flag); if (i < 0) return null; const [, v] = args.splice(i, 2); return v ?? ''; };
  const request = take('--request') ?? '';
  const given = {};
  for (let v = take('--value'); v !== null; v = take('--value')) {
    // 値の中の = を残すため、最初の } の直後の = だけで、名前と値を分ける
    const m = v.match(/^(\{[^{}]+\})=(.+)$/);
    if (!m) die(2, `--value が {名前}=中身 の形でない: ${v}`, '引数をこの形にそろえて、もう一度実行する');
    given[m[1]] = m[2];
  }
  const [tmp, work, defPath, business, phase] = args;
  if (args.length !== 5 || !PHASES.includes(phase) || !business) die(2, '引数が、node read-definition.mjs <一時フォルダのパス> <作業フォルダ> <この定義のファイル> <業務の名前> <結合か総合> の形でない', '引数をこの形にそろえて、もう一度実行する');
  // 業務の名前は出力先のフォルダの名前になるので、ほかのフォルダを指す文字を止める
  stop({ 業務の名前: business });
  let def;
  // 先頭に BOM を付けて保存する編集ソフトがあり、残すと JSON として読めない
  try { def = JSON.parse(fs.readFileSync(path.resolve(work, defPath), 'utf8').replace(/^\uFEFF/, '')); } catch (e) { stop({ 定義を読めない: { 道: defPath, 符号: e.code, 文: e.message } }); }
  const items = ref('シナリオに要る情報の項目');
  const rules = ref('テストの決めごと');
  // 資料のフォルダの相対パスは、入力の定義のファイルがあるフォルダから数える
  const { errors, notices, folders } = validate(def, items, rules, work, path.dirname(path.resolve(work, defPath)), business);
  const shape = shapeOf(def);
  const report = () => die(1, `入力の定義か値に外れが ${errors.length} 件ある\n${[...new Set(errors)].join('\n')}`, '入力の定義を直してから、もう一度頼む(定義の書き方は references/入力の定義の書き方.md)');

  const show = (full) => showFrom(work, full);

  // 全部の工程の「資料との対応」が指す、業務の資料
  const mapped = () => Object.values(def[F.mapping]).flatMap((rows) => rows.flatMap((r) => r.資料.filter((d) => d.種類 === '業務の資料').map((d) => ({ 情報: r.情報, パス: d.パス }))));

  // 業務のページは、ファイルの最初の見出しで引く
  let excluded = [];
  let pages = [];
  if (folders.業務の資料) {
    // 総合の「業務の結果を変える条件」だけが指すファイル(条件の表)は、業務の流れのページと同じ最初の見出しを持つので、ページに数えない
    const pointed = (isCondition, skip = new Set()) => new Set(Object.entries(def[F.mapping]).flatMap(([p, rows]) => rows
      .filter((r) => (p === CONDITION.phase && r.情報 === CONDITION.info) === isCondition)
      // 条件の表は、{ } をどれも何にでも当たるものとして探す。ファイルの名前が業務の名前と違うプロジェクトでも見つけるためである
      .flatMap((r) => r.資料.filter((d) => d.種類 === '業務の資料' && !skip.has(d.パス)).flatMap((d) => matchFiles(folders.業務の資料, d.パス, isCondition ? {} : { [BUSINESS]: business }).map((m) => m.full)))));
    const elsewhere = pointed(false);
    const tablesOf = (skip) => new Set([...pointed(true, skip)].filter((f) => !elsewhere.has(f)));
    // ほかの情報と同じパスの形を指す条件の資料は、ページも当たる。条件の表として除くとページが残らないときは、その形を条件の表を指すものに数えない
    const shared = new Set(Object.entries(def[F.mapping]).flatMap(([p, rows]) => rows
      .filter((r) => !(p === CONDITION.phase && r.情報 === CONDITION.info)).flatMap((r) => r.資料.map((d) => d.パス))));
    // ページは、{業務} を持つパスの形に当たるファイルから選ぶ。そこに当たる見出しが無い定義(パスの形がページのファイルを {業務} で指さない)は、フォルダの全部から選ぶ
    const titled = (files, tables) => files.filter((f) => !tables.has(f)).map((f) => ({ file: f, title: pageTitle(f) })).filter((x) => x.title && nfc(x.title.name) === nfc(business));
    const shaped = [...new Set(mapped().filter((d) => d.情報 !== CONDITION.info && holes(d.パス).includes(BUSINESS))
      // 見出しを読めるのは文字の資料だけである。フォルダを読む順によらないように、名前の順にする
      .flatMap((d) => matchFiles(folders.業務の資料, d.パス).map((m) => m.full)).filter((f) => /\.(md|txt)$/i.test(f)))].sort();
    let tables = tablesOf(new Set());
    pages = titled(shaped, tables);
    if (!pages.length) {
      const kept = tablesOf(shared);
      pages = titled(shaped, kept);
      if (pages.length) tables = kept;
    }
    if (!pages.length) pages = titled(walk(folders.業務の資料), tables);
    excluded = [...tables];
  }
  const first = judgeFiles(business, { 形の外れ: shape, 前の外れ: errors, ページ: { フォルダ: Boolean(folders.業務の資料), 件: pages.map((x) => show(x.file)) } });
  notices.push(...first.知らせ);
  errors.push(...first.問題.map((p) => p.理由));
  if (errors.length) report();
  const page = { file: pages[0].file, line: pages[0].title.line };

  const how = new Map(def[F.values].map((v) => [v.値, v.決まり方]));
  const docs = (def[F.mapping][phase] ?? []).filter((r) => items[phase].項目.some((x) => x.項目 === r.情報))
    .flatMap((r) => r.資料.map((d) => ({ 情報: r.情報, ...d })));
  const used = [...new Set(docs.flatMap((d) => holes(d.パス)))];
  const values = new Map();
  const evidence = new Map();
  const lack = [];
  for (const name of used.filter((n) => how.get(n) === HOW.chat)) {
    const v = name === BUSINESS ? business : given[name] ?? fromRequest(request, name);
    if (v) values.set(name, [v]);
    else lack.push(name);
  }
  stop({ 足りない値: lack });

  // パスの形の中で、まだ決まっていない {名前} に当たる中身を、実在するファイルから集める
  const candidatesOf = (name) => {
    const out = new Set();
    for (const d of docs.filter((x) => holes(x.パス).includes(name))) {
      const known = holes(d.パス).filter((h) => h !== name && values.has(h));
      let combos = [{}];
      for (const h of known) combos = combos.flatMap((c) => values.get(h).map((v) => ({ ...c, [h]: v })));
      for (const c of combos) for (const m of matchFiles(folders[d.種類], d.パス, c)) if (m.got[name] !== undefined) out.add(nfc(m.got[name]));
    }
    // 候補を、パスを調べた順によらず、いつも同じ順で実行者に見せる
    return [...out].sort();
  };

  // 業務のページのパスがパスの形に当たるときの、{ } の中身。業務の名前を当てて当たる形は、その中身を使う
  const fromPage = (pattern) => {
    const on = (fixed) => matchFiles(folders.業務の資料, pattern, fixed).filter((m) => m.full === page.file).map((m) => m.got);
    const named = on({ [BUSINESS]: business });
    return named.length ? named : on({});
  };
  const patterns = mapped().filter((d) => d.情報 !== CONDITION.info);
  const captured = (list, name) => [...new Set(list.flatMap((d) => fromPage(d.パス)).map((got) => got[name]).filter((v) => v !== undefined).map(nfc))];
  for (const name of used.filter((n) => how.get(n) === HOW.page)) {
    const got = captured(patterns.filter((d) => holes(d.パス).includes(name)), name);
    // 読むファイルの順が、定義の行の並びで変わらないようにする
    if (got.length) values.set(name, got.sort());
  }
  // {業務} に当てる値は、{業務} を持つ形で業務のページから決めた値と、業務の名前
  if (used.includes(BUSINESS)) {
    const decided = captured(patterns.filter((d) => holes(d.パス).includes(BUSINESS)), BUSINESS);
    values.set(BUSINESS, [...new Set([...decided, nfc(business)])]);
  }
  // 条件の表がどの値でも見つからず、ページが {業務} を持つ形に当たらないときに当てる値。値を 1 つだけ持つ形の中身、無ければページのファイルの名前
  const fallback = () => {
    if (captured(patterns.filter((d) => holes(d.パス).includes(BUSINESS)), BUSINESS).length) return [];
    const single = [...new Set(patterns.filter((d) => holes(d.パス).length === 1).flatMap((d) => fromPage(d.パス)).flatMap((got) => Object.values(got)).map(nfc))];
    // 定義のパスは拡張子を別に書くので、ファイルの名前から拡張子を外して値にする
    return single.length ? single : [nfc(path.basename(page.file).replace(/\.(md|txt)$/i, ''))];
  };
  const pending = used.filter((n) => how.get(n) === HOW.page && !values.has(n));
  let choices = [];
  const choicePath = path.join(tmp, '値の選び.json');
  if (pending.length && fs.existsSync(choicePath)) {
    try { choices = JSON.parse(fs.readFileSync(choicePath, 'utf8')); } catch (e) { stop({ 選びを読めない: e.message }); }
    stop({ 選びが並びか: Array.isArray(choices) });
  }
  const noFile = new Map();
  // 答える候補は、終了コード 3 で出す候補(ほかの値を選ぶ前の候補)の全件。先の値の選びで絞った候補は、「はい」にできる値を決める
  const asked = new Map(pending.map((n) => [n, candidatesOf(n)]));
  for (const name of pending) {
    const candidates = candidatesOf(name);
    const all = asked.get(name);
    const choice = choices.find((c) => c?.値 === name);
    if (!choice) { if (!all.length) values.set(name, []); continue; }
    const r = judgeSync({ rules: fileURLToPath(new URL('決まり/値の選びの確かめ.sql', import.meta.url)), inputs: { 選び: { 中身: choice }, 答える候補: { 中身: all }, 合う候補: { 中身: candidates }, 名: { 値: name }, 作業: { 値: path.resolve(work) }, ページ: { 値: path.resolve(page.file) }, ページの表示: { 値: show(page.file) } } });
    errors.push(...r.問題.map((p) => p.理由));
    const picked = r.出す物.採る.map((i) => ({ 中身: nfc(choice.選び[i].中身), 根拠: choice.選び[i].根拠 }));
    // 業務のページが指すが、どのパスにもファイルが無い値
    if (r.出す物.無い.length) noFile.set(name, r.出す物.無い);
    // 読むファイルの順が、実行者が答えを書いた順で変わらないようにする
    values.set(name, [...new Set(picked.map((p) => p.中身))].sort());
    evidence.set(name, picked.flatMap((p) => p.根拠.map((b) => ({ ファイル: show(path.resolve(work, String(b.ファイル))), 行: b.行 }))));
  }
  if (errors.length) die(6, `値の選びに外れが ${errors.length} 件ある\n${[...new Set(errors)].join('\n')}`, '値の選び.json を直してから、もう一度実行する');
  stop({ 選ぶ: { ページ: show(page.file), 値: pending.map((n) => ({ 値: n, 候補: asked.get(n), 選び: Boolean(choices.find((c) => c?.値 === n)) })) } });
  for (const name of used.filter((n) => how.get(n) === HOW.all)) values.set(name, candidatesOf(name));

  // 定義のパスの形に値を当てて、読むファイルと見出しを確定する
  const places = [];
  const looked = [];
  const sought = [];
  for (const d of docs) {
    let combos = [{}];
    for (const h of holes(d.パス)) combos = combos.flatMap((c) => (values.get(h) ?? []).map((v) => ({ ...c, [h]: v })));
    let results = combos.map((c) => ({ c, files: matchFiles(folders[d.種類], d.パス, c) }));
    if (phase === CONDITION.phase && d.情報 === CONDITION.info && holes(d.パス).includes(BUSINESS) && !results.some((r) => r.files.length)) {
      const more = fallback().flatMap((v) => combos.map((c) => ({ ...c, [BUSINESS]: v }))).map((c) => ({ c, files: matchFiles(folders[d.種類], d.パス, c) }));
      results = [...results, ...more];
    }
    const hit = results.filter((r) => r.files.length);
    const facts = { パス: d.パス, 組: [], 外れ: [] };
    looked.push(facts);
    // 業務のページから決めた値ごとに、当たった条件の表を集める
    if (phase === CONDITION.phase && d.情報 === CONDITION.info) {
      const byName = new Map();
      for (const r of hit) if (r.c[BUSINESS] !== undefined && r.c[BUSINESS] !== business) byName.set(r.c[BUSINESS], [...(byName.get(r.c[BUSINESS]) ?? []), ...r.files.map((x) => x.full)]);
      facts.組 = [...byName.values()].map((v) => v.map(show));
    }
    // 「見つからない資料」に出す組と、読まずに進む知らせは、読むファイルの確かめ.sql が決める
    sought.push({ 情報: d.情報, 種類: d.種類, パス: d.パス, 名: holes(d.パス), 無い: holes(d.パス).flatMap((n) => (noFile.get(n) ?? []).map((v) => [n, v])), 組: results.map((r) => ({ c: r.c, n: r.files.length })) });
    for (const f of new Map(hit.flatMap((r) => r.files).map((x) => [x.full, x])).values()) {
      const place = { 情報: d.情報, 種類: d.種類, ファイル: show(f.full), 見出し: d.見出し ?? '' };
      const res = resolvePlace(place, work);
      if (res.errors) facts.外れ.push(...res.errors);
      else places.push(place);
    }
  }
  // 業務の名前を見出しに持つ条件の表があるのに、1 つも読まないまま進まないようにする
  const unread = phase === CONDITION.phase && !places.some((p) => p.情報 === CONDITION.info) ? excluded.map((x) => ({ 道: show(x), 名: pageTitle(x)?.name ?? '' })) : [];
  const checked = judgeFiles(business, { 資料: looked, 残る表: unread, 探し: sought });
  notices.push(...checked.知らせ);
  errors.push(...checked.問題.map((p) => p.理由));
  if (errors.length) report();
  // テストケースを書くときだけ読む情報の置き場は、確定した置き場に入れるが、読む範囲には入れない。見出しは分けてまとめ、読む範囲が広がらないようにする
  const later = items[phase].項目.filter((x) => x.読む時 === 'テストケースを書くとき').map((x) => x.項目);
  const headings = placesToHeadings(places.filter((p) => !later.includes(p.情報)), work).headings;
  const confirmed = [...headings, ...placesToHeadings(places.filter((p) => later.includes(p.情報)), work).headings]
    .flatMap((h) => h.情報.map((info) => ({ 情報: info, 種類: h.種類, ファイル: h.ファイル, 見出し: h.見出し, 行の範囲: h.行の範囲 })));

  // 情報の項目ごとの、無いときの扱い
  const defs = items[phase];
  const sourcesOf = (name) => [...new Map(confirmed.filter((c) => c.情報 === name).map((c) => [`${c.ファイル}\u0000${c.見出し}`, { ファイル: c.ファイル, 見出し: c.見出し }])).values()];
  const met = (name) => sourcesOf(name).length > 0;
  const pageShown = show(page.file);
  const need = judgeFiles(business, { 項目: defs, ある情報: defs.項目.map((x) => x.項目).concat(defs.どれも無いとき止める項目).filter(met) }, { ページの道: pageShown, ページの行: page.line });
  if (need.問題.length) die(need.問題[0].終了, need.問題[0].理由, need.問題[0].直し方);
  const decided = rules[phase].map((r) => {
    const row = (def[F.rules][phase] ?? []).find((x) => x.決めごと === r.決めごと);
    return { 決めごと: r.決めごと, 値: row ? row.値 : r.既定, 根拠: row ? row.根拠 || '入力の定義' : '既定' };
  });
  const lineCount = (file) => readHeadings(fs.readFileSync(path.resolve(work, file), 'utf8')).lineCount;
  const files = [...new Set(headings.map((h) => h.ファイル))];
  const out = {
    入力の定義: { パス: defPath, 業務の名前: business },
    工程: phase,
    業務のページ: pageShown,
    パスの中の値: used.map((n) => ({ 値: n, 中身: values.get(n) ?? [], 決まり方: how.get(n), 根拠: evidence.get(n) ?? [] })),
    確定した置き場: confirmed,
    テストケースで読む情報: later,
    テストの決めごと: decided,
    読んだファイル: files.map((f) => ({ テストベースのファイル: f, 行の数: lineCount(f), 読んだ行の範囲: `${headings.filter((h) => h.ファイル === f).map((h) => h.行の範囲).join('、')} 行` })),
    情報の項目の対応: defs.項目.map((x) => ({ 項目: x.項目, 満たす: met(x.項目) ? 'はい' : 'いいえ', 区分: x.出どころの区分, 出どころ: sourcesOf(x.項目) })),
    情報の項目の指摘: need.出す物.指摘,
    仮に決めた点にする情報: need.出す物.仮,
    備考: (def[F.mapping][phase] ?? []).filter((r) => r.備考).map((r) => ({ 情報: r.情報, 備考: r.備考 })),
    見つからない資料: checked.出す物.無い資料,
    知らせ: [...new Set(notices)],
  };
  fs.writeFileSync(path.join(tmp, '置き場.json'), JSON.stringify(out, null, 2) + '\n');
  const { 読んだファイル: read, 確定した置き場: _, ...rest } = out;
  process.stdout.write(JSON.stringify({ 読むファイル: read, ...rest }, null, 2) + '\n');
}

if (直接か(import.meta.url)) main(process.argv.slice(2));
