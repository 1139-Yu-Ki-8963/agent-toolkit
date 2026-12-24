#!/usr/bin/env node
// 目的: 入力の定義の JSON を確かめ、定義のパスの形に、業務のページと業務の名前から決めた値を当てて、読むファイルと見出し(確定した置き場)と、工程のテストの決めごとを確定する。読む範囲を、実行者の選び方で変えないようにする。
// 引数: "<一時フォルダのパス>" "<作業フォルダ>" "<この定義のファイル>" "<業務の名前>" "<工程(結合か総合)>" [--request "<依頼の文面>"] [--value "{名前}=中身"]...
// 読むもの: 入力の定義、資料のフォルダの下のファイル、assets/シナリオに要る情報の項目.json、assets/テストの決めごと.json、この 3 つの形のファイル(references/ の下の、同じ名前の .schema.json)、load-ajv.mjs が読む Ajv 一式、<一時フォルダのパス>/値の選び.json(実行者が候補から選んだ値。[{"値": "{名前}", "選び": [{"中身": "…", "使う": "はい|いいえ", "理由": "…", "根拠": [{"ファイル": "…", "行": 1}]}]}])
// 書くもの: 確定できたときだけ <一時フォルダのパス>/置き場.json。標準出力に、確定した結果か、選ぶ候補の JSON を 1 つ出す
// 終了コード: 0 は確定した。1 は定義に外れがある(全件を標準エラーに出す)。6 は値の選びに外れがある(実行者が値の選び.json を直す。全件を標準エラーに出す)。2 は引数の誤りか、定義かスキルのファイルか Ajv 一式を読めない。3 は実行者が値を候補から選ぶ必要がある(標準出力に候補)。4 はチャットで渡す値が足りない(標準出力に名前)。5 は無いと止める情報の資料が無い
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeError, run as checkShape } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';
import { placesToHeadings, readHeadings, resolvePlace } from './places-to-headings.mjs';
import { cleanValue } from './read-request.mjs';

// 入力の定義の欄の名前と、欄が取る値。このスクリプトでは、ここだけに書く
const F = { chat: 'チャットで渡す情報', folders: '資料のフォルダ', values: 'パスの中の値', mapping: '資料との対応', rules: 'テストの決めごと' };
const HOW = { chat: 'チャットで渡す', page: '業務の流れのページから', all: 'フォルダにあるものを全部' };
const KINDS = ['業務の資料', '詳細設計'];
const PHASES = ['結合', '総合'];
const CHAT_NAMES = ['業務の名前', '工程', 'この定義のファイル', '出力先のフォルダ', 'テストケースまでの依頼'];
// 業務の結果を変える条件の表を指す工程と情報。ここからだけ指すファイルは、業務のページに数えない
const CONDITION = { phase: '総合', info: '業務の結果を変える条件' };
const BUSINESS = '{業務}';

const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const ASSETS = path.join(REF, '..', 'assets');
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const REINSTALL = 'スキルを入れ直してから、もう一度実行する';
// スキルが持つ決まりの JSON を、形のファイルに合うかを確かめてから読む
const ref = (name) => {
  const file = path.join(ASSETS, `${name}.json`);
  const shape = checkShape(path.join(REF, `${name}.schema.json`), file);
  if (shape.code !== 0) die(2, `スキルのファイル ${file} を使えない\n${shape.lines.join('\n')}`, REINSTALL);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
};
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v !== '';
const nfc = (s) => String(s).normalize('NFC');
const slash = (p) => p.split(path.sep).join('/');
// 同じ {名前} が 1 つのパスに 2 回あっても、値を決める処理を 1 回にする
const holes = (p) => [...new Set(String(p).match(/\{[^{}]*\}/g) ?? [])];
// パスや名前の中の記号(かっこ、点など)が、正規表現の記号として働かないようにする
const reEsc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');

// パスの 1 区切りを正規表現にする。決まった値は文字のとおりに、決まっていない {名前} は取り出す組にする
function segmentRe(seg, fixed) {
  const names = [];
  // {名前} の所と文字のままの所を交互に取り出し、文字の所だけの記号を無効にする
  const body = nfc(seg).split(/(\{[^{}]*\})/).map((part, i) => {
    if (i % 2 === 0) return reEsc(part);
    if (fixed[part] !== undefined) return reEsc(nfc(fixed[part]));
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
// 入力の定義が形のファイルに合うかを確かめ、外れを、止めるものと、知らせて進むものに分ける。
// 書いていなくても読む範囲が変わらない外れ(知らない欄、空の備考と見出しと根拠)で、使っている定義を止めないためである
const EMPTY_OK = ['備考', '見出し', '根拠'];
function shapeOf(def) {
  let check;
  try {
    const { Ajv, addFormats, ajvKeywords } = loadAjv();
    const ajv = new Ajv({ strict: true, allErrors: true });
    addFormats(ajv);
    ajvKeywords(ajv);
    check = ajv.compile(JSON.parse(fs.readFileSync(path.join(REF, '入力の定義.schema.json'), 'utf8')));
  } catch (e) { die(2, `入力の定義の形を確かめられない(${e.message})`, '前提ツールの ajv、ajv-formats、ajv-keywords があるかを確かめてから、もう一度実行する'); }
  const stops = [];
  const notices = [];
  if (check(def)) return { stops, notices };
  for (const e of check.errors) {
    const last = e.instancePath.split('/').at(-1);
    // 知らない情報の名前は、validate が、使わないことを知らせる
    if (e.keyword === 'enum' && last === '情報') continue;
    if (e.keyword === 'additionalProperties') notices.push(`入力の定義の ${e.instancePath || '/'} の欄「${e.params.additionalProperty}」は、このスキルが知らない欄なので使わない`);
    else if (e.keyword === 'minLength' && EMPTY_OK.includes(last)) notices.push(`入力の定義の ${e.instancePath} が空なので、書いていないものとして扱う`);
    else stops.push(`入力の定義の ${describeError(e)}`);
  }
  return { stops, notices };
}

function validate(def, items, rules, work, base, business) {
  const errors = [];
  const notices = [];
  const bad = (m) => errors.push(m);
  if (!isObj(def)) return { errors: ['定義が JSON のオブジェクトでない'], notices, folders: {} };
  for (const k of Object.values(F)) if (!Object.hasOwn(def, k)) bad(`欄「${k}」が無い`);
  const get = (k, ok, shape, empty) => {
    if (!Object.hasOwn(def, k)) return empty;
    if (ok(def[k])) return def[k];
    bad(`欄「${k}」が${shape}でない`);
    return empty;
  };
  for (const [i, c] of get(F.chat, Array.isArray, '並び', []).entries()) {
    if (!isObj(c) || !isStr(c.情報) || typeof c.必須 !== 'boolean') bad(`${F.chat} の ${i + 1} 件目が {情報, 必須} でない`);
    else if (!CHAT_NAMES.includes(c.情報)) notices.push(`${F.chat} の情報「${c.情報}」は、このスキルが知らない名前なので使わない`);
  }
  const folders = {};
  for (const [kind, dir] of Object.entries(get(F.folders, isObj, 'オブジェクト', {}))) {
    if (!KINDS.includes(kind)) { bad(`${F.folders} の資料の種類「${kind}」は受け付けない(受け付ける種類: ${KINDS.join('、')})`); continue; }
    if (!isStr(dir)) { bad(`${F.folders} の「${kind}」のフォルダが文字列でない`); continue; }
    const full = path.resolve(base, dir);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) bad(`${F.folders} の「${kind}」のフォルダ「${dir}」が無い`);
    else folders[kind] = full;
  }
  const valueNames = [];
  for (const [i, v] of get(F.values, Array.isArray, '並び', []).entries()) {
    // 波かっこの中が空か、入れ子の名前は、パスの中で見つけられないので、定義の段階で止める
    if (!isObj(v) || !isStr(v.値) || !/^\{[^{}]+\}$/.test(v.値)) { bad(`${F.values} の ${i + 1} 件目の値が {名前} の形でない`); continue; }
    if (valueNames.includes(v.値)) bad(`${F.values} の値「${v.値}」が 2 回ある`);
    valueNames.push(v.値);
    if (!Object.values(HOW).includes(v.決まり方)) bad(`${F.values} の「${v.値}」の決まり方「${v.決まり方}」は選べない(選べる値: ${Object.values(HOW).join('、')})`);
    if (v.値 === BUSINESS && v.決まり方 !== HOW.chat) bad(`${F.values} の「${BUSINESS}」の決まり方は「${HOW.chat}」にする`);
  }
  const perPhase = (field, each) => {
    for (const [phase, rows] of Object.entries(get(field, isObj, 'オブジェクト', {}))) {
      if (!PHASES.includes(phase)) { bad(`${field} の工程「${phase}」は無い(工程: ${PHASES.join('、')})`); continue; }
      if (!Array.isArray(rows)) { bad(`${field} の ${phase} が並びでない`); continue; }
      rows.forEach((row, i) => (isObj(row) ? each(phase, row, i) : bad(`${field} の ${phase} の ${i + 1} 件目がオブジェクトでない`)));
    }
  };
  perPhase(F.mapping, (phase, row, i) => {
    const at = `${F.mapping} の ${phase} の「${row.情報}」`;
    if (!isStr(row.情報)) return bad(`${F.mapping} の ${phase} の ${i + 1} 件目に情報が無い`);
    if (!items[phase].項目.some((x) => x.項目 === row.情報)) notices.push(`${F.mapping} の ${phase} の情報「${row.情報}」は、このスキルが知らない名前なので読まない`);
    if (row.備考 !== undefined && typeof row.備考 !== 'string') bad(`${at} の備考が文字列でない`);
    if (!Array.isArray(row.資料)) return bad(`${at} の資料が並びでない`);
    for (const doc of row.資料) {
      if (!isObj(doc) || !isStr(doc.種類) || !isStr(doc.パス)) { bad(`${at} の資料が {種類, パス} でない`); continue; }
      if (doc.見出し !== undefined && typeof doc.見出し !== 'string') bad(`${at} の見出しが文字列でない`);
      const p = doc.パス;
      let ok = true;
      if (!KINDS.includes(doc.種類)) { bad(`${at} の資料の種類「${doc.種類}」は受け付けない(受け付ける種類: ${KINDS.join('、')})`); ok = false; }
      // Windows のドライブの名前で始まるパスも、絶対パスとして止める
      if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) { bad(`${at} のパス「${p}」が、資料のフォルダからの相対でない`); ok = false; }
      if (p.includes('\\')) { bad(`${at} のパス「${p}」が「\\」を含む`); ok = false; }
      if (p.includes('..')) { bad(`${at} のパス「${p}」が「..」を含む`); ok = false; }
      for (const name of holes(p)) if (!valueNames.includes(name)) bad(`${at} のパス「${p}」の ${name} が、${F.values} の表に無い`);
      if (!ok) continue;
      if (!folders[doc.種類]) { if (!def[F.folders]?.[doc.種類]) bad(`${at} の種類「${doc.種類}」のフォルダが、${F.folders} に無い`); continue; }
      const all = matchFiles(folders[doc.種類], p);
      if (all.length === 0) { bad(`${at} のパス「${p}」に当たるファイルが、フォルダ「${def[F.folders][doc.種類]}」に無い`); continue; }
      // 見出しの外れは、定義のほかの外れと同じ回に出す。{業務} のほかに {名前} が無いパスは、この業務のファイルの全部に見出しが要る。ほかの {名前} があるパスは、どれか 1 件にあればよい
      if (!doc.見出し) continue;
      const exact = holes(p).every((h) => h === BUSINESS);
      const files = exact ? matchFiles(folders[doc.種類], p, { [BUSINESS]: business }) : all;
      const missing = files.map((f) => resolvePlace({ ファイル: showFrom(work, f.full), 見出し: doc.見出し }, work).errors).filter(Boolean);
      if (exact ? missing.length : missing.length === files.length) for (const m of exact ? missing : missing.slice(0, 1)) errors.push(...m);
    }
  });
  const seenRule = new Set();
  perPhase(F.rules, (phase, row) => {
    const rule = rules[phase].find((x) => x.決めごと === row.決めごと);
    if (!rule) return bad(`${F.rules} の ${phase} の決めごと「${row.決めごと}」は無い(決めごと: ${rules[phase].map((x) => x.決めごと).join('、')})`);
    if (seenRule.has(`${phase}:${row.決めごと}`)) bad(`${F.rules} の ${phase} の「${row.決めごと}」が 2 回ある`);
    seenRule.add(`${phase}:${row.決めごと}`);
    if (!rule.選べる値.includes(row.値)) bad(`${F.rules} の ${phase} の「${row.決めごと}」の値「${row.値}」は選べない(選べる値: ${rule.選べる値.join('、')})`);
    if (row.根拠 !== undefined && typeof row.根拠 !== 'string') bad(`${F.rules} の ${phase} の「${row.決めごと}」の根拠が文字列でない`);
  });
  return { errors, notices, folders };
}

const showFrom = (work, full) => { const r = path.relative(work, full); return slash(r.startsWith('..') || path.isAbsolute(r) ? full : r); };

// 依頼の文の「<名前>は<中身>」から、チャットで渡す値を取る
function fromRequest(request, name) {
  const key = reEsc(name.slice(1, -1));
  // 値は、引用の記号の中ならその中の全部、記号が無ければ次の句読点までとし、後ろに続く文を値に混ぜない
  const m = String(request).match(new RegExp(`${key}(?:の名前)?は\\s*(?:[「『"]([^」』"]+)[」』"]|([^、。\\n]+))`));
  return m ? m[1]?.trim() ?? cleanValue(m[2]) : null;
}

// リンクと箇条書きの記号と区切りを除くと文字が残らない行(リンクだけの行)
export const linkOnly = (line) => !/[\p{L}\p{N}]/u.test(line
  .replace(/\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, '')
  .replace(/\[\[[^\]]*\]\]/g, '')
  .replace(/<?https?:\/\/[^\s>]+>?/g, '')
  .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));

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
  if (/[\/\\]|^\.\.?$/.test(business)) die(2, `業務の名前「${business}」に、フォルダの区切りが入っている`, '業務の名前を 1 つだけ書いて、もう一度頼む');
  let def;
  // 先頭に BOM を付けて保存する編集ソフトがあり、残すと JSON として読めない
  try { def = JSON.parse(fs.readFileSync(path.resolve(work, defPath), 'utf8').replace(/^\uFEFF/, '')); } catch (e) { die(2, `入力の定義 ${defPath} を JSON として読めない(${e.code || e.message})`, 'この定義のファイルと中身を確かめてから、もう一度頼む'); }
  const items = ref('シナリオに要る情報の項目');
  const rules = ref('テストの決めごと');
  // 資料のフォルダの相対パスは、入力の定義のファイルがあるフォルダから数える
  const { errors, notices, folders } = validate(def, items, rules, work, path.dirname(path.resolve(work, defPath)), business);
  const shape = shapeOf(def);
  notices.push(...shape.notices);
  // validate は、同じ外れを、受け付ける値と一緒に出す。同じ外れを 2 回出さないように、validate が外れを見つけなかったときだけ足す
  if (!errors.length) errors.push(...shape.stops);
  const report = () => die(1, `入力の定義か値に外れが ${errors.length} 件ある\n${[...new Set(errors)].join('\n')}`, '入力の定義を直してから、もう一度頼む(定義の書き方は references/入力の定義の書き方.md)');

  const show = (full) => showFrom(work, full);

  // 全部の工程の「資料との対応」が指す、業務の資料
  const mapped = () => Object.values(def[F.mapping]).flatMap((rows) => rows.flatMap((r) => r.資料.filter((d) => d.種類 === '業務の資料').map((d) => ({ 情報: r.情報, パス: d.パス }))));

  // 業務のページは、ファイルの最初の見出しで引く
  let page = null;
  let excluded = [];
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
    let pages = titled(shaped, tables);
    if (!pages.length) {
      const kept = tablesOf(shared);
      pages = titled(shaped, kept);
      if (pages.length) tables = kept;
    }
    if (!pages.length) pages = titled(walk(folders.業務の資料), tables);
    excluded = [...tables];
    if (pages.length === 0) errors.push(`業務「${business}」のページが、業務の資料のフォルダに無い(ファイルの最初の見出しが「${business}」か「${business}の業務フロー」のファイルを置く)`);
    else if (pages.length > 1) errors.push(`業務「${business}」のページが ${pages.length} 件ある(${pages.map((x) => show(x.file)).join('、')})。1 件にする`);
    else page = { file: pages[0].file, line: pages[0].title.line };
  } else if (!errors.some((e) => e.includes('業務の資料'))) errors.push(`${F.folders} に「業務の資料」のフォルダが無い`);
  if (errors.length) report();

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
  if (lack.length) { process.stdout.write(JSON.stringify({ 足りない値: lack }) + '\n'); process.exit(4); }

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
    try { choices = JSON.parse(fs.readFileSync(choicePath, 'utf8')); } catch (e) { die(6, `値の選び.json を JSON として読めない(${e.message})`, '値の選び.json を書き直してから、もう一度実行する'); }
    if (!Array.isArray(choices)) die(6, '値の選び.json が並びでない', '値の選び.json を書き直してから、もう一度実行する');
  }
  // 根拠の行の番号が、改行が CRLF の資料でも同じになるようにする
  const pageLines = fs.readFileSync(page.file, 'utf8').split(/\r?\n/);
  const ask = [];
  const noFile = new Map();
  const checkBasis = (at, basis) => {
    if (!Array.isArray(basis) || basis.length === 0) { errors.push(`${at} に根拠の行が無い`); return []; }
    const lines = [];
    for (const b of basis) {
      const line = b && path.resolve(work, String(b.ファイル)) === path.resolve(page.file) ? pageLines[b.行 - 1] : undefined;
      if (line === undefined || !Number.isInteger(b.行)) errors.push(`${at} の根拠が、業務のページ ${show(page.file)} の行でない`);
      // 見出しと空の行は、業務の人かシステムがすることを書いていないので、根拠にさせない
      else if (line.trim() === '' || /^\s*#/.test(line)) errors.push(`${at} の根拠の ${b.行} 行が、空の行か見出しである`);
      else if (linkOnly(line)) errors.push(`${at} の根拠の ${b.行} 行が、リンクだけの行である(業務の人かシステムがすることを書いた行を根拠にする)`);
      else lines.push(line);
    }
    return lines;
  };
  // 答える候補は、終了コード 3 で出す候補(ほかの値を選ぶ前の候補)の全件。先の値の選びで絞った候補は、「はい」にできる値を決める
  const asked = new Map(pending.map((n) => [n, candidatesOf(n)]));
  for (const name of pending) {
    const candidates = candidatesOf(name);
    const all = asked.get(name);
    const choice = choices.find((c) => c?.値 === name);
    if (!choice) { if (all.length) ask.push({ 値: name, 候補: all }); else values.set(name, []); continue; }
    // 選び は、候補の全件への答え(使うは「はい」か「いいえ」、理由、根拠の行)
    const picked = [];
    const answered = new Set();
    for (const c of Array.isArray(choice.選び) ? choice.選び : []) {
      const at = `値の選びの ${name} の「${c?.中身}」`;
      const value = nfc(c?.中身 ?? '');
      if (!all.includes(value)) { errors.push(`${at} が、候補(${all.join('、')})に無い`); continue; }
      if (answered.has(value)) { errors.push(`${at} の答えが 2 つある`); continue; }
      answered.add(value);
      if (!['はい', 'いいえ'].includes(c.使う)) { errors.push(`${at} の欄 使う が、「はい」「いいえ」のどちらでもない`); continue; }
      if (!isStr(c.理由) || !c.理由.trim()) errors.push(`${at} に理由が無い`);
      if (c.使う === 'いいえ') {
        // 「いいえ」は、行が無いことが理由にもなるので、根拠は空でよい。書いた根拠は、業務のページの行かを確かめる
        if (!Array.isArray(c.根拠)) errors.push(`${at} の欄 根拠 が並びでない(行が無いときは空の並びを書く)`);
        else for (const b of c.根拠) {
          if (!b || path.resolve(work, String(b.ファイル)) !== path.resolve(page.file) || pageLines[b.行 - 1] === undefined) errors.push(`${at} の根拠が、業務のページ ${show(page.file)} の行でない`);
        }
        continue;
      }
      if (!candidates.includes(value)) { errors.push(`${at} は、ほかの値の選びと合うファイルが無いので「はい」にできない(合う候補: ${candidates.join('、') || 'なし'})`); continue; }
      if (!checkBasis(at, c.根拠).length) continue;
      picked.push({ 中身: value, 根拠: c.根拠 });
    }
    for (const v of all) if (!answered.has(v)) errors.push(`値の選びの ${name} の候補「${v}」に答えが無い(選び に、使う、理由、根拠を書く)`);
    // 業務のページが指すが、どのパスにもファイルが無い値
    for (const c of Array.isArray(choice.ファイルが無い) ? choice.ファイルが無い : []) {
      const at = `値の選びの ${name} のファイルが無い値「${c?.中身}」`;
      if (!isStr(c?.中身) || candidates.includes(nfc(c.中身))) { errors.push(`${at} が、空か、候補(${candidates.join('、')})にある`); continue; }
      const lines = checkBasis(at, c.根拠);
      if (!lines.length) continue;
      if (!lines.some((l) => nfc(l).includes(nfc(c.中身)))) { errors.push(`${at} が、根拠の行に書かれていない`); continue; }
      noFile.set(name, [...(noFile.get(name) ?? []), nfc(c.中身)]);
    }
    // 読むファイルの順が、実行者が答えを書いた順で変わらないようにする
    values.set(name, [...new Set(picked.map((p) => p.中身))].sort());
    evidence.set(name, picked.flatMap((p) => p.根拠.map((b) => ({ ファイル: show(path.resolve(work, String(b.ファイル))), 行: b.行 }))));
  }
  if (errors.length) die(6, `値の選びに外れが ${errors.length} 件ある\n${[...new Set(errors)].join('\n')}`, '値の選び.json を直してから、もう一度実行する');
  if (ask.length) {
    process.stdout.write(JSON.stringify({ 業務のページ: show(page.file), 選ぶ値: ask }, null, 2) + '\n');
    process.exit(3);
  }
  for (const name of used.filter((n) => how.get(n) === HOW.all)) values.set(name, candidatesOf(name));

  // 定義のパスの形に値を当てて、読むファイルと見出しを確定する
  const places = [];
  const notFound = [];
  for (const d of docs) {
    let combos = [{}];
    for (const h of holes(d.パス)) combos = combos.flatMap((c) => (values.get(h) ?? []).map((v) => ({ ...c, [h]: v })));
    let results = combos.map((c) => ({ c, files: matchFiles(folders[d.種類], d.パス, c) }));
    if (phase === CONDITION.phase && d.情報 === CONDITION.info && holes(d.パス).includes(BUSINESS) && !results.some((r) => r.files.length)) {
      const more = fallback().flatMap((v) => combos.map((c) => ({ ...c, [BUSINESS]: v }))).map((c) => ({ c, files: matchFiles(folders[d.種類], d.パス, c) }));
      results = [...results, ...more];
    }
    const hit = results.filter((r) => r.files.length);
    // 業務のページから決めた値が 2 つ以上あり、別々の条件の表に当たるときは、どれか 1 つに決まらないので止める
    if (phase === CONDITION.phase && d.情報 === CONDITION.info) {
      const byName = new Map();
      for (const r of hit) if (r.c[BUSINESS] !== undefined && r.c[BUSINESS] !== business) byName.set(r.c[BUSINESS], [...(byName.get(r.c[BUSINESS]) ?? []), ...r.files.map((x) => x.full)]);
      // 同じファイルの組を、見つけた順の違いで別の組に数えないようにする
      const sets = new Set([...byName.values()].map((v) => JSON.stringify([...v].sort())));
      if (sets.size > 1) errors.push(`条件の表が 1 つに決まらない(${[...new Set([...byName.values()].flat())].map(show).join('、')})。パス「${d.パス}」に当たる表を 1 つにする`);
    }
    const lost = (c) => notFound.push({ 情報: d.情報, 種類: d.種類, パス: d.パス, 値: Object.entries(c).map(([k, v]) => `${k}=${v}`).join('、') });
    for (const name of holes(d.パス)) for (const v of noFile.get(name) ?? []) lost({ [name]: v });
    // {業務} のほかの値を当てたパスにファイルが無いときは、値が 1 つだけでも「見つからない資料」に出す
    const byValue = holes(d.パス).some((h) => h !== BUSINESS);
    // {業務} のどの値でもファイルが無い組だけを、業務の名前で出す
    const others = (c) => JSON.stringify({ ...c, [BUSINESS]: undefined });
    const hitKeys = new Set(hit.map((r) => others(r.c)));
    const missed = new Map(results.filter((r) => !hitKeys.has(others(r.c))).map((r) => [others(r.c), BUSINESS in r.c ? { ...r.c, [BUSINESS]: business } : r.c]));
    if (byValue) for (const c of missed.values()) lost(c);
    if (!hit.length) { notices.push(`「${d.情報}」の資料 ${d.パス} は、業務「${business}」には無いので、読まずに進む`); continue; }
    for (const f of new Map(hit.flatMap((r) => r.files).map((x) => [x.full, x])).values()) {
      const place = { 情報: d.情報, 種類: d.種類, ファイル: show(f.full), 見出し: d.見出し ?? '' };
      const res = resolvePlace(place, work);
      if (res.errors) errors.push(...res.errors);
      else places.push(place);
    }
  }
  // 業務の名前を見出しに持つ条件の表があるのに、1 つも読まないまま進まないようにする
  if (phase === CONDITION.phase && !places.some((p) => p.情報 === CONDITION.info)) {
    const mine = excluded.filter((x) => nfc(pageTitle(x)?.name ?? '') === nfc(business));
    if (mine.length) errors.push(`条件の表 ${mine.map(show).join('、')} を、定義のパスの形から決められない。パスの形を、業務のページのファイルの名前で表が決まる形にする`);
  }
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
  const stops = defs.項目.filter((x) => x.無いときの扱い === '止める' && !met(x.項目)).map((x) => `「${x.項目}」の資料が無い`);
  if (defs.どれも無いとき止める項目.length && defs.どれも無いとき止める項目.every((n) => !met(n))) stops.push(`${defs.どれも無いとき止める項目.map((n) => `「${n}」`).join('と')}の資料が、どちらも無い`);
  if (stops.length) die(5, `シナリオに要る情報の資料が無い(${stops.join(' / ')})`, '資料を足すか、入力の定義の「資料との対応」に指してから、もう一度頼む');
  const pageShown = show(page.file);
  const findings = defs.項目.filter((x) => x.無いときの扱い === '足りない箇所' && !met(x.項目)).map((x) => ({
    項目: x.項目, 場所: `入力の定義の「${F.mapping}」の「${x.項目}」`, ファイル: pageShown, 行: page.line,
    問題: `「${x.項目}」を書いた資料が、業務「${business}」に無い。`,
    直し方の案: `「${x.項目}」を書いた資料を足し、入力の定義の「${F.mapping}」に指す。`,
    確かめる相手: '業務の資料を書いた人', 影響: `「${x.項目}」を使うシナリオを作れない。`,
  }));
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
    情報の項目の指摘: findings,
    仮に決めた点にする情報: defs.項目.filter((x) => x.無いときの扱い === '仮に決めた点' && !met(x.項目)).map((x) => x.項目),
    備考: (def[F.mapping][phase] ?? []).filter((r) => r.備考).map((r) => ({ 情報: r.情報, 備考: r.備考 })),
    見つからない資料: notFound,
    知らせ: [...new Set(notices)],
  };
  fs.writeFileSync(path.join(tmp, '置き場.json'), JSON.stringify(out, null, 2) + '\n');
  const { 読んだファイル: read, 確定した置き場: _, ...rest } = out;
  process.stdout.write(JSON.stringify({ 読むファイル: read, ...rest }, null, 2) + '\n');
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
