#!/usr/bin/env node
// 目的: スキルが使われるときの確かめの、ただ 1 本のプログラム。決まりの .sql をメモリの中だけの DB で動かすほかに、形、つながり、道具の版の確かめを持つ
// 引数: 次のどれか
//   <決まり.sql> [--形 <JSON Schema>] [--終了 <名前>=<読めないときの終了コード>,<形の外れの終了コード>] [--任意 <ないときに飛ばす名前>] [--基準 <フォルダ>] [--結果 <JSON のパス>] <名前>=<JSON のパス>… <名前>:=<値>… [--読めない終了 <1 か 2>] [--事実 <事実のプログラム>] [--BOMを残す] [--案内 [<名前>=]<読めないときの次にすることの文>]
// --案内 を渡すと、入力が読めないとき(ないときも)の問題の直し方がその文になり、標準エラーにも「理由: 」と「ユーザーが次にすること: 」の 2 行を出す。<名前>= を付けるとその入力だけ、付けないとすべての入力に当てる。渡さないときは出さない。終了コードは変わらない
//   形 <形のファイル(JSON Schema)> <確かめる JSON のファイル>
//   つながり <つながりの一覧のファイル> <確かめる JSON のファイル> <基準フォルダ>
//   道具 "<SKILL.md があるフォルダ>" [--prepare | --installed | --installed-again](決まりは、このファイルと同じフォルダの 道具の版.sql)
// 決まりの行「-- 案内: {…}」は、入力がない、読めない、形に外れる、のときの次にすることを決める(readGuides。書き出す.mjs でも同じ)。--案内 があるときは、--案内 が先
// 決まりの .sql: 表「要る入力」(名前。任意の欄 理由, 直し方 を持つと、その入力がないときに、その 2 つを出して 2 で終わる)と、ビュー「問題」(場所, 理由, 直し方, 終了)を作る。ビュー「知らせ」(文)は任意。
// 読むもの: 引数のファイル。形とつながりは、環境変数 SKILL_DATA_CHECK_TOOLS のフォルダか、スキルのフォルダの .tools の Ajv 一式
// 終了コード: 決まりと形とつながりは、0 は合格、1 は不合格(決まりの行の「終了」が 2 のときは 2)、2 は呼び出し、道具の誤りで判定できない。道具は、下の「道具の版」の節の説明のとおり
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { maskLines, maskText } from '../read-masked.mjs';
import { 直接か } from './動作を選ぶ.mjs';
import { 止まる文 } from './止まる文.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- SQLite。node:sqlite がない版でも import の時点では落ちないように、使うときに読む
export function openSqlite(file) {
  const emit = process.emitWarning;
  // SQLite の ExperimentalWarning だけを出さない
  process.emitWarning = (w, ...rest) => { if (/SQLite is an experimental feature/.test(String(w?.message ?? w))) return; emit.call(process, w, ...rest); };
  let DatabaseSync;
  try { DatabaseSync = process.getBuiltinModule('node:sqlite')?.DatabaseSync; } catch { DatabaseSync = null; }
  finally { process.emitWarning = emit; }
  if (!DatabaseSync || typeof DatabaseSync.prototype.function !== 'function') {
    console.error(止まる文(`Node.js 22.13.0 以上(23 系は 23.5.0 以上)が必要(今の版は ${process.version})`, スキル.nodeの次()));
    process.exit(2);
  }
  return new DatabaseSync(file);
}
// どの決まりでも使う、合格を断る SQL
const GATE_SQL = `-- 断るのは DB の制約。ビュー(または表)「問題」に行があるあいだ、表「合格」には 1 行も入らない。全部の決まりの SQL のあとに 確かめる.mjs が流す
CREATE TABLE 合格(時 TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TEMP TRIGGER 合格の条件 BEFORE INSERT ON main.合格 WHEN EXISTS(SELECT 1 FROM 問題)
BEGIN SELECT RAISE(ABORT, '問題が残っている'); END;`;

// ---- Ajv 一式
// 戻り値: { Ajv, addFormats, ajvKeywords }。読めないときは、理由とユーザーが次にすることを持つ Error を投げる
export function loadAjv() {
  const tools = process.env.SKILL_DATA_CHECK_TOOLS || path.join(スキル.dir(), '.tools');
  const nm = path.join(tools, 'node_modules');
  if (!fs.existsSync(nm)) {
    throw new Error(`理由: ${nm} がない(Ajv を入れていない)。ユーザーが次にすること: 中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すフォルダがある所を環境変数 SKILL_DATA_CHECK_TOOLS が指しているかを確かめてから、もう一度実行する`);
  }
  try {
    // .tools の中の仮のファイルを起点にすると、.tools/node_modules から読まれる
    const req = createRequire(path.join(tools, 'loader.cjs'));
    // CommonJS の module.exports か default のどちらかに本体がある
    const pick = (m) => (m && m.default) || m;
    return {
      Ajv: pick(req('ajv')),
      addFormats: pick(req('ajv-formats')),
      ajvKeywords: pick(req('ajv-keywords')),
    };
  } catch (e) {
    throw new Error(`理由: ${nm} から Ajv 一式を読めない(${e.message})。ユーザーが次にすること: 中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する`);
  }
}

// ---- 形(JSON Schema)の確かめ
// 欄の名前の中の ~ と / を、パスの区切りと取り違えないように、JSON ポインタの仕様(RFC 6901)の書き方に置き換える
const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
const show = (p) => (p === '' ? '/' : p);

// このフォルダの決まりに、呼ぶ側が持っている値を材料として渡し、出す物を返す。NUL と片方だけのサロゲートは SQL を通すと変わるので、材料にない私用領域の字に替えて渡し、戻す
export function judgeValue(rules, value) {
  const text = JSON.stringify(value, (_, v) => (v === Infinity ? Number.MAX_VALUE : v === -Infinity ? -Number.MAX_VALUE : v));
  const swap = new Map();
  let pu = 0xE000;
  const sent = text.replace(/(?<!\\)((?:\\\\)*)\\u(0000|d[89a-f][0-9a-f]{2})/g, (_, head, hex) => {
    const c = String.fromCharCode(parseInt(hex, 16));
    if (!swap.has(c)) { while (text.includes(String.fromCharCode(pu))) pu++; swap.set(c, String.fromCharCode(pu++)); }
    return head + swap.get(c);
  });
  const { 出す物 } = judgeSync({ rules: path.join(HERE, rules), inputs: { 材料: { 中身: JSON.parse(sent) } } });
  const back = new Map([...swap].map(([c, p]) => [p, c]));
  return JSON.parse(JSON.stringify(出す物), (_, v) => (typeof v === 'string' ? v.replace(/[\uE000-\uF8FF]/g, (p) => back.get(p) ?? p) : v));
}

// 形のファイルの不備を集める(合否と文は、形のファイルの不備.sql)。ptr は形のファイルの中の場所。ここは節をたどって並べるだけで、SQL の JSON の深さの上限に当たらないように、節の中の入れ子は空にして渡す
export function checkSchemaShape(schema, ptr = '', out = []) {
  const 節 = [];
  const flat = (v) => (Array.isArray(v) ? [] : v !== null && typeof v === 'object' ? {} : v);
  const walk = (s, at) => {
    if (Array.isArray(s)) { s.forEach((x, i) => walk(x, `${at}/${i}`)); return; }
    if (s === null || typeof s !== 'object') return;
    節.push({ 場所: at, 中: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'type' && Array.isArray(v) ? v.map(flat) : flat(v)])) });
    for (const key of ['properties', 'patternProperties', '$defs', 'definitions']) {
      if (s[key] && typeof s[key] === 'object') for (const [k, v] of Object.entries(s[key])) walk(v, `${at}/${key}/${esc(k)}`);
    }
    for (const key of ['items', 'additionalProperties', 'contains', 'not', 'if', 'then', 'else', 'propertyNames']) {
      if (s[key] && typeof s[key] === 'object') walk(s[key], `${at}/${key}`);
    }
    for (const key of ['allOf', 'anyOf', 'oneOf', 'prefixItems']) {
      if (Array.isArray(s[key])) s[key].forEach((x, i) => walk(x, `${at}/${key}/${i}`));
    }
  };
  walk(schema, ptr);
  if (節.length) for (const line of judgeValue('形のファイルの不備.sql', { 節 }).行) out.push(line);
  return out;
}

// Ajv の外れから、文を作るのに使う事実を集める(文と終了コードは、形の外れの問題.sql が決める)。値の字は、JSON.stringify の書き方のまま渡す
function judgeErrors(errors) {
  const 原 = errors.map((e) => {
    const p = e.params || {};
    return { 語: e.keyword, 道: e.instancePath, 欠け: esc(p.missingProperty), 余分: esc(p.additionalProperty), 型: [].concat(p.type), 値: `${JSON.stringify(e.keyword === 'enum' ? p.allowedValues : p.allowedValue)}`, 限: `${p.limit}`, 正規: `${p.pattern}`, 文: `${e.message}` };
  });
  return judgeValue('形の外れの問題.sql', { 原 });
}
// Ajv の外れを、場所と文に直す
export const describeErrors = (errors) => (errors.length ? judgeErrors(errors).原の行 : []);
export const describeError = (e) => describeErrors([e])[0];

// ファイルを読めないときの行と終了コードは 形の外れの問題.sql が決める
function unread(種, 道, e) {
  const r = judgeValue('形の外れの問題.sql', { 読めない: { 種, 道: `${道}`, 誤り: e.message } });
  return { code: r.終了, lines: [r.文] };
}

// 3 つ目の引数を渡すと、jsonPath を読まずに、その値を確かめる
export function runShape(schemaPath, jsonPath, ...given) {
  let schema, data;
  try { schema = JSON.parse(fs.readFileSync(スキル.part(schemaPath), 'utf8')); }
  catch (e) { return unread('形のファイル', schemaPath, e); }
  // 先頭の BOM は、決まりの入力(judgeSync)と同じく除いて読む
  try { data = given.length ? given[0] : JSON.parse(fs.readFileSync(スキル.part(jsonPath), 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { return unread('確かめる JSON', jsonPath, e); }
  const shapeProblems = checkSchemaShape(schema);
  if (shapeProblems.length) return { code: 1, lines: shapeProblems };
  let ajv;
  try {
    const { Ajv, addFormats, ajvKeywords } = loadAjv();
    ajv = new Ajv({ strict: true, allErrors: true });
    addFormats(ajv);
    ajvKeywords(ajv);
  } catch (e) { return { code: 2, lines: [e.message] }; }
  let validate;
  try { validate = ajv.compile(schema); }
  catch (e) { const r = judgeValue('形のファイルの不備.sql', { 読めない: e.message }); return { code: r.終了, lines: [r.文] }; }
  const errors = validate(data) ? [] : byTag(schema, data, validate.errors);
  const r = judgeErrors(errors);
  return { code: r.原の終了, lines: r.原の行, ...(errors.length ? { errors } : {}) };
}

// 根が oneOf で、どの枝も同じ欄の const で分かれる形は、その欄の値が指す枝の外れだけを返す(ほかの枝の欄を「足す」「消す」と出さないため)。合否は変わらない
function byTag(schema, data, errors) {
  const branches = schema.oneOf;
  if (!Array.isArray(branches)) return errors;
  const tag = Object.keys(branches[0]?.properties ?? {}).find((k) => branches.every((b) => b.properties?.[k]?.const !== undefined));
  if (tag === undefined || data === null || typeof data !== 'object' || Array.isArray(data)) return errors;
  const values = branches.map((b) => b.properties[tag].const);
  if (!Object.hasOwn(data, tag)) return [{ keyword: 'required', instancePath: '', schemaPath: '#/oneOf', message: `must have required property '${tag}'`, params: { missingProperty: tag } }];
  const i = values.indexOf(data[tag]);
  if (i < 0) return [{ keyword: 'enum', instancePath: `/${esc(tag)}`, schemaPath: '#/oneOf', message: 'must be equal to one of the allowed values', params: { allowedValues: values } }];
  // ほかの枝と oneOf そのものの外れだけを落とす。残りがないときは、合否を変えないように元のまま返す
  const kept = errors.filter((e) => e.schemaPath !== '#/oneOf' && !(/^#\/oneOf\/\d+\//.test(e.schemaPath) && !e.schemaPath.startsWith(`#/oneOf/${i}/`)));
  return kept.length ? kept : errors;
}

// 持っている値の形を確かめて、外れの行を返す。形のファイルか Ajv 一式を読めないときは、Error を投げる
export function valueErrors(schemaPath, value) {
  const { code, lines } = runShape(schemaPath, null, value);
  if (code === 2) throw new Error(lines[0]);
  return lines;
}

// ---- つながりの確かめ
// つながりの一覧の形(内蔵)は、つながりの一覧の形の外れ.sql が持つ
export const linkListSchema = () => judgeValue('つながりの一覧の形の外れ.sql', { 外れ: [] }).形;

// つながりの合否は つながり.sql が決める。ここは入力を渡して、外れの行の形にする
export function checkLinks(list, data, baseDir) {
  const r = judgeSync({ rules: スキル.part(path.join(スキル.dir(), 'scripts', 'shared', 'つながり.sql')), base: path.resolve(baseDir), inputs: { 一覧: { 中身: list }, 中身: { 中身: data } } });
  return r.問題.map((p) => `${p.場所}: ${p.理由}。直し方: ${p.直し方}`);
}

export function runLinks(listPath, jsonPath, baseDir) {
  let list, data;
  try { list = JSON.parse(fs.readFileSync(スキル.part(listPath), 'utf8')); }
  catch (e) { return unread('つながりの一覧', listPath, e); }
  // 先頭の BOM は、決まりの入力(judgeSync)と同じく除いて読む
  try { data = JSON.parse(fs.readFileSync(スキル.part(jsonPath), 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { return unread('確かめる JSON', jsonPath, e); }
  if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
    return { code: 2, lines: [`基準フォルダ ${baseDir} がない。直し方: フォルダのパスを直す`] };
  }
  try {
    const { Ajv } = loadAjv();
    const ajv = new Ajv({ strict: true, allErrors: true, discriminator: true });
    const validate = ajv.compile(linkListSchema());
    if (!validate(list)) {
      // 外れの文と終了コードは つながりの一覧の形の外れ.sql が決める
      const r = judgeValue('つながりの一覧の形の外れ.sql', { 外れ: validate.errors.map((e) => ({ 道: e.instancePath, 文: e.message })) });
      return { code: r.終了, lines: r.行 };
    }
  } catch (e) { return { code: 2, lines: [e.message] }; }
  let lines;
  try { lines = checkLinks(list, data, baseDir); }
  catch (e) { return { code: 2, lines: [`つながりの確かめを実行できない(${e.message.split('\n')[0]})。直し方: スキルを入れ直してから、もう一度実行する`] }; }
  // 一覧が「外れの案内」を持つときは、外れの行の前に理由(「{件数}」は外れの数になる)、後ろに次にすることを出す
  const g = lines.length ? list.外れの案内 : undefined;
  if (g) lines = [`理由: ${g.理由.replace('{件数}', lines.length)}`, ...lines, `ユーザーが次にすること: ${g.次にすること}`];
  return { code: lines.length ? 1 : 0, lines };
}

// ---- ファイルを書く
export function writeFile(to, content) {
  let 置き場;
  try {
    const 親 = path.dirname(path.resolve(to));
    fs.mkdirSync(親, { recursive: true });
    // 途中で失敗しても、書き先に欠けた中身を残さないように、同じフォルダに作った一時の置き場に書いてから置き換える
    置き場 = fs.mkdtempSync(path.join(親, '.一時-'));
    const tmp = path.join(置き場, '書く物');
    fs.writeFileSync(tmp, content);
    fs.renameSync(tmp, to);
  } catch (e) {
    if (置き場) 置き場を片付ける(置き場);
    console.error(止まる文(`${to} に書けない(${e.code ?? e.message})`, '書き先のフォルダの権限と空きを確かめて、もう一度実行する。'));
    process.exit(2);
  }
  置き場を片付ける(置き場);
}
// この実行が作った一時の置き場だけを、中の物ごと消す。片付けられなくても、呼んだ側の結果は変えない
function 置き場を片付ける(置き場) {
  try { fs.rmSync(置き場, { recursive: true, force: true }); } catch { /* 片付けられなくても続ける */ }
}
// 物を消す。元の場所では消さず、隣に作った一時の置き場へ移して、そこで消す。消せないときは、元の場所に戻してから投げる(半分だけ消えた物を残さない)
// フォルダごと: 中の物ごと消す。空だけ: 空のフォルダだけを消し、空でないときは投げる。どちらも付けないときは、ファイルとリンクだけを消す。ない物は、消したとする
export function 一時の置き場で消す(道, { フォルダごと = false, 空だけ = false } = {}) {
  const 元 = path.resolve(道);
  try { fs.lstatSync(元); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (空だけ && fs.readdirSync(元).length) throw Object.assign(new Error(`${元} は空でない`), { code: 'ENOTEMPTY' });
  const 置き場 = fs.mkdtempSync(path.join(path.dirname(元), '.一時-'));
  const 移した先 = path.join(置き場, '消す物');
  try {
    fs.renameSync(元, 移した先);
    try { if (空だけ) fs.rmdirSync(移した先); else fs.rmSync(移した先, { recursive: フォルダごと }); }
    catch (e) { fs.renameSync(移した先, 元); throw e; }
  } finally {
    // 戻せなかった物が残っているときは、空でないので消えない
    try { fs.rmdirSync(置き場); } catch { /* 残った物を消さない */ }
  }
}
// 中身が今と同じなら書かずに false を返す。違えば、その場に書いて(書き先の権限とリンクは元のまま)、読み直して true を返す。書けないか、読み直した中身が違うときは、同じフォルダの 書いた中身.sql が決めた理由(reason)と次にすること(next)と終了コード(code)を持つ Error を投げる。io は、テストが差し替える
export function writeChanged(file, body, io = fs) {
  const want = Buffer.from(body);
  const read = () => { try { return io.readFileSync(file); } catch { return null; } };
  const now = read();
  if (now !== null && want.equals(now)) return false;
  let 誤り = '';
  try { io.writeFileSync(file, want); } catch (e) { 誤り = String(e.code || e.message); }
  const got = 誤り === '' ? read() : null;
  const [p] = judgeSync({ rules: path.join(HERE, '書いた中身.sql'), inputs: { 道: { 値: file }, 親: { 値: path.dirname(file) }, 誤り: { 値: 誤り }, 同じ: { 値: got !== null && want.equals(got) ? '1' : '0' } } }).問題;
  if (p) throw Object.assign(new Error(p.理由), { code: p.終了, reason: p.理由, next: p.直し方, lines: [] });
  return true;
}


// ---- 決まりの .sql を動かす
const squash = (s) => String(s).replace(/\s+/g, ' ').trim();
const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v !== null && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
// ---- テストケースとシナリオの識別(指紋の JSON の引用と同じそろえ方)
export const canonical = canon;
// 種類ごとの、識別の元になる欄。後の回や流し直しで書き換わる欄(流れの中身、仮に決めた中身、前提条件、手順、結果)は入れない。「引用」は、空白をそろえる
const IDENTITY_FIELDS = {
  テストケース: ['対象', 'テスト観点', '確かめること', 'テスト技法'], シナリオ: ['名前', '業務', '種類'], 仮: ['テストベースのどこが読めなかったか'], 指摘: ['ファイル', '引用', '種類'],
  候補: ['名前', '出典'], 決まり: ['文'], 流れ: ['流れ', '出典'], 網羅: ['種類', '確かめるべきもの'], 足りない箇所: ['種類', '名前'],
};
function identityText(kind, row) {
  if (!Object.hasOwn(IDENTITY_FIELDS, kind)) throw new Error('識別の種類が決まった値でない: ' + kind);
  const r = row !== null && typeof row === 'object' && !Array.isArray(row) ? row : {};
  return canon(Object.fromEntries(IDENTITY_FIELDS[kind].map((k) => [k, k === '引用' && typeof r[k] === 'string' ? squash(r[k]) : r[k]])));
}
const digest = (kind, key, n) => crypto.createHash('sha256').update(`${kind}\n${key}${n > 0 ? `#${n}` : ''}`).digest('hex').slice(0, 16);
// 同じ中身が 2 件以上あるときは、2 件目から出現の順の番号を足して分ける(同じ入力なら、何度作り直しても同じになる)
export const identityOf = (kind, row, n = 0) => digest(kind, identityText(kind, row), n);
export function assignIdentities(rows, kind) {
  const seen = new Map();
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const key = identityText(kind, row);
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    return digest(kind, key, n);
  });
}

const toks = (p) => p.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
const stat = (p) => { try { return fs.statSync(p); } catch { return null; } };

// コメントを空白に置き換える。strings が true のときは、文字列と正規表現のリテラルの中身も空白にする。テンプレートの文字列の ${…} の中はコードとして残す。
// 字の位置と行の番号が変わらないように、改行を残す。
export function blankCode(s, strings = false) {
  let out = '';
  let q = '';
  let cls = false;
  let prev = '';
  let word = '';
  const outer = [];
  let depth = 0;
  const REGEX_BEFORE = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', 'return']);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') { out += strings ? ' '.repeat(Math.min(2, s.length - i)) : c + (s[i + 1] ?? ''); i++; continue; }
      if (q === '`' && c === '$' && s[i + 1] === '{') { out += '${'; i++; outer.push(depth); depth = 0; q = ''; prev = '{'; continue; }
      if (q === '/' && c === '[') cls = true;
      else if (q === '/' && c === ']') cls = false;
      else if ((q === '/' && c === '/' && !cls) || (q !== '/' && c === q) || (q === '/' && c === '\n')) { q = ''; out += c; prev = ')'; continue; }
      out += strings && c !== '\n' ? ' ' : c;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { q = c; out += c; word = ''; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') { out += ' '; i++; } i--; continue; }
    if (c === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      const j = e < 0 ? s.length : e + 2;
      // 改行のほかの字を空白にして、行の番号を変えずにコメントを消すため
      out += s.slice(i, j).replace(/[^\n]/g, ' ');
      i = j - 1;
      continue;
    }
    if (c === '/' && REGEX_BEFORE.has(prev)) { q = '/'; cls = false; out += c; word = ''; continue; }
    if (c === '{') depth++;
    if (c === '}') {
      if (depth === 0 && outer.length > 0) { depth = outer.pop(); q = '`'; out += c; continue; }
      depth--;
    }
    out += c;
    // 直前の字か語を覚えて、行の頭と return のあとと記号のあとの / を正規表現の始まりと見るため
    if (c === '\n') { prev = ''; word = ''; } else if (/[\w$]/.test(c)) { word += c; prev = word; } else if (!/\s/.test(c)) { prev = c; word = ''; } else word = '';
  }
  return out;
}

// JavaScript(TypeScript)の字を、字句の行の並びにする。注記、文字列、正規表現の区切り方は blankCode と同じ。
// 行: { 種, 始, 終, 深, 親, 行, 字 }。種は 名、数、文字列、雛形、正規、注記、記号。始と終は JavaScript の字の位置(終は含まない)、行は 1 始まり。
// 深は括弧の深さ、親はいちばん内側の開き括弧の行の番号(0 始まり。外側は null)。開きと閉じの括弧の深と親は、括弧の外の値。
// 雛形の文字列は ${ と } で切り、${ で終わる行は開き括弧、} で始まる行は閉じ括弧としても数える
export function tokenizeJS(s) {
  const out = [];
  const open = [];
  const BEFORE_REGEX = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', 'return']);
  const WORD = /[\p{ID_Continue}$\u200c\u200d]+/uy;
  const PUNCT = />>>=|===|!==|>>>|\*\*=|<<=|>>=|&&=|\|\|=|\?\?=|\.\.\.|=>|==|!=|<=|>=|&&|\|\||\?\?|\?\.(?!\d)|\+\+|--|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|<<|>>|\*\*|[\s\S]/y;
  let prev = '';
  let line = 1;
  let i = 0;
  const add = (種, a, b) => {
    const 字 = s.slice(a, b);
    out.push({ 種, 始: a, 終: b, 深: open.length, 親: open.length ? open[open.length - 1].i : null, 行: line, 字 });
    line += 字.split('\n').length - 1;
  };
  // 雛形の文字列を、位置 from(` か })から、次の ` か ${ まで読む
  const template = (from) => {
    let k = from + 1;
    while (k < s.length && s[k] !== '`' && !(s[k] === '$' && s[k + 1] === '{')) k += s[k] === '\\' ? 2 : 1;
    const hole = s[k] === '$';
    const end = Math.min(s.length, k + (hole ? 2 : 1));
    add('雛形', from, end);
    if (hole) { open.push({ i: out.length - 1, hole: true }); prev = '{'; } else prev = ')';
    return end;
  };
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { if (c === '\n') { line++; prev = ''; } i++; continue; }
    if (c === '/' && (s[i + 1] === '/' || s[i + 1] === '*')) {
      let e;
      if (s[i + 1] === '/') { e = s.indexOf('\n', i); if (e < 0) e = s.length; } else { e = s.indexOf('*/', i + 2); e = e < 0 ? s.length : e + 2; }
      add('注記', i, e); i = e; continue;
    }
    if (c === '`') { i = template(i); continue; }
    if (c === "'" || c === '"' || (c === '/' && BEFORE_REGEX.has(prev))) {
      let k = i + 1;
      let cls = false;
      for (; k < s.length; k++) {
        if (s[k] === '\\') { k++; continue; }
        if (c === '/' && s[k] === '\n') break;
        if (c === '/' && s[k] === '[') cls = true;
        else if (c === '/' && s[k] === ']') cls = false;
        else if (s[k] === c && !cls) break;
      }
      const e = Math.min(s.length, k + 1);
      add(c === '/' ? '正規' : '文字列', i, e); i = e; prev = ')'; continue;
    }
    WORD.lastIndex = i;
    const w = WORD.exec(s);
    if (w) { add(/^\d/.test(w[0]) ? '数' : '名', i, i + w[0].length); i += w[0].length; prev = w[0]; continue; }
    if (c === '}' && open[open.length - 1]?.hole) { open.pop(); i = template(i); continue; }
    PUNCT.lastIndex = i;
    const p = PUNCT.exec(s)[0];
    if (/^[)\]}]$/.test(p)) open.pop();
    add('記号', i, i + p.length);
    if (/^[([{]$/.test(p)) open.push({ i: out.length - 1 });
    i += p.length;
    prev = p[p.length - 1];
  }
  return out;
}

// 道具を読めないときは、理由を持つ Error を投げる。上のフォルダの node_modules の、版の違うものを読まないように、先に有無を見る
export function loadParsers() {
  const tools = path.resolve(process.env.SKILL_DATA_CHECK_TOOLS || path.join(スキル.dir(), '.tools'));
  const req = createRequire(path.join(tools, 'loader.cjs'));
  return ['acorn', 'eslint-scope'].map((name) => {
    if (!fs.existsSync(path.join(tools, 'node_modules', name))) throw new Error(`${path.join(tools, 'node_modules')} に ${name} がない`);
    try { return req(name); } catch (e) { throw new Error(`${name} を読めない(${e.message.split('\n')[0]})`); }
  });
}

// script、module の順に読む。どちらでも読めないときは null
export function readCode(src) {
  const [acorn, eslintScope] = loadParsers();
  let ast, sourceType;
  for (sourceType of ['script', 'module']) try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType, allowHashBang: true, ranges: true, locations: true }); break; } catch { ast = null; }
  if (!ast) return null;
  const lines = src.split(/\r\n|[\n\r\u2028\u2029]/);
  const lineOf = (n) => lines[n.loc.start.line - 1].trim();
  const plain = (n) => JSON.stringify(n, (k, v) => (['start', 'end', 'loc', 'range', 'raw'].includes(k) ? undefined : typeof v === 'bigint' ? `${v}n` : v));
  const 節 = [];
  const walk = (n, 親, 欄) => {
    const i = 節.length;
    節.push({ i, 親, 欄, 種: n.type, 名: n.name, 式: Boolean(n.computed), 略: Boolean(n.shorthand || n.method || (n.kind && n.kind !== 'init')), ...(/^(?:Call|Chain)Expression$/.test(n.type) ? { 形: plain(n) } : {}), ...(n.type === 'ExpressionStatement' ? { 文: src.slice(n.start, n.end) } : {}) });
    for (const [k, v] of Object.entries(n)) if (k !== 'loc' && k !== 'range') for (const c of [v].flat()) if (typeof c?.type === 'string') walk(c, i, k);
  };
  walk(ast, null, null);
  const { scopes } = eslintScope.analyze(ast, { ecmaVersion: 2024, sourceType });
  const at = (s) => scopes.indexOf(s);
  return {
    節,
    範囲: scopes.map((s, i) => ({ i, 上: at(s.upper), 関数: at(s.variableScope), 種: s.type, 厳: s.isStrict })),
    宣言: scopes.flatMap((s, i) => s.variables.flatMap((v) => v.defs.map((d, j) => ({ 範囲: i, 名: v.name, j, 位置: d.name.start, 行: lineOf(d.name), 上がる: d.type === 'FunctionName' && d.node.type === 'FunctionDeclaration' && !d.node.async && !d.node.generator })))),
    参照: scopes.flatMap((s, i) => s.references.filter((r) => !r.init).map((r) => ({ 範囲: i, 名: r.identifier.name, 行: lineOf(r.identifier) }))),
  };
}

// SQL から呼ぶ関数。どれも値を返すだけで、合否はビューが決める。export は、同じ関数を使う別の SQL の実行(e2eを動かす.mjs など)のため
export function register(db, base) {
  const fn = (name, f, opt = {}) => db.function(name, { deterministic: true, ...opt }, f);
  const texts = new Map();
  const logical = (rel) => (typeof rel !== 'string' || rel === '' ? null : path.resolve(base, rel));
  const full = (rel) => { const p = logical(rel); return p !== null && /[\\/](assets|references)[\\/]/.test(p) ? スキル.part(p) : p; };
  const read = (rel) => { if (!texts.has(rel)) { let t = null; const a = full(rel); if (a) try { t = fs.readFileSync(a, 'utf8'); } catch { t = null; } texts.set(rel, t); } return texts.get(rel); };
  db.function('行の範囲', { deterministic: true, varargs: true }, (...x) => { const [s, a, b] = x.length === 3 ? x : [path.join(String(x[0] ?? ''), String(x[1] ?? '')), x[2], x[3]]; const t = read(s); return t === null ? null : t.split(/\r?\n/).slice(Number(a) - 1, Number(b)).join('\n'); });
  // JS空白(コード, 字も): 注記を空白にする。字も が 1 のときは、文字列と正規表現の中身も空白にする
  fn('JS空白', (s, strings) => (s === null ? null : blankCode(String(s), strings === 1)), { varargs: true });
  // 字句(コード): 字句の行の配列の JSON(行の形は tokenizeJS)。json_each で読む
  fn('字句', (s) => (s === null ? null : JSON.stringify(tokenizeJS(String(s)))));
  // 伏せる(字): パスワードの字を伏せた字
  fn('伏せる', (s) => (s === null ? null : maskText(String(s))));
  // 構文の行(コード): readCode の結果の JSON。構文として読めないときは NULL
  fn('構文の行', (s) => { const r = s === null ? null : readCode(String(s)); return r === null ? null : JSON.stringify(r); });
  // 字コードの全文(道): UTF-8 として読めなければ Shift_JIS として読んだ全文。読めないときは NULL
  fn('字コードの全文', (s) => { try { const b = fs.readFileSync(full(s)); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('shift_jis').decode(b); } } catch { return null; } });
  // モジュールの欄(道, 書き出しの名前の配列, 欄の配列): 名前の順で最初にある書き出しの各要素から、挙げた欄だけを取る。ほかの欄の値は返さない
  fn('モジュールの欄', (s, names, fields) => {
    try {
      const m = createRequire(import.meta.url)(fs.realpathSync(full(s)));
      const list = JSON.parse(names).map((n) => m[n]).find((x) => x !== null && x !== undefined) ?? [];
      return JSON.stringify({ 行: list.map((x) => Object.fromEntries(JSON.parse(fields).map((f) => [f, x?.[f]]))) });
    } catch (e) { return JSON.stringify({ 誤り: String(e.message).split('\n')[0] }); }
  });
  // 伏せた行(道): ファイルの全文を見て伏せた行の配列を {行} の JSON で返す。読めないときは {誤り: 符号か文}。道は、基準で解いた道を渡す
  fn('伏せた行', (s) => { try { return JSON.stringify({ 行: maskLines(fs.readFileSync(s, 'utf8')).lines }); } catch (e) { return JSON.stringify({ 誤り: String(e.code || e.message) }); } }, { deterministic: false });
  // 伏せる値(道): ファイルの中の伏せる字を [[行の番号, [値, …]], …] の JSON で返す。読めないときは NULL。値はパスワードの字なので、決まりは理由にも出す物にも出さない
  fn('伏せる値', (s) => {
    let text;
    try { text = fs.readFileSync(full(s), 'utf8'); } catch { return null; }
    // 中の誤りの文に本文や値が入らないように、決まった文で断る
    try { return JSON.stringify([...maskLines(text).values]); } catch { throw new Error(`伏せる字を調べられない: ${s}`); }
  });
  // 読めない理由(道): ファイルを読めないときの誤りの符号(EACCES など)。読めるか、ないときは NULL
  fn('読めない理由', (s) => { try { fs.readFileSync(full(s)); return null; } catch (e) { return e.code === 'ENOENT' ? null : e.code ?? null; } });
  // 字のJSONの誤り(字): 引数で受けた字を JSON として読めないときの解析の文。読めるときは NULL
  fn('字のJSONの誤り', (s) => { try { JSON.parse(s); return null; } catch (e) { return e.message; } });
  // JSONの誤り(道): ファイルを JSON として読めないときの解析の文。読めるか、ファイルがないか読めないときは NULL
  fn('JSONの誤り', (s) => { let t; try { t = fs.readFileSync(full(s), 'utf8'); } catch { return null; } try { JSON.parse(t); return null; } catch (e) { return e.message; } });
  fn('読み直す', (s) => { if (s === null) return null; try { return JSON.stringify(JSON.parse(s)); } catch { return s; } });
  fn('分ける', (s, re) => JSON.stringify(String(s ?? '').split(new RegExp(re, 'u'))));
  fn('regexp', (re, s) => (s === null ? 0 : new RegExp(re, 'u').test(String(s)) ? 1 : 0));
  // 正規表現か(JSON の字の値): 値の字が、旗なしの new RegExp で読めれば 1。NUL と片方だけのサロゲートが SQL で変わらないように、-> で取り出した JSON の字のまま受ける
  fn('正規表現か', (j) => { try { new RegExp(JSON.parse(j)); return 1; } catch { return 0; } });
  fn('そろえ', (s) => (s === null ? '' : squash(s)));
  fn('空か', (s) => (typeof s !== 'string' || s.trim() === '' ? 1 : 0));
  fn('刈る', (s) => (s === null ? null : String(s).trim()));
  fn('数', (s) => (s === null ? null : Number(s)));
  fn('解く', (s) => (s === null ? null : path.resolve(base, String(s))));
  fn('つなぐ', (a, b) => path.resolve(base, String(a ?? ''), String(b ?? '')));
  fn('実体', (s) => { try { return s === null ? null : fs.realpathSync(full(s)); } catch { return null; } });
  fn('ファイルか', (s) => (stat(full(s))?.isFile() ? 1 : 0));
  // 調べられないときの誤りも返す形の 2 つ(フォルダか(道, 1)、ハッシュ(道, 1))の共通部。{"値", "理由": 誤りの文か null, "1行目", "場所": 誤りの記録の「at 」で始まる 1 つ目の行} の JSON を返す。誤りの文の道が渡した字と同じになるように、基準が実行した場所のときは、道を解かずに読む
  const tried = (s, work) => {
    try { return JSON.stringify({ 値: work(base === process.cwd() ? s : full(s)), 理由: null, '1行目': null, 場所: null }); }
    catch (e) { return JSON.stringify({ 値: null, 理由: String(e.message), '1行目': String(e.message).split('\n')[0], 場所: String(e.stack).split('\n').find((l) => /^\s+at /.test(l))?.trim() ?? null }); }
  };
  // フォルダか(道): フォルダなら 1、ほかは 0(調べられないときも 0)。フォルダか(道, 1): 上の JSON(値は 1 か 0。ないパスは 0 で、ほかの理由で調べられないときは理由)
  fn('フォルダか', (s, ...詳しい形) => (詳しい形.length ? tried(s, (p) => (fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ? 1 : 0)) : stat(full(s))?.isDirectory() ? 1 : 0), { varargs: true });
  fn('全文', (s) => read(s));
  // フォルダの中の名前の一覧(深い方まで見るときは、フォルダからの相対パス)。フォルダがないときは空。あるのに読めないときは、空と取り違えないように失敗にする(終了コード 2)
  fn('一覧', (s, deep) => {
    if (full(s) === null) return '[]';
    try { return JSON.stringify(fs.readdirSync(full(s), { recursive: deep === 1 }).map(String)); }
    catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return '[]'; throw new Error(`フォルダを読めない: ${e.path ?? s}(${e.code ?? e.message})`); }
  });
  fn('リンクか', (s) => { try { return fs.lstatSync(full(s)).isSymbolicLink() ? 1 : 0; } catch { return 0; } });
  fn('名前', (s) => path.basename(String(s)));
  fn('親', (s) => path.dirname(String(s)));
  // Markdown の表の行のセル(「\\|」は縦線の字)
  fn('表のセル', (s) => JSON.stringify(String(s).split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'))));
  // 「*」だけをどんな字の並びにも当たる印として比べる
  fn('型に合う', (pattern, name) => (new RegExp(`^${String(pattern).split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(String(name)) ? 1 : 0));
  const split = new Map();
  const linesOf = (s) => { if (!split.has(s)) { const t = read(s); split.set(s, t === null ? null : t.split(/\r?\n/)); } return split.get(s); };
  fn('行の数', (s) => linesOf(s)?.length ?? null);
  fn('行の文', (s, n) => linesOf(s)?.[n - 1] ?? null);
  // つながり.sql が使う事実。基準内の道を読むかは 形の外れの問題.sql が決める。1 行につき何度も呼ばれるので、道ごとに覚える
  const inside = new Map();
  fn('基準内', (rel) => {
    if (typeof rel !== 'string' || rel === '') return null;
    if (!inside.has(rel)) {
      const 絶対 = path.isAbsolute(rel);
      const 根 = path.resolve(base);
      const 道 = 絶対 ? path.normalize(rel) : path.resolve(根, rel);
      inside.set(rel, judgeValue('形の外れの問題.sql', { 基準: { 道, 根, 区切り: path.sep, 絶対: Number(絶対) } }).読む ? 道 : null);
    }
    return inside.get(rel);
  });
  fn('読み解く', (t) => { if (t === null) return null; try { return JSON.stringify(JSON.parse(t)); } catch { return null; } });
  fn('字', (v) => (v === null ? null : String(v)));
  // 外れの文に値を入れるときの字(欄がないときは undefined)
  fn('表示', (t) => (t === null ? 'undefined' : String(JSON.parse(t))));
  fn('整数か', (v) => (Number.isInteger(v) ? 1 : 0));
  fn('欄の道', (k) => String(k).replace(/~/g, '~0').replace(/\//g, '~1'));
  fn('指す', (j, ptr) => { let c = JSON.parse(j); for (const t of toks(ptr)) { if (c === null || typeof c !== 'object' || !(t in c)) return null; c = c[t]; } return JSON.stringify(c); });
  fn('集める', (j, ptr) => { const out = []; const go = (n, ts) => { if (!ts.length) { if (typeof n === 'string' || typeof n === 'number') out.push(String(n)); return; } const [t, ...r] = ts; if (t === '*') { if (Array.isArray(n)) n.forEach((x) => go(x, r)); } else if (n !== null && typeof n === 'object' && t in n) go(n[t], r); }; if (j !== null) try { go(JSON.parse(j), toks(ptr)); } catch { return null; } return JSON.stringify(out); });
  const pick = (row, fields, sq) => { const r = JSON.parse(row ?? '{}'); return Object.fromEntries(fields.split(',').map((k) => [k, k === sq && typeof r[k] === 'string' ? squash(r[k]) : r[k]])); };
  fn('鍵', (row, fields, sq) => canon(pick(row, fields, sq)));
  fn('指紋', digest);
  fn('全部の語', (re, s) => JSON.stringify([...s.matchAll(new RegExp(re, 'g'))].map((x) => x[1] ?? x[0])));
  // 字の引数の 3 つ。NULL は NULL のまま返す。sha256 と sha1 は UTF-8 の字の 16 進(ファイルの中身は ハッシュ(パス))
  fn('NFC', (s) => (s === null ? null : String(s).normalize('NFC')));
  // 全角の数字と記号を半角にそろえる
  fn('NFKC', (s) => (s === null ? null : String(s).normalize('NFKC')));
  for (const kind of ['sha256', 'sha1']) fn(kind, (s) => (s === null ? null : crypto.createHash(kind).update(String(s)).digest('hex')));
  // ハッシュ(道): ファイルのバイトの sha256 の 16 進。読めないときは NULL。ハッシュ(道, 1): 読めないときの誤りも返す JSON(上の フォルダか と同じ形。値は 16 進)
  const digestOf = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  fn('ハッシュ', (s, ...詳しい形) => { if (詳しい形.length) return tried(s, digestOf); try { return digestOf(full(s)); } catch { return null; } }, { varargs: true });
  // 探す(フォルダ, 語の配列の JSON, 決め方の JSON): フォルダの下のファイルから語を持つ行を探し、{語: ["フォルダからの相対パス:行の番号", …]} を返す。名前の順に深さ優先で見る。ファイルの中身は返さない
  // 決め方: 除くフォルダ(名前の配列)、除くファイル(名前の正規表現)、上限(この大きさ以上は読まない)、中身で除く(当たる中身のファイルは読まない。英字の大小を区別しない)、件数(1 つの語の上限)。NUL の字を持つファイル、リンク、読めないフォルダとファイルは飛ばす
  fn('探す', (dir, words, how) => {
    const o = JSON.parse(how); const names = JSON.parse(words); const root = full(dir);
    const hits = new Map(names.map((n) => [n, []]));
    const skip = new Set(o.除くフォルダ ?? []);
    const skipName = o.除くファイル ? new RegExp(o.除くファイル, 'u') : null;
    const skipText = o.中身で除く ? new RegExp(o.中身で除く, 'i') : null;
    const go = (d) => {
      let list;
      try { list = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); } catch { return; }
      for (const e of list) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!skip.has(e.name)) go(p); continue; }
        if (!e.isFile() || skipName?.test(e.name)) continue;
        let buf;
        try { if (o.上限 !== undefined && fs.statSync(p).size >= o.上限) continue; buf = fs.readFileSync(p); } catch { continue; }
        if (buf.includes(0)) continue;
        const text = buf.toString('utf8');
        if (skipText?.test(text)) continue;
        const lines = text.split('\n');
        for (const n of names) {
          const h = hits.get(n);
          for (let i = 0; i < lines.length && h.length < (o.件数 ?? Infinity); i++) if (lines[i].includes(n)) h.push(`${path.relative(root, p).split(path.sep).join('/')}:${i + 1}`);
        }
      }
    };
    if (root !== null && names.length) go(root);
    return JSON.stringify(Object.fromEntries(hits));
  });
  // 道(a, b): path.join と同じつなぎ方(相対の道は相対のまま)
  fn('道', (a, b) => path.join(String(a ?? ''), String(b ?? '')));
  // 形の外れ(形のファイル, 確かめる JSON の道[, 値の JSON の字]): 3 つ目を渡すと、ファイルを読まずに、その値を確かめる。引数で道が決まらず、決まりの中で道が決まるファイルの形を確かめる。確かめる.mjs 形 と同じ {code, lines}(0 は合う、1 は外れ、2 は読めないか Ajv がない)を返す
  db.function('形の外れ', { varargs: true }, (schema, file, ...text) => JSON.stringify(runShape(full(schema), full(file), ...(text.length ? [JSON.parse(text[0])] : []))));
  // 決まりの結果(決まりの .sql, 入力の JSON, 基準のフォルダ): 基準の違う決まりを中で動かし、judgeSync の結果({問題, 知らせ, 出す物})を JSON の字で返す。入力は {名前: {値} か {中身}}
  db.function('決まりの結果', (rules, inputs, at) => JSON.stringify(judgeSync({ rules: logical(rules), base: full(at) ?? base, inputs: JSON.parse(inputs) })));
  fn('在るか', (s) => (s !== null && fs.existsSync(full(s) ?? '') ? 1 : 0));
  // スキルのフォルダ(): 動かしているスキルの SKILL.md があるフォルダの道
  fn('スキルのフォルダ', () => スキル.dir());
  fn('env読む', (s) => { try { return JSON.stringify(process.getBuiltinModule('node:util').parseEnv(fs.readFileSync(full(s), 'utf8'))); } catch { return null; } });
  fn('逃がす', (s) => (s === null ? null : String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  fn('題名', (s) => { const t = read(s); return t === null ? '[]' : JSON.stringify([...t.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => [t.slice(0, m.index).split('\n').length, m[2]])); });
  fn('大きさ', (s) => stat(full(s))?.size ?? null);
  // 更新時刻(道): ファイルを最後に書いた時刻のミリ秒。ないときは NULL
  fn('更新時刻', (s) => stat(full(s))?.mtimeMs ?? null);
  // 時刻の数(字): JavaScript の Date.parse と同じ読み方で読んだ時刻のミリ秒。読めない字は NULL
  fn('時刻の数', (s) => { const n = Date.parse(s ?? ''); return Number.isNaN(n) ? null : n; });
  // 生の全文(道): 道を整えずに(path.resolve を通さずに)読んだ全文。ない親フォルダを通る道を、fs と同じく読めないとするため。読めないときは NULL
  fn('生の全文', (s) => { try { return fs.readFileSync(String(s), 'utf8'); } catch { return null; } }, { deterministic: false });
  // 生の読めない文(道, 調べ): 道を整えずに読んだ(調べ が 1 のときは fs.statSync で調べた)ときの誤りの {文, 符号}(e.message と e.code)の JSON。読めるときは NULL
  fn('生の読めない文', (s, st) => { try { if (st === 1) fs.statSync(String(s)); else fs.readFileSync(String(s)); return null; } catch (e) { return JSON.stringify({ 文: e.message, 符号: e.code ?? null }); } }, { deterministic: false, varargs: true });
  // 表の一覧(道): SQLite のファイルを読み取り専用で開き、表の名前(sqlite_ で始まる表を除く)を {names: [名前]} の JSON で返す。開けないか読めないときは {error: 理由}
  fn('表の一覧', (s) => {
    try {
      const db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(full(s), { readOnly: true });
      try { return JSON.stringify({ names: db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name) }); } finally { db.close(); }
    } catch (e) { return JSON.stringify({ error: e.message }); }
  });
  fn('URLの道', (u) => { if (u === null || !/^https?:\/\//u.test(u)) return u; try { const x = new URL(u); return `${x.pathname}${x.search}`; } catch { return u; } });
}

// 決まりの行「-- 案内: {"名": [入力], "ない": 文, "読めない": 文, "形": 文}」(何行でもよい。名がないときは、すべての入力)を読む。ファイルがない、読めないか JSON でない、形に外れる、のそれぞれのときの、次にすることになる。ない がないときは 読めない を使い、文がないときは、共通の文のまま
function readGuides(rules) {
  let lines;
  return (name, 時) => {
    lines ??= [...fs.readFileSync(スキル.part(rules), 'utf8').matchAll(/^-- 案内: (.+)$/gm)].map((m) => JSON.parse(m[1]));
    const own = lines.find((l) => !l.名 || l.名.includes(name));
    return own?.[時] ?? (時 === 'ない' ? own?.読めない : undefined);
  };
}
// 形のファイル(JSON Schema)の確かめ。形のファイル自体が閉じていないときも問題にする
function shapeProblems(schemaPath, name, data, 案内) {
  const schema = JSON.parse(fs.readFileSync(スキル.part(schemaPath), 'utf8'));
  const bad = checkSchemaShape(schema);
  // 問題の行の場所、理由、直し方、終了コードは 形の外れの問題.sql が決める
  const rows = (外れ) => judgeValue('形の外れの問題.sql', { 名: name, 形: String(schemaPath), 不備: bad, 外れ, 案内 }).行;
  if (bad.length) return rows([]);
  const { Ajv, addFormats, ajvKeywords } = loadAjv();
  const ajv = new Ajv({ strict: true, allErrors: true });
  addFormats(ajv);
  ajvKeywords(ajv);
  const validate = ajv.compile(schema);
  if (validate(data)) return [];
  return rows(describeErrors(validate.errors));
}

// 表「合格」へ 1 行を入れてみる。入れば問題はない。断られたときは、理由の行を返す
function gate(db) {
  db.exec(GATE_SQL);
  try { db.exec('INSERT INTO 合格 DEFAULT VALUES'); return []; }
  catch (e) {
    if (!e.message.includes('問題が残っている')) throw e;
    return db.prepare('SELECT * FROM 問題').all().map((r) => ({ 場所: r.場所, 理由: r.理由, 直し方: r.直し方, 終了: r.終了 ?? 1 }));
  }
}

// inputs: 名前 → { パス } か { 値 }
export async function judge(options) {
  const { facts, base = process.cwd(), inputs = {} } = options;
  let made;
  if (facts) {
    const make = (await import(pathToFileURL(path.resolve(facts)).href)).default;
    const pick = (key) => Object.fromEntries(Object.entries(inputs).filter(([, v]) => key in v).map(([k, v]) => [k, v[key]]));
    made = await make(pick('値'), base, pick('パス'));
  }
  return judgeSync({ ...options, made });
}

// ---- 字を替える(呼ぶ側が、渡す字と戻す字を選ぶとき)
// SQL を通すと変わる字。NUL は字の終わりになり、片方だけのサロゲートは別の字になる
export const SQLで変わる字 = /\0|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
// 探す物(字か値)のどこにもない私用領域の字を 1 つ返す。NUL だけを替えて渡す所と、SQL が区切りに使う字を替える所が使う
export function ない字(探す物, 始め = 0xE000) {
  const all = JSON.stringify(探す物) ?? '';
  while (all.includes(String.fromCharCode(始め))) 始め++;
  return String.fromCharCode(始め);
}
// 替える字を、探す物(字か値)のどこにもない私用領域の字に 1 種ずつ替える関数(替える)と、元に戻す関数(戻す)を返す。どちらも字か値を受け取り、値のときは、中の字の値だけを替えた写しを返す(欄の名前は替えない)
export function 字を替える(探す物, 替える字 = SQLで変わる字) {
  const swap = new Map(); const back = new Map();
  let 次 = 0xE000;
  const walk = (f) => (v) => (typeof v === 'string' ? f(v) : v === undefined ? v : JSON.parse(JSON.stringify(v), (_, x) => (typeof x === 'string' ? f(x) : x)));
  return {
    替える: walk((s) => s.replace(替える字, (c) => {
      if (!swap.has(c)) { const p = ない字(探す物, 次); 次 = p.charCodeAt(0) + 1; swap.set(c, p); back.set(p, c); }
      return swap.get(c);
    })),
    戻す: walk((s) => s.replace(/[\uE000-\uF8FF]/g, (p) => back.get(p) ?? p)),
  };
}

// ---- 字を守る(judgeSync の指定「守る」)
// NUL は SQL の字の終わりになり、片方だけのサロゲートは SQL を通すと別の字になる。守る値の字(欄の名前を含む)を、私用領域の字に 1 種ずつ替えて SQL に渡し、受け取る所で元の字に戻す
// 替える先は、渡す値にも、SQL の関数が返した字にもない字を選ぶ。返した字にあとから同じ字があったときは、その字も別の字に替えるので、入力にもともとある字は元のまま戻る
function charKeeper(given) {
  const to = new Map(); const back = new Map(); const seen = new Set(given.match(/[\uE000-\uF8FF]/g));
  let next = 0xE000;
  const swap = (c) => {
    let p = to.get(c);
    if (p === undefined) {
      do p = String.fromCharCode(next++); while (seen.has(p));
      to.set(c, p); back.set(p, c);
    }
    return p;
  };
  const each = (f) => { const go = (v) => (typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map(go) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [f(k), go(x)])) : v); return go; };
  const enc = (s) => s.replace(/\0|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uE000-\uF8FF]/g, (c) => {
    if (c < '\uE000' || c > '\uF8FF' || back.has(c)) return swap(c);
    seen.add(c);
    return c;
  });
  const dec = (s) => s.replace(/[\uE000-\uF8FF]/g, (p) => back.get(p) ?? p);
  const json = (s) => { if (!/^\s*[[{"]/.test(s)) return false; try { JSON.parse(s); return true; } catch { return false; } };
  // SQL の関数に渡る JSON の字の中では、JSON.stringify と同じ書き方で戻す(識別の元になる字を、JavaScript で作るときと同じにするため)
  const arg = (s) => (back.size === 0 || !/[\uE000-\uF8FF]/.test(s) ? s : json(s) ? s.replace(/[\uE000-\uF8FF]/g, (p) => (back.has(p) ? JSON.stringify(back.get(p)).slice(1, -1) : p)) : dec(s));
  // 関数が返す JSON の字は、\u0000 などの書き方を SQL が読み解くので、中の字を替える
  const result = (s) => (/\\u(?:0000|[dD][89a-fA-F])/.test(s) && json(s) ? JSON.stringify(each(enc)(JSON.parse(s))) : enc(s));
  return {
    send: (v) => { const t = JSON.stringify(v); return t === undefined ? v : each(enc)(JSON.parse(t)); },
    // 1 字も替えていないときは、戻す字がないので、そのまま返す
    receive: (v) => (back.size === 0 ? v : each(dec)(v)),
    // SQL から呼ぶ関数は、元の字を受け取り、戻り値を替えて SQL に返す
    wrap: (db) => ({
      function(name, ...rest) {
        const f = rest.pop();
        const g = (...a) => { const r = f(...a.map((x) => (typeof x === 'string' ? arg(x) : x))); return typeof r === 'string' ? result(r) : r; };
        Object.defineProperty(g, 'length', { value: f.length });
        return db.function(name, ...rest, g);
      },
    }),
  };
}

// 守る: 字を守る値の名前(「値」と「中身」の入力と、事実の名前)の並び。指定しない呼び出しと、挙げない値は、字を替えない
export function judgeSync({ rules, schema, schemas = {}, codes = {}, base = process.cwd(), inputs = {}, unreadable = 1, made, keepBom = false, guides, 守る }) {
  const keeper = 守る ? charKeeper(JSON.stringify([inputs, made])) : null;
  const kept = (name, v) => (keeper && 守る.includes(name) ? keeper.send(v) : v);
  const restore = (v) => (keeper ? keeper.receive(v) : v);
  const guide = readGuides(rules);
  const db = openSqlite(':memory:');
  try {
    register(keeper?.wrap(db) ?? db, base);
    db.exec('CREATE TABLE ファイル(名前 TEXT PRIMARY KEY, パス TEXT, 中身 TEXT); CREATE TABLE 値(名前 TEXT PRIMARY KEY, 値 TEXT)');
    const problems = [];
    let first = true;
    for (const [name, v] of Object.entries(inputs)) {
      if (v.任意 && !fs.existsSync(path.resolve(base, v.パス))) continue;
      if ('値' in v) { db.prepare('INSERT INTO 値 VALUES(?, ?)').run(name, kept(name, v.値)); continue; }
      // 中身: 呼ぶ側が持っている値をそのまま渡す
      if ('中身' in v) { db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(name, '(値)', JSON.stringify(kept(name, v.中身)) ?? 'null'); first = false; continue; }
      let data;
      // JSON は一度読み直して入れる(同じキーが 2 つあるときの扱いを JSON.parse とそろえる)
      try { data = JSON.parse(fs.readFileSync(スキル.part(path.resolve(base, v.パス)), 'utf8').replace(keepBom ? '' : /^\uFEFF/, '')); }
      catch (e) { problems.push(judgeValue('形の外れの問題.sql', { 読めない: { 道: v.パス, 誤り: e.code ?? e.message.split('\n')[0], 案内: guides?.[name] ?? guides?.[''] ?? guide(name, e.code === 'ENOENT' ? 'ない' : '読めない'), 終了: codes[name]?.読めない ?? unreadable } }).入力); continue; }
      db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(name, v.パス, JSON.stringify(data));
      const sc = schemas[name] ?? (first ? schema : undefined);
      if (sc) problems.push(...(shapeProblems(sc, name, data, guide(name, '形'))).map((p) => ({ ...p, 終了: codes[name]?.形 ?? p.終了 })));
      first = false;
    }
    // 事実のプログラム(--事実): (値の入力, 基準のフォルダ, パスの入力) を受け取り、名前と事実を返す。合否は返さない。字は表「値」に、ほかは表「ファイル」に入る
    if (made) {
      for (const [n, d] of Object.entries(made)) {
        if (typeof d === 'string') { db.prepare('INSERT INTO 値 VALUES(?, ?)').run(n, kept(n, d)); continue; }
        db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(n, '(事実)', JSON.stringify(kept(n, d)));
        if (schemas[n]) problems.push(...(shapeProblems(schemas[n], n, d)).map((p) => ({ ...p, 終了: codes[n]?.形 ?? p.終了 })));
      }
    }
    // 読めない入力か形の外れがあるときは、決まりを動かさない(欠けた値を「問題なし」と読み違えないため)
    if (problems.length) {
      db.exec('CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER)');
      // 形の外れの文にも、守る値の欄の名前が入る
      for (const p of problems) db.prepare('INSERT INTO 問題 VALUES(?, ?, ?, ?)').run(...[p.場所, p.理由, p.直し方, p.終了].map((x) => (keeper ? keeper.send(x) : x)));
      return restore({ 問題: gate(db), 知らせ: [] });
    }
    // 決まりの行「-- 先に: <ファイル>」「-- 後に: <ファイル>」は、同じ DB で、この決まりの前と後に流す(いくつもの決まりが使う条件を 1 つにするため)
    // rules は論理の道(スキルの側)のまま持ち、読むときだけ共通へ切り替える。続けて読む道も、論理の道から組み立てる
    const main = fs.readFileSync(スキル.part(rules), 'utf8');
    const include = (word) => { for (const [, file] of main.matchAll(new RegExp(`^-- ${word}: (\\S+)`, 'gm'))) db.exec(fs.readFileSync(スキル.part(path.resolve(path.dirname(rules), file)), 'utf8')); };
    include('先に');
    db.exec(main);
    include('後に');
    const has = (n) => db.prepare("SELECT 1 FROM sqlite_schema WHERE name = ?").get(n);
    if (!has('問題')) throw new Error(`決まり ${rules} にビュー「問題」がない`);
    if (!has('要る入力')) throw new Error(`決まり ${rules} に表「要る入力」がない`);
    const lack = db.prepare('SELECT * FROM 要る入力').all().filter((r) => !(r.名前 in inputs));
    if (lack.length) {
      // 決まりが、その入力の欄「理由」と「直し方」(使い方の例を含む)を持つときは、共通の文の代わりに出す
      const e = new Error(`入力「${lack.map((r) => r.名前).join('」「')}」が渡されていない`);
      if (lack[0].理由) e.案内 = [lack[0].理由, lack[0].直し方 ?? '引数の形を直して、もう一度実行する。'];
      throw e;
    }
    // 決まりの行「-- 続けて: <決まり.sql> [要る=<入力>] [合格のときだけ=1]」の決まりを、同じ入力で別の DB で続けて動かす。断るのは、その DB の「合格」のトリガー
    const first_ = gate(db); const more = [];
    for (const [, file, rest] of main.matchAll(/^-- 続けて: (\S+)(.*)$/gm)) {
      const o = Object.fromEntries(rest.trim().split(/\s+/).filter(Boolean).map((x) => x.split('=')));
      if ((o.要る && !(o.要る in inputs)) || (o.合格のときだけ && first_.length)) continue;
      const d2 = openSqlite(':memory:');
      try {
        register(keeper?.wrap(d2) ?? d2, base);
        d2.exec('CREATE TABLE ファイル(名前 TEXT PRIMARY KEY, パス TEXT, 中身 TEXT); CREATE TABLE 値(名前 TEXT PRIMARY KEY, 値 TEXT)');
        for (const t of ['ファイル', '値']) for (const r of db.prepare(`SELECT * FROM ${t}`).all()) { const v = Object.values(r); d2.prepare(`INSERT INTO ${t} VALUES(${v.map(() => '?').join(',')})`).run(...v); }
        d2.exec(fs.readFileSync(スキル.part(path.resolve(path.dirname(rules), file)), 'utf8'));
        more.push(...gate(d2));
      } finally { d2.close(); }
    }
    return restore({
      問題: [...first_, ...more],
      知らせ: has('知らせ') ? db.prepare('SELECT 文 FROM 知らせ').all().map((r) => r.文) : [],
      // 一覧や表示の中身。ビュー「出す物」(名前, 中身=JSON の字)を持つ決まりだけが返す
      ...(has('出す物') ? { 出す物: Object.fromEntries(db.prepare('SELECT 名前, 中身 FROM 出す物').all().map((r) => [r.名前, JSON.parse(r.中身)])) } : {}),
    });
  } finally { db.close(); }
}

// ---- 道具の版
// 終了コード: 0 はそろっている(--prepare では、コマンドを出せた)。1 は、足りないか版が違うツールがある。3 は、--installed で、追加のコマンドの実行が要る。2 は、引数の誤りか、確かめられないか、入れるコマンドを出せない
const OS = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' };
const BROWSER = '@playwright/browser-chromium';
const slash = (p) => p.split(path.sep).join('/');
class Stop extends Error {}
const stop2 = (reason, next, code = 2) => { throw Object.assign(new Stop(`理由: ${reason}。ユーザーが次にすること: ${next}`), { code }); };
// Nix がソフトを管理する PC の、スキルごとのツールの共有の置き場。この置き場がある PC では、npm のコマンドを出さずに、この置き場だけを使う。足りないツールは、聞いてから(step 1-3)、Nix の flake の宣言に加えて入れる(--prepare が、名前と版と、することを出す)
const SHARED = '/run/current-system/sw/share/skill-tools';
export function sharedTools(env = process.env) {
  const dir = env.SKILL_TOOLS_SHARED || SHARED;
  return fs.existsSync(path.join(dir, 'node_modules')) ? slash(dir) : null;
}
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// 前提ツールの表の行を、ツール、区分、版、有無を見るファイル(どれか 1 つがあればよい)にする
export function readTools(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf('## 前提ツール');
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const rows = lines.slice(start + 1, next === -1 ? lines.length : next).filter((l) => l.startsWith('|'))
    .map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()));
  const at = rows.findIndex((r) => r.includes('ツール') && r.includes('区分'));
  if (start === -1 || at === -1) return [];
  const col = (r, name) => (r[rows[at].indexOf(name)] ?? '');
  return rows.slice(at + 1).filter((r) => ['前提', 'スキルごとのツール'].includes(col(r, '区分'))).map((r) => {
    const file = col(r, '有無を見るファイル');
    const ticks = [...file.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    return { name: col(r, 'ツール').replaceAll('`', ''), base: col(r, '区分') === '前提', version: col(r, '版'), files: ticks.length ? ticks : [file] };
  });
}

// 前提のツールは、版を出すコマンドが終了コード 0 で終わるときに、あるとする
export function hasCommand(name, platform = process.platform, env = process.env) {
  if (name === 'node') return true;
  // Windows の npm は npm.cmd で、シェルを通さずに起動できないので、PATH のフォルダにあるかで見る
  if (platform === 'win32' && name === 'npm') return (env.PATH ?? env.Path ?? '').split(';').some((d) => d && fs.existsSync(path.join(d, 'npm.cmd')));
  return spawnSync(name, [/^ff(mpeg|probe)$/.test(name) ? '-version' : '--version'], { env, stdio: 'ignore' }).status === 0;
}

// ブラウザの本体は、パッケージの外のフォルダに入るので、playwright が答えるパスにあるかを事実にする
function browserFacts(name, modules) {
  const out = { 本体: 0, 画面なし: 0, 場所: null };
  try {
    const load = createRequire(path.join(modules, 'loader.cjs'));
    const found = (p) => Boolean(p) && fs.existsSync(p);
    out.場所 = load(path.join(modules, 'playwright')).chromium.executablePath();
    out.本体 = found(out.場所) ? 1 : 0;
    if (name === BROWSER) out.画面なし = found(load(path.join(modules, 'playwright-core', 'lib', 'coreBundle')).registry.registry.findExecutable('chromium-headless-shell').executablePath()) ? 1 : 0;
  } catch { out.画面なし = 0; }
  return out;
}

// 見つかった道具の名前、版、場所を事実の表に書き、足りない道具は 道具の版.sql のビューに決めさせる
export async function missingTools(all, tools, platform) {
  const db = openSqlite(':memory:');
  try {
    db.exec('CREATE TABLE 道具(順 INTEGER PRIMARY KEY, 名前 TEXT, 区分 TEXT, 要る版 TEXT, 見つかった版, 場所 TEXT, コマンド INTEGER); CREATE TABLE 道具のファイル(順 INTEGER, パス TEXT, 在る INTEGER); CREATE TABLE ブラウザ(順 INTEGER, 本体 INTEGER, 画面なし INTEGER, 場所 TEXT)');
    const modules = path.join(tools, 'node_modules');
    all.forEach((t, i) => {
      const dir = path.join(modules, t.name);
      const found = t.base ? null : readJson(path.join(dir, 'package.json'))?.version;
      db.prepare('INSERT INTO 道具 VALUES(?,?,?,?,?,?,?)').run(i, t.name, t.base ? '前提' : 'スキルごとのツール', t.version,
        typeof found === 'string' || typeof found === 'number' ? found : null, t.base ? null : slash(dir), t.base ? Number(hasCommand(t.name, platform)) : null);
      if (t.base) return;
      for (const f of t.files) db.prepare('INSERT INTO 道具のファイル VALUES(?,?,?)').run(i, f, Number(fs.existsSync(path.join(dir, f))));
      // 版かファイルが合わないパッケージは、読み込まない
      if ((t.name === BROWSER || t.name === 'playwright') && found === t.version && t.files.some((f) => fs.existsSync(path.join(dir, f)))) {
        const b = browserFacts(t.name, modules);
        db.prepare('INSERT INTO ブラウザ VALUES(?,?,?,?)').run(i, b.本体, b.画面なし, b.場所);
      }
    });
    db.exec(fs.readFileSync(スキル.part(path.join(スキル.dir(), 'scripts', 'shared', '道具の版.sql')), 'utf8'));
    db.exec(GATE_SQL);
    try { db.exec('INSERT INTO 合格 DEFAULT VALUES'); return []; }
    catch (e) { if (!e.message.includes('問題が残っている')) throw e; }
    return db.prepare('SELECT 順 FROM 問題 ORDER BY 順').all().map((r) => all[r.順]);
  } finally { db.close(); }
}

// 前提のツールを入れるコマンド。コマンドの字は 共通/references/前提ツールの入れ方.md の表だけに置く。npm は node と一緒に入る
export const baseCommand = (name, platform) => スキル.入れるコマンド(name, platform);

const cacheOf = (tools) => ` --cache "${tools}/.npm-cache"`;

// 足りないツールを入れるコマンドを、実行する順に返す。前提のツールを先にする
export function installCommands({ missing, all, tools, platform }) {
  const base = missing.filter((t) => t.base);
  if (base.length && !OS[platform]) stop2(`この OS(${platform})で前提ツールを入れるコマンドがない`, 'macOS、Linux、Windows のどれかの PC で、もう一度実行する');
  const out = base.map((t) => baseCommand(t.name, platform) ?? stop2(`${t.name} の、${OS[platform]} のインストールのコマンドが、共通/references/前提ツールの入れ方.md の表にない`, 'スキルを入れ直してから、もう一度実行する'));
  const own = missing.filter((t) => !t.base);
  if (own.length) {
    const withBrowser = all.some((t) => t.name === BROWSER);
    // 利用者のホームのフォルダの npm のキャッシュに書かないスキルは、キャッシュをツールのフォルダに置く
    const cache = withBrowser || all.some((t) => t.name === '@google/design.md') ? cacheOf(tools) : '';
    let command = `npm install --prefix "${tools}" ${own.map((t) => `${t.name}@${t.version}`).join(' ')}${cache}${withBrowser ? ' --save-exact' : ''}`;
    if (!withBrowser && own.some((t) => t.name === 'playwright')) command += ` && node "${tools}/node_modules/playwright/cli.js" install chromium`;
    out.push(command);
  }
  return [...new Set(out)];
}

// 質問の後ろに追加する文。ツールのフォルダの外に入る物と、管理者の権限を求めるコマンドと、承認する install script を、入れる前に知らせる
export function questionNotes({ missing, all, platform }) {
  const notes = [];
  const withBrowser = all.some((t) => t.name === BROWSER);
  if (withBrowser) notes.push(`npm が ${BROWSER} の install script(ブラウザの本体を取得する処理)を止めたときは、このパッケージの install script だけを承認して実行します。`);
  else if (missing.some((t) => t.name === 'playwright')) notes.push('ツールのフォルダの外の、playwright のブラウザのフォルダ(ms-playwright/)に、chromium の本体も取得します。');
  const admin = platform === 'win32' ? [...new Set(missing.filter((t) => t.base).map((t) => baseCommand(t.name, platform)).filter(Boolean))] : [];
  if (admin.length) notes.push(`${admin.map((c) => `\`${c}\``).join('、')} は、管理者の権限を求めます。`);
  return notes.join('');
}

// 共有の置き場がある PC で、npm のコマンドの代わりに出す文。folders は、共有の置き場へのリンクでない(npm で入れた)node_modules
export function sharedSteps({ missing, shared, folders }) {
  const steps = [
    `足りないツール: ${missing.map((t) => `${t.name}(版: ${t.version})`).join('、')}`,
    `AI が、共有の置き場(${shared})を作る Nix の flake の宣言に、この名前と版を加えて適用し、同じ確かめを実行し直して続ける。npm では入れない`,
    '適用を AI の権限で実行できないときは、AI が、適用のコマンドだけをユーザーに 1 回だけ渡し、終わったと返事があれば、同じ確かめを実行し直して続ける',
  ];
  if (folders.length) steps.splice(2, 0, `共有の置き場へのリンクでない ${folders.join(' と ')} は、AI が、確かめを実行し直す前に消す(消したあと、確かめがリンクを作る)`);
  return steps;
}

// ツールのフォルダを作る。先に書く package.json は、前に入れたツールの行を残して重ねる(消すと、npm がそのツールを外すため)
function makeFolder(tools, seed) {
  try {
    fs.mkdirSync(tools, { recursive: true });
    fs.writeFileSync(path.join(tools, '.gitignore'), '*\n');
    if (!seed) return;
    const file = path.join(tools, 'package.json');
    const now = readJson(file) ?? {};
    const both = { ...now, ...seed };
    if (now.dependencies || seed.dependencies) both.dependencies = { ...now.dependencies, ...seed.dependencies };
    fs.writeFileSync(file, `${JSON.stringify(both, null, 2)}\n`);
  } catch (e) { stop2(`ツールのフォルダを作れない(${e.message})`, `${tools} に書けるかを確かめてから、もう一度実行する`); }
}

// スキルの .tools/node_modules を、共有の置き場の node_modules へのリンクにする。前からある .tools/node_modules は、そのまま使う
function linkShared(tools, shared) {
  const modules = path.join(tools, 'node_modules');
  if (fs.lstatSync(modules, { throwIfNoEntry: false })) return;
  makeFolder(tools);
  try { fs.symlinkSync(`${shared}/node_modules`, modules, 'dir'); } catch (e) { stop2(`${slash(modules)} を、共有の置き場 ${shared} へのリンクにできない(${e.message})`, `${tools} に書けるかを確かめてから、もう一度実行する`); }
}

async function toolsMain([folder, mode, ...rest]) {
  if (!folder || rest.length || (mode && !['--prepare', '--installed', '--installed-again'].includes(mode))) stop2('引数が、「"<SKILL.md があるフォルダ>" [--prepare | --installed | --installed-again]」の形でない', '引数を直してから、もう一度実行する');
  let skill, skillText;
  try { skill = fs.realpathSync(folder); skillText = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8'); } catch (e) { stop2(`${folder} の SKILL.md を読めない(${e.message})`, 'スキルのフォルダに SKILL.md があるかを確かめてから、もう一度実行する'); }
  const all = readTools(skillText);
  // 表がないときに止めるかと、文と、終了コードは 形の外れの問題.sql が決める
  const { 停止 } = judgeValue('形の外れの問題.sql', { 表: { 行: all.length, 道: slash(skill) } });
  if (停止) stop2(停止.理由, 停止.次, 停止.終了);
  const tools = `${slash(skill)}/.tools`;
  const platform = process.platform;
  const shared = sharedTools();
  // このファイルを 共通/ に 1 つだけ置くと、Ajv 一式は 共通/.tools から読む(loadAjv)ので、Ajv の道具はそこに入れる
  const root = スキル.dir();
  const common = path.basename(root).normalize('NFC') === '共通' ? `${slash(root)}/.tools` : null;
  const forAjv = (t) => common !== null && !t.base && /^ajv/.test(t.name);
  const groups = [[all.filter((t) => !forAjv(t)), tools], [all.filter(forAjv), common]].filter(([list]) => list.length);
  if (shared) for (const [list, dir] of groups) if (list.some((t) => !t.base)) linkShared(dir, shared);
  const lacks = [];
  for (const [list, dir] of groups) lacks.push([await missingTools(list, dir, platform), list, dir]);
  const missing = lacks.flatMap(([m]) => m);
  const names = missing.map((t) => t.name).join('、');
  // 共有の置き場へのリンクでない node_modules があると、共有の置き場に入れても、この確かめが読まない
  const own = shared ? lacks.filter(([m]) => m.some((t) => !t.base)).map(([, , d]) => `${d}/node_modules`).filter((d) => !fs.lstatSync(d).isSymbolicLink()) : [];
  if (mode === '--prepare' && shared) {
    if (missing.length) console.log(sharedSteps({ missing, shared, folders: own }).join('\n'));
    return 0;
  }
  if (mode === '--prepare') {
    const commands = [...new Set(lacks.flatMap(([m, list, dir]) => installCommands({ missing: m, all: list, tools: dir, platform })))];
    for (const [m, , dir] of lacks) if (m.some((t) => !t.base)) makeFolder(dir, dir === tools ? readJson(path.join(skill, 'assets', 'tools.package.json')) : null);
    commands.forEach((c, i) => console.log(`${i + 1}. ${c}`));
    return 0;
  }
  if (mode && missing.length) {
    if (!shared && mode === '--installed' && missing.some((t) => t.name === BROWSER)) {
      // npm の版によっては、依存の install script が、承認するまで動かず、ブラウザの本体が入らない
      const tail = `${BROWSER} --prefix "${tools}"${cacheOf(tools)}`;
      console.log(`1. npm install-scripts approve ${tail}\n   (終了コードが 0 でないときは、続けて、別名の npm approve-scripts ${tail} を実行する)\n2. npm rebuild ${tail}`);
      return 3;
    }
    console.error(`理由: ${names} をインストールできなかった。ユーザーが次にすること: ${shared ? 'Nix の適用' : 'インストール'}のコマンドの出力が示す原因を除いてから、もう一度実行する`);
    return 1;
  }
  console.log(`ツールのフォルダ: ${groups.map(([, d]) => d).join('、')}\n不足しているツール: ${names || 'なし'}\n質問に追加する文: ${(missing.length && (shared ? `この PC では、npm では入れません。共有の置き場 ${shared} を作る Nix の flake の宣言に加えて適用します。${own.length ? `npm で入れた ${own.join(' と ')} は消します。` : ''}` : questionNotes({ missing, all, platform }))) || 'なし'}`);
  return missing.length ? 1 : 0;
}

// ---- 決まりの .sql の呼び出し
const stop = (reason, next) => { console.error(止まる文(reason, next)); process.exit(2); };

async function rulesMain(args) {
  const rules = args.shift();
  const opt = { inputs: {} };
  const writes = []; const appends = [];
  let out;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--形') { const v = args[++i]; const k = v.match(/^([^=/]+)=([\s\S]+)$/); if (k) (opt.schemas ??= {})[k[1]] = k[2]; else opt.schema = v; }
    else if (a === '--終了') { const [n, c] = args[++i].split('='); const [r, k] = c.split(',').map(Number); (opt.codes ??= {})[n] = { 読めない: r, 形: k || r }; }
    else if (a === '--任意') (opt.optional ??= []).push(args[++i]);
    else if (a === '--基準') opt.base = args[++i];
    else if (a === '--結果') out = args[++i];
    else if (a === '--読めない終了') opt.unreadable = Number(args[++i]);
    else if (a === '--案内') { const v = args[++i]; const k = v.match(/^([^=\s/]+)=([\s\S]+)$/); (opt.guides ??= {})[k ? k[1] : ''] = k ? k[2] : v; }
    else if (a === '--BOMを残す') opt.keepBom = true;
    else if (a === '--事実') opt.facts = args[++i];
    else if (a === '--出す' || a === '--追記') { const v = args[++i]; const k = v.indexOf('='); (a === '--出す' ? writes : appends).push([v.slice(0, k), v.slice(k + 1)]); }
    else {
      const m = a.match(/^([^=]+?)(:?=)([\s\S]*)$/);
      if (!m) stop(`引数「${a}」が <名前>=<JSON のパス> でも <名前>:=<値> でもない`, '引数の形を直して、もう一度実行する。');
      opt.inputs[m[1]] = m[2] === ':=' ? { 値: m[3] } : { パス: m[3] };
    }
  }
  if (!rules) stop('決まりの .sql の引数がない', 'node 確かめる.mjs <決まり.sql> <名前>=<JSON のパス> の形で実行する。');
  let r;
  for (const n of opt.optional ?? []) if (opt.inputs[n]) opt.inputs[n].任意 = true;
  try { r = await judge({ ...opt, rules }); }
  catch (e) { if (e.案内) stop(...e.案内); stop(`確かめを実行できない(${e.message.split('\n')[0]})`, '引数のパスと、スキルの決まりのファイルと前提ツールを確かめて、もう一度実行する。'); }
  const code = r.問題.length ? Math.max(...r.問題.map((p) => p.終了)) : 0;
  const result = `${JSON.stringify({ 合否: code === 0 ? '合格' : '不合格', 知らせ: r.知らせ, 問題: r.問題.map(({ 終了, ...p }) => p), ...(r.出す物 ? { 出す物: r.出す物 } : {}) }, null, 1)}\n`;
  // --案内 の文が直し方になった問題(読めない入力)は、標準エラーにも 2 行で出す
  for (const p of r.問題) if (Object.values(opt.guides ?? {}).includes(p.直し方)) console.error(止まる文(`${p.場所}: ${p.理由}`, p.直し方));
  // 書く動作は確かめのあとに行う。出す物にない名前は書かない
  for (const [n, to] of writes) if (r.出す物 && n in r.出す物) writeFile(to, typeof r.出す物[n] === 'string' ? r.出す物[n] : `${JSON.stringify(r.出す物[n], null, 2)}\n`);
  for (const [n, to] of appends) if (r.出す物 && n in r.出す物) {
    try { fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true }); fs.appendFileSync(to, `${JSON.stringify(r.出す物[n])}\n`); }
    catch (e) { console.error(止まる文(`${to} に追記できない(${e.code ?? e.message})`, '書き先のフォルダに書けるかを確かめて、もう一度実行する。')); process.exit(1); }
  }
  if (out) writeFile(out, result);
  process.stdout.write(result);
  process.exit(code);
}

// ---- 入口。第 1 引数が 形、つながり、道具 のときはその確かめ、ほかは決まりの .sql
// 終了コード 2 の理由を、「理由: 」と「ユーザーが次にすること: 」の 2 行にする。外れが 2 件以上でも、理由の行は 1 行とする
const stopText = (lines) => {
  const reasons = [];
  const nexts = [];
  for (const l of lines) {
    // 改行を含む文が来ても 2 行のままにするため、改行を空白に置き換える
    const one = l.replace(/\s*\n\s*/g, ' ');
    // load-ajv.mjs の文は理由と次にすることを、ほかの文は理由と直し方を 1 行に持つので、その境目で分ける
    const m = one.match(/^(?:理由: )?(.*?)。(?:ユーザーが次にすること|直し方): (.*)$/);
    reasons.push(m ? m[1] : one);
    nexts.push(m ? m[2] : 'エラーの文が挙げるファイルと、スキルの前提ツールを確かめる');
  }
  return `理由: ${reasons.join('、')}。\nユーザーが次にすること: ${[...new Set(nexts)].join('、')}。そのあと、もう一度実行する。`;
};

const PLAIN = {
  形: { run: runShape, count: 2, usage: '引数が 2 つでない。直し方: node 確かめる.mjs 形 "<形のファイル>" "<確かめる JSON のファイル>" の形で渡す' },
  つながり: { run: runLinks, count: 3, usage: '引数が 3 つでない。直し方: node 確かめる.mjs つながり "<つながりの一覧のファイル>" "<確かめる JSON のファイル>" "<基準フォルダ>" の形で渡す' },
};

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) {
  const args = process.argv.slice(2);
  if (Object.hasOwn(PLAIN, args[0] ?? '')) {
    const { run, count, usage } = PLAIN[args.shift()];
    if (args.length !== count) { console.error(stopText([usage])); process.exit(2); }
    const r = run(...args);
    if (r.lines.length) console.error(r.code === 2 ? stopText(r.lines) : r.lines.join('\n'));
    process.exit(r.code);
  } else if (args[0] === '道具') {
    toolsMain(args.slice(1)).then((code) => { process.exitCode = code; }, (e) => {
      console.error(e instanceof Stop ? e.message : `理由: 前提ツールを確かめられない(${e.message})。ユーザーが次にすること: スキルを入れ直してから、もう一度実行する`);
      process.exitCode = e instanceof Stop ? e.code : 2;
    });
  } else rulesMain(args);
}
