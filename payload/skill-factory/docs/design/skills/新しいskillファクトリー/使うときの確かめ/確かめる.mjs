#!/usr/bin/env node
// 目的: スキルが使われるときの確かめの、ただ 1 本のプログラム。決まりの .sql をメモリの中だけの DB で動かすほかに、形、つながり、前提ツールの版の確かめを持つ
// 引数: 決まりの .sql のパス、または 形、つながり、前提ツール のどれかと、その入力(呼び方は下に並べる)
// 読むもの: 引数のファイル。形とつながりは、環境変数 SKILL_DATA_CHECK_TOOLS のフォルダか、スキルのフォルダの .tools の Ajv 一式
// 書くもの: --出す、--追記、--結果 で指したファイル(書きかけは <書き先>.tmp)と、「前提ツール」の呼び方が作るツールのフォルダ
// 終了コード: 決まりと形とつながりは、0 は合格、1 は不合格(決まりの行の「終了」が 2 のときは 2)、2 は呼び出し、前提ツールの誤りで判定できない。前提ツールは、下の「前提ツールの版」の節の説明のとおり
// 引数の呼び方は、次のどれか
//   <決まり.sql> [--形 <JSON Schema>] [--終了 <名前>=<読めないときの終了コード>,<形の外れの終了コード>] [--任意 <ないときに飛ばす名前>] [--基準 <フォルダ>] [--結果 <JSON のパス>] <名前>=<JSON のパス>… <名前>:=<値>… <名前>@=<文章のパス>… [--読めない終了 <1 か 2>] [--事実 <事実のプログラム>] [--BOMを残す]
//   形 <形のファイル(JSON Schema)> <確かめる JSON のファイル>
//   つながり <つながりの一覧のファイル> <確かめる JSON のファイル> <基準フォルダ>
//   前提ツール "<SKILL.md があるフォルダ>" [--prepare | --installed | --installed-again](決まりは、このファイルと同じフォルダの 前提ツールの版.sql)
// 決まりの .sql: 表「要る入力」(名前)と、ビュー「問題」(場所, 理由, 直し方, 終了)を作る。ビュー「知らせ」(文)は任意。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
    console.error(`理由: Node.js 22.13.0 以上(23 系は 23.5.0 以上)が必要(今の版は ${process.version})`);
    console.error('ユーザーが次にすること: Node.js をその版以上にして、もう一度実行する。');
    process.exit(2);
  }
  return new DatabaseSync(file);
}
// 引用が、元の文章の 1 行か 1 文の全体かどうか。前後と間の空白、文の終わりの句点の有無の違いは許す。句点だけの引用は合わない
export function isWholeQuote(quote, text) {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/。+$/, '').trim();
  const want = norm(quote); if (!want) return false;
  const lines = String(text ?? '').split(/\r?\n/);
  return [...lines, ...[...lines, lines.map((l) => l.trim()).join('')].flatMap((l) => l.split(/(?<=[。！？])/))].some((c) => norm(c) === want);
}
// どの決まりでも使う、合格を断る SQL
const GATE_SQL = `-- 断るのは DB の制約。ビュー(または表)「問題」に行があるあいだ、表「合格」には 1 行も入らない。全部の決まりの SQL のあとに 確かめる.mjs が流す
CREATE TABLE 合格(時 TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TEMP TRIGGER 合格の条件 BEFORE INSERT ON main.合格 WHEN EXISTS(SELECT 1 FROM 問題)
BEGIN SELECT RAISE(ABORT, '問題が残っている'); END;`;

// ---- Ajv 一式
// 戻り値: { Ajv, addFormats, ajvKeywords }。読めないときは、理由とユーザーが次にすることを持つ Error を投げる
export function loadAjv() {
  const tools = process.env.SKILL_DATA_CHECK_TOOLS || path.join(HERE, '..', '..', '.tools');
  const nm = path.join(tools, 'node_modules');
  if (!fs.existsSync(nm)) {
    throw new Error(`理由: ${nm} がない(Ajv を入れていない)。ユーザーが次にすること: スキルの前提ツールのインストールを行う`);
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
    throw new Error(`理由: ${nm} から Ajv 一式を読めない(${e.message})。ユーザーが次にすること: スキルの前提ツールのインストールを行う`);
  }
}

// ---- 形(JSON Schema)の確かめ
// 欄の名前の中の ~ と / を、パスの区切りと取り違えないように、JSON ポインタの仕様(RFC 6901)の書き方に置き換える
const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
const show = (p) => (p === '' ? '/' : p);

// 形のファイルの不備を集める。ptr は形のファイルの中の場所
export function checkSchemaShape(schema, ptr = '', out = []) {
  if (Array.isArray(schema)) {
    schema.forEach((s, i) => checkSchemaShape(s, `${ptr}/${i}`, out));
    return out;
  }
  if (schema === null || typeof schema !== 'object') return out;
  const types = [].concat(schema.type ?? []);
  const isObject = types.includes('object') || (schema.properties && typeof schema.properties === 'object');
  if (isObject) {
    if (schema.additionalProperties !== false) {
      out.push(`${show(ptr)}: 形のファイルの ${show(ptr)} が閉じていない。直し方: additionalProperties: false を足す`);
    }
    if (schema.properties && !Array.isArray(schema.required)) {
      out.push(`${show(ptr)}: 形のファイルの ${show(ptr)} に必須がない。直し方: required に必須の欄の名前を並べる`);
    }
  }
  if (types.includes('string')) {
    const nonEmpty = (typeof schema.minLength === 'number' && schema.minLength >= 1)
      || Array.isArray(schema.enum) || typeof schema.pattern === 'string' || schema.const !== undefined;
    if (!nonEmpty) {
      out.push(`${show(ptr)}: 形のファイルの ${show(ptr)} が空の文字列を許す。直し方: minLength: 1 か enum か pattern か const を足す`);
    }
  }
  for (const key of ['properties', 'patternProperties', '$defs', 'definitions']) {
    if (schema[key] && typeof schema[key] === 'object') {
      for (const [k, v] of Object.entries(schema[key])) checkSchemaShape(v, `${ptr}/${key}/${esc(k)}`, out);
    }
  }
  for (const key of ['items', 'additionalProperties', 'contains', 'not', 'if', 'then', 'else', 'propertyNames']) {
    if (schema[key] && typeof schema[key] === 'object') checkSchemaShape(schema[key], `${ptr}/${key}`, out);
  }
  for (const key of ['allOf', 'anyOf', 'oneOf', 'prefixItems']) {
    if (Array.isArray(schema[key])) schema[key].forEach((s, i) => checkSchemaShape(s, `${ptr}/${key}/${i}`, out));
  }
  return out;
}

// Ajv の外れ 1 件を、場所と文に直す
export function describeError(e) {
  const base = e.instancePath;
  const p = e.params || {};
  switch (e.keyword) {
    case 'required':
      return `${show(`${base}/${esc(p.missingProperty)}`)}: 必須の欄がない。直し方: 欄を足す`;
    case 'additionalProperties':
      return `${show(`${base}/${esc(p.additionalProperty)}`)}: 形にない欄がある。直し方: 欄を消す(欄の名前が形と合うかも確かめる)`;
    case 'type':
      return `${show(base)}: 値の型が ${[].concat(p.type).join(' か ')} でない。直し方: 値を直す`;
    case 'enum':
      return `${show(base)}: 値が ${JSON.stringify(p.allowedValues)} のどれでもない。直し方: 値を直す`;
    case 'const':
      return `${show(base)}: 値が ${JSON.stringify(p.allowedValue)} でない。直し方: 値を直す`;
    case 'minLength':
      return `${show(base)}: 文字列が ${p.limit} 文字未満。直し方: 値を直す(空にしない)`;
    case 'pattern':
      return `${show(base)}: 値が正規表現 ${p.pattern} に合わない。直し方: 値を直す`;
    case 'minItems':
      return `${show(base)}: 配列の要素が ${p.limit} 件未満。直し方: 要素を足す`;
    default:
      return `${show(base)}: ${e.message}。直し方: 値を直す`;
  }
}

export function runShape(schemaPath, jsonPath) {
  let schema, data;
  try { schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8')); }
  catch (e) { return { code: 2, lines: [`形のファイル ${schemaPath} を読めない(${e.message})。直し方: パスと JSON の書き方を確かめる`] }; }
  try { data = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
  catch (e) { return { code: 2, lines: [`確かめる JSON ${jsonPath} を読めない(${e.message})。直し方: パスと JSON の書き方を確かめる`] }; }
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
  catch (e) { return { code: 1, lines: [`/: 形のファイルを Ajv の厳密な検査で読めない(${e.message})。直し方: 形のファイルの書き方を直す`] }; }
  if (validate(data)) return { code: 0, lines: [] };
  return { code: 1, lines: validate.errors.map(describeError) };
}

// ---- つながりの確かめ
// つながりの一覧の形(内蔵)
export const LINK_LIST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['つながり'],
  properties: {
    つながり: {
      type: 'array',
      items: {
        type: 'object',
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['種類', '配列', '欄', '先のファイル', '先の形式'],
            properties: {
              種類: { const: '番号' },
              // 欄の名前だけを書いた誤りを先に見つけるため、「/」で始まる JSON のパスだけを受ける
              配列: { type: 'string', pattern: '^/' },
              欄: { type: 'string', minLength: 1 },
              先のファイル: { type: 'string', minLength: 1 },
              先の形式: { enum: ['text', 'json'] },
              // 欄の名前だけを書いた誤りを先に見つけるため、「/」で始まる JSON のパスだけを受ける
              先の欄: { type: 'string', pattern: '^/' },
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['種類', '配列', 'ファイルの欄', '行の欄', '引用の欄'],
            properties: {
              種類: { const: '引用' },
              // 欄の名前だけを書いた誤りを先に見つけるため、「/」で始まる JSON のパスだけを受ける
              配列: { type: 'string', pattern: '^/' },
              ファイルの欄: { type: 'string', minLength: 1 },
              行の欄: { type: 'string', minLength: 1 },
              引用の欄: { type: 'string', minLength: 1 },
            },
          },
        ],
        discriminator: { propertyName: '種類' },
      },
    },
  },
};

// つながりの合否は つながり.sql が決める。ここは入力を渡して、外れの行の形にする
export function checkLinks(list, data, baseDir) {
  const r = judgeSync({ rules: path.join(HERE, 'つながり.sql'), base: path.resolve(baseDir), inputs: { 一覧: { 中身: list }, 中身: { 中身: data } } });
  return r.問題.map((p) => `${p.場所}: ${p.理由}。直し方: ${p.直し方}`);
}

export function runLinks(listPath, jsonPath, baseDir) {
  let list, data;
  try { list = JSON.parse(fs.readFileSync(listPath, 'utf8')); }
  catch (e) { return { code: 2, lines: [`つながりの一覧 ${listPath} を読めない(${e.message})。直し方: パスと JSON の書き方を確かめる`] }; }
  try { data = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
  catch (e) { return { code: 2, lines: [`確かめる JSON ${jsonPath} を読めない(${e.message})。直し方: パスと JSON の書き方を確かめる`] }; }
  if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
    return { code: 2, lines: [`基準フォルダ ${baseDir} がない。直し方: フォルダのパスを直す`] };
  }
  try {
    const { Ajv } = loadAjv();
    const ajv = new Ajv({ strict: true, allErrors: true, discriminator: true });
    const validate = ajv.compile(LINK_LIST_SCHEMA);
    if (!validate(list)) {
      return { code: 2, lines: validate.errors.map((e) => `${e.instancePath || '/'}: つながりの一覧の形が違う(${e.message})。直し方: 一覧の欄を内蔵の形に合わせる`) };
    }
  } catch (e) { return { code: 2, lines: [e.message] }; }
  let lines;
  try { lines = checkLinks(list, data, baseDir); }
  catch (e) { return { code: 2, lines: [`つながりの確かめを実行できない(${e.message.split('\n')[0]})。直し方: スキルを入れ直してから、もう一度実行する`] }; }
  return { code: lines.length ? 1 : 0, lines };
}

// ---- ファイルを書く
export function writeFile(to, content) {
  // 一時ファイルの名前は固定し、失敗しても消さない。残った物は、次に書くときに上書きする
  const tmp = `${to}.tmp`;
  try {
    fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true });
    // 途中で失敗しても、書き先に欠けた中身を残さないように、別の名前に書いてから置き換える
    fs.writeFileSync(tmp, content);
    fs.renameSync(tmp, to);
  } catch (e) {
    console.error(`理由: ${to} に書けない(${e.code ?? e.message})${fs.existsSync(tmp) ? `。書きかけのファイル ${tmp} が残っている` : ''}`);
    console.error('ユーザーが次にすること: 書き先のフォルダの権限と空きを確かめて、もう一度実行する。');
    process.exit(2);
  }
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

// SQL から呼ぶ関数。どれも値を返すだけで、合否はビューが決める
function register(db, base) {
  const fn = (name, f, opt = {}) => db.function(name, { deterministic: true, ...opt }, f);
  const texts = new Map();
  const full = (rel) => (typeof rel !== 'string' || rel === '' ? null : path.resolve(base, rel));
  const read = (rel) => { if (!texts.has(rel)) { let t = null; const a = full(rel); if (a) try { t = fs.readFileSync(a, 'utf8'); } catch { t = null; } texts.set(rel, t); } return texts.get(rel); };
  db.function('行の範囲', { deterministic: true, varargs: true }, (...x) => { const [s, a, b] = x.length === 3 ? x : [path.join(String(x[0] ?? ''), String(x[1] ?? '')), x[2], x[3]]; const t = read(s); return t === null ? null : t.split(/\r?\n/).slice(Number(a) - 1, Number(b)).join('\n'); });
  fn('読み直す', (s) => { if (s === null) return null; try { return JSON.stringify(JSON.parse(s)); } catch { return s; } });
  fn('分ける', (s, re) => JSON.stringify(String(s ?? '').split(new RegExp(re, 'u'))));
  fn('regexp', (re, s) => (s === null ? 0 : new RegExp(re, 'u').test(String(s)) ? 1 : 0));
  fn('そろえ', (s) => (s === null ? '' : squash(s)));
  fn('全体か', (q, t) => (isWholeQuote(q, t) ? 1 : 0));
  fn('空か', (s) => (typeof s !== 'string' || s.trim() === '' ? 1 : 0));
  fn('刈る', (s) => (s === null ? null : String(s).trim()));
  fn('数', (s) => (s === null ? null : Number(s)));
  fn('解く', (s) => (s === null ? null : path.resolve(base, String(s))));
  fn('つなぐ', (a, b) => path.resolve(base, String(a ?? ''), String(b ?? '')));
  fn('実体', (s) => { try { return s === null ? null : fs.realpathSync(full(s)); } catch { return null; } });
  fn('ファイルか', (s) => (stat(full(s))?.isFile() ? 1 : 0));
  fn('フォルダか', (s) => (stat(full(s))?.isDirectory() ? 1 : 0));
  fn('全文', (s) => read(s));
  // フォルダの中の名前の一覧(深い方まで見るときは、フォルダからの相対パス)。フォルダがないときは空
  fn('一覧', (s, deep) => { try { return JSON.stringify(fs.readdirSync(full(s), { recursive: deep === 1 }).map(String)); } catch { return '[]'; } });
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
  // つながり.sql が使う事実。基準内は、基準フォルダの外へ出る相対パスを読まない(絶対パスは 1 つのファイルを指すので読む)
  fn('基準内', (rel) => { if (typeof rel !== 'string' || rel === '') return null; if (path.isAbsolute(rel)) return path.normalize(rel); const root = path.resolve(base); const a = path.resolve(root, rel); return a === root || a.startsWith(root + path.sep) ? a : null; });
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
  fn('ハッシュ', (s) => { try { return crypto.createHash('sha256').update(fs.readFileSync(full(s))).digest('hex'); } catch { return null; } });
  fn('在るか', (s) => (s !== null && fs.existsSync(full(s) ?? '') ? 1 : 0));
  fn('env読む', (s) => { try { return JSON.stringify(process.getBuiltinModule('node:util').parseEnv(fs.readFileSync(full(s), 'utf8'))); } catch { return null; } });
  fn('逃がす', (s) => (s === null ? null : String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  fn('題名', (s) => { const t = read(s); return t === null ? '[]' : JSON.stringify([...t.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => [t.slice(0, m.index).split('\n').length, m[2]])); });
  fn('大きさ', (s) => stat(full(s))?.size ?? null);
  fn('URLの道', (u) => { if (u === null || !/^https?:\/\//u.test(u)) return u; try { const x = new URL(u); return `${x.pathname}${x.search}`; } catch { return u; } });
}

// 形のファイル(JSON Schema)の確かめ。形のファイル自体が閉じていないときも問題にする
function shapeProblems(schemaPath, name, data) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const bad = checkSchemaShape(schema);
  if (bad.length) return bad.map((x) => ({ 場所: schemaPath, 理由: x, 直し方: '形のファイルを直す', 終了: 1 }));
  const { Ajv, addFormats, ajvKeywords } = loadAjv();
  const ajv = new Ajv({ strict: true, allErrors: true });
  addFormats(ajv);
  ajvKeywords(ajv);
  const validate = ajv.compile(schema);
  if (validate(data)) return [];
  return validate.errors.map((e) => { const t = describeError(e); const [where, ...rest] = t.split(': '); const [why, fix] = rest.join(': ').split('。直し方: '); return { 場所: `${name} の ${where}`, 理由: why, 直し方: fix ?? '値を直す', 終了: 1 }; });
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

export function judgeSync({ rules, schema, schemas = {}, codes = {}, base = process.cwd(), inputs = {}, unreadable = 1, made, keepBom = false }) {
  const db = openSqlite(':memory:');
  try {
    register(db, base);
    db.exec('CREATE TABLE ファイル(名前 TEXT PRIMARY KEY, パス TEXT, 中身 TEXT); CREATE TABLE 値(名前 TEXT PRIMARY KEY, 値 TEXT)');
    const problems = [];
    let first = true;
    for (const [name, v] of Object.entries(inputs)) {
      if (v.任意 && !fs.existsSync(path.resolve(base, v.パス))) continue;
      if ('値' in v) { db.prepare('INSERT INTO 値 VALUES(?, ?)').run(name, v.値); continue; }
      // 中身: 呼ぶ側が持っている値をそのまま渡す
      if ('中身' in v) { db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(name, '(値)', JSON.stringify(v.中身) ?? 'null'); first = false; continue; }
      // 文: JSON でない文章のファイル。中身を 1 つの文字列として持つ
      if (v.文) { try { db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(name, v.パス, JSON.stringify(fs.readFileSync(path.resolve(base, v.パス), 'utf8').replace(/^\uFEFF/, ''))); }
        catch (e) { problems.push({ 場所: v.パス, 理由: `読めない(${e.code ?? e.message.split('\n')[0]})`, 直し方: 'パスを確かめる', 終了: codes[name]?.読めない ?? unreadable }); } continue; }
      let data;
      // JSON は一度読み直して入れる(同じキーが 2 つあるときの扱いを JSON.parse とそろえる)
      try { data = JSON.parse(fs.readFileSync(path.resolve(base, v.パス), 'utf8').replace(keepBom ? '' : /^\uFEFF/, '')); }
      catch (e) { problems.push({ 場所: v.パス, 理由: `JSON として読めない(${e.code ?? e.message.split('\n')[0]})`, 直し方: 'パスと JSON の書き方を確かめて直す', 終了: codes[name]?.読めない ?? unreadable }); continue; }
      db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(name, v.パス, JSON.stringify(data));
      const sc = schemas[name] ?? (first ? schema : undefined);
      if (sc) problems.push(...(shapeProblems(sc, name, data)).map((p) => ({ ...p, 終了: codes[name]?.形 ?? p.終了 })));
      first = false;
    }
    // 事実のプログラム(--事実): (値の入力, 基準のフォルダ, パスの入力) を受け取り、名前と事実を返す。合否は返さない。字は表「値」に、ほかは表「ファイル」に入る
    if (made) {
      for (const [n, d] of Object.entries(made)) {
        if (typeof d === 'string') { db.prepare('INSERT INTO 値 VALUES(?, ?)').run(n, d); continue; }
        db.prepare('INSERT INTO ファイル VALUES(?, ?, ?)').run(n, '(事実)', JSON.stringify(d));
        if (schemas[n]) problems.push(...(shapeProblems(schemas[n], n, d)).map((p) => ({ ...p, 終了: codes[n]?.形 ?? p.終了 })));
      }
    }
    // 読めない入力か形の外れがあるときは、決まりを動かさない(欠けた値を「問題なし」と読み違えないため)
    if (problems.length) {
      db.exec('CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER)');
      for (const p of problems) db.prepare('INSERT INTO 問題 VALUES(?, ?, ?, ?)').run(p.場所, p.理由, p.直し方, p.終了);
      return { 問題: gate(db), 知らせ: [] };
    }
    db.exec(fs.readFileSync(rules, 'utf8'));
    const has = (n) => db.prepare("SELECT 1 FROM sqlite_schema WHERE name = ?").get(n);
    if (!has('問題')) throw new Error(`決まり ${rules} にビュー「問題」がない`);
    if (!has('要る入力')) throw new Error(`決まり ${rules} に表「要る入力」がない`);
    const missing = db.prepare('SELECT 名前 FROM 要る入力').all().map((r) => r.名前).filter((n) => !(n in inputs));
    if (missing.length) throw new Error(`入力「${missing.join('」「')}」が渡されていない`);
    // 決まりの行「-- 続けて: <決まり.sql> [要る=<入力>] [合格のときだけ=1]」の決まりを、同じ入力で別の DB で続けて動かす。断るのは、その DB の「合格」のトリガー
    const first_ = gate(db); const more = [];
    for (const [, file, rest] of fs.readFileSync(rules, 'utf8').matchAll(/^-- 続けて: (\S+)(.*)$/gm)) {
      const o = Object.fromEntries(rest.trim().split(/\s+/).filter(Boolean).map((x) => x.split('=')));
      if ((o.要る && !(o.要る in inputs)) || (o.合格のときだけ && first_.length)) continue;
      const d2 = openSqlite(':memory:');
      try {
        register(d2, base);
        d2.exec('CREATE TABLE ファイル(名前 TEXT PRIMARY KEY, パス TEXT, 中身 TEXT); CREATE TABLE 値(名前 TEXT PRIMARY KEY, 値 TEXT)');
        for (const t of ['ファイル', '値']) for (const r of db.prepare(`SELECT * FROM ${t}`).all()) { const v = Object.values(r); d2.prepare(`INSERT INTO ${t} VALUES(${v.map(() => '?').join(',')})`).run(...v); }
        d2.exec(fs.readFileSync(path.resolve(path.dirname(rules), file), 'utf8'));
        more.push(...gate(d2));
      } finally { d2.close(); }
    }
    return {
      問題: [...first_, ...more],
      知らせ: has('知らせ') ? db.prepare('SELECT 文 FROM 知らせ').all().map((r) => r.文) : [],
      // 一覧や表示の中身。ビュー「出す物」(名前, 中身=JSON の字)を持つ決まりだけが返す
      ...(has('出す物') ? { 出す物: Object.fromEntries(db.prepare('SELECT 名前, 中身 FROM 出す物').all().map((r) => [r.名前, JSON.parse(r.中身)])) } : {}),
    };
  } finally { db.close(); }
}

// ---- 前提ツールの版
// 終了コード: 0 はそろっている(--prepare では、コマンドを出せた)。1 は、足りないか版が違うツールがある。3 は、--installed で、追加のコマンドの実行が要る。2 は、引数の誤りか、確かめられないか、入れるコマンドを出せないか、共有の置き場があるのに、足りないか版が違うツールがある
const OS = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' };
const BROWSER = '@playwright/browser-chromium';
const slash = (p) => p.split(path.sep).join('/');
class Stop extends Error {}
const stop2 = (reason, next) => { throw new Stop(`理由: ${reason}。ユーザーが次にすること: ${next}`); };
// Nix がソフトを管理する PC の、スキルごとのツールの共有の置き場。この置き場がある PC では、npm のコマンドを出さずに、この置き場だけを使う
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

// 見つかった前提ツールの名前、版、場所を事実の表に書き、足りないツールは 前提ツールの版.sql のビューに決めさせる
export async function missingTools(all, tools, platform) {
  const db = openSqlite(':memory:');
  try {
    db.exec('CREATE TABLE ツール(順 INTEGER PRIMARY KEY, 名前 TEXT, 区分 TEXT, 要る版 TEXT, 見つかった版, 場所 TEXT, コマンド INTEGER); CREATE TABLE ツールのファイル(順 INTEGER, パス TEXT, 在る INTEGER); CREATE TABLE ブラウザ(順 INTEGER, 本体 INTEGER, 画面なし INTEGER, 場所 TEXT)');
    const modules = path.join(tools, 'node_modules');
    all.forEach((t, i) => {
      const dir = path.join(modules, t.name);
      const found = t.base ? null : readJson(path.join(dir, 'package.json'))?.version;
      db.prepare('INSERT INTO ツール VALUES(?,?,?,?,?,?,?)').run(i, t.name, t.base ? '前提' : 'スキルごとのツール', t.version,
        typeof found === 'string' || typeof found === 'number' ? found : null, t.base ? null : slash(dir), t.base ? Number(hasCommand(t.name, platform)) : null);
      if (t.base) return;
      for (const f of t.files) db.prepare('INSERT INTO ツールのファイル VALUES(?,?,?)').run(i, f, Number(fs.existsSync(path.join(dir, f))));
      // 版かファイルが合わないパッケージは、読み込まない
      if ((t.name === BROWSER || t.name === 'playwright') && found === t.version && t.files.some((f) => fs.existsSync(path.join(dir, f)))) {
        const b = browserFacts(t.name, modules);
        db.prepare('INSERT INTO ブラウザ VALUES(?,?,?,?)').run(i, b.本体, b.画面なし, b.場所);
      }
    });
    db.exec(fs.readFileSync(path.join(HERE, '前提ツールの版.sql'), 'utf8'));
    db.exec(GATE_SQL);
    try { db.exec('INSERT INTO 合格 DEFAULT VALUES'); return []; }
    catch (e) { if (!e.message.includes('問題が残っている')) throw e; }
    return db.prepare('SELECT 順 FROM 問題 ORDER BY 順').all().map((r) => all[r.順]);
  } finally { db.close(); }
}

// 前提のツールを入れるコマンド。npm は node と一緒に入る
export function baseCommand(name, platform, skillText = '') {
  const pkg = { npm: 'node', ffprobe: 'ffmpeg' }[name] ?? name;
  // Windows の node の名前は、スキルの文書が書いた名前にそろえる
  const winget = { node: skillText.match(/winget install (OpenJS\.NodeJS(?:\.LTS)?)/)?.[1] ?? 'OpenJS.NodeJS.LTS', git: 'Git.Git', ffmpeg: 'Gyan.FFmpeg' }[pkg];
  if (!winget) return null;
  return platform === 'win32' ? `winget install ${winget}` : `brew --version && brew install ${pkg}`;
}

const cacheOf = (tools) => ` --cache "${tools}/.npm-cache"`;

// 足りないツールを入れるコマンドを、実行する順に返す。前提のツールを先にする
export function installCommands({ missing, all, tools, platform, skillText }) {
  const base = missing.filter((t) => t.base);
  if (base.length && !OS[platform]) stop2('OS を見分けられない', `${missing.map((t) => t.name).join('、')} を自分でインストールしてから、もう一度実行する`);
  const out = base.map((t) => baseCommand(t.name, platform, skillText) ?? stop2(`${t.name} の、${OS[platform]} のインストールのコマンドが、確かめる.mjs にない`, `${t.name} を自分でインストールしてから、もう一度実行する`));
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
export function questionNotes({ missing, all, platform, skillText }) {
  const notes = [];
  const withBrowser = all.some((t) => t.name === BROWSER);
  if (withBrowser) notes.push(`npm が ${BROWSER} の install script(ブラウザの本体を取得する処理)を止めたときは、このパッケージの install script だけを承認して実行します。`);
  else if (missing.some((t) => t.name === 'playwright')) notes.push('ツールのフォルダの外の、playwright のブラウザのフォルダ(ms-playwright/)に、chromium の本体も取得します。');
  const admin = platform === 'win32' ? [...new Set(missing.filter((t) => t.base).map((t) => baseCommand(t.name, platform, skillText)).filter(Boolean))] : [];
  if (admin.length) notes.push(`${admin.map((c) => `\`${c}\``).join('、')} は、管理者の権限を求めます。`);
  return notes.join('');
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
  if (!all.length) stop2(`${slash(skill)}/SKILL.md の章「## 前提ツール」に、ツールの表がない`, 'スキルを入れ直してから、もう一度実行する');
  const tools = `${slash(skill)}/.tools`;
  const platform = process.platform;
  const shared = sharedTools();
  if (shared && all.some((t) => !t.base)) linkShared(tools, shared);
  const missing = await missingTools(all, tools, platform);
  const names = missing.map((t) => t.name).join('、');
  if (shared && missing.length) stop2(`${names} が、この PC のツールの共有の置き場 ${shared} にないか、版が違う`, `${tools}/node_modules が npm で入れたフォルダのときは、そのフォルダを消す。共有の置き場にないツールは、Nix の flake.nix に宣言して適用する。そのあとに、もう一度実行する`);
  if (mode === '--prepare') {
    const commands = installCommands({ missing, all, tools, platform, skillText });
    if (missing.some((t) => !t.base)) makeFolder(tools, readJson(path.join(skill, 'assets', 'tools.package.json')));
    commands.forEach((c, i) => console.log(`${i + 1}. ${c}`));
    return 0;
  }
  if (mode && missing.length) {
    if (mode === '--installed' && missing.some((t) => t.name === BROWSER)) {
      // npm の版によっては、依存の install script が、承認するまで動かず、ブラウザの本体が入らない
      const tail = `${BROWSER} --prefix "${tools}"${cacheOf(tools)}`;
      console.log(`1. npm install-scripts approve ${tail}\n   (終了コードが 0 でないときは、続けて、別名の npm approve-scripts ${tail} を実行する)\n2. npm rebuild ${tail}`);
      return 3;
    }
    console.error(`理由: ${names} をインストールできなかった。ユーザーが次にすること: 自分でインストールしてから、もう一度実行する`);
    return 1;
  }
  console.log(`ツールのフォルダ: ${tools}\n不足しているツール: ${names || 'なし'}\n質問に追加する文: ${(missing.length && questionNotes({ missing, all, platform, skillText })) || 'なし'}`);
  return missing.length ? 1 : 0;
}

// ---- 決まりの .sql の呼び出し
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };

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
    else if (a === '--BOMを残す') opt.keepBom = true;
    else if (a === '--事実') opt.facts = args[++i];
    else if (a === '--出す' || a === '--追記') { const v = args[++i]; const k = v.indexOf('='); (a === '--出す' ? writes : appends).push([v.slice(0, k), v.slice(k + 1)]); }
    else {
      const m = a.match(/^([^=]+?)(:=|@=|=)([\s\S]*)$/);
      if (!m) stop(`引数「${a}」が <名前>=<JSON のパス> でも <名前>:=<値> でもない`, '引数の形を直して、もう一度実行する。');
      opt.inputs[m[1]] = m[2] === ':=' ? { 値: m[3] } : { パス: m[3], 文: m[2] === '@=' };
    }
  }
  if (!rules) stop('決まりの .sql の引数がない', 'node 確かめる.mjs <決まり.sql> <名前>=<JSON のパス> の形で実行する。');
  let r;
  for (const n of opt.optional ?? []) if (opt.inputs[n]) opt.inputs[n].任意 = true;
  try { r = await judge({ ...opt, rules }); }
  catch (e) { stop(`確かめを実行できない(${e.message.split('\n')[0]})`, '引数のパスと、スキルの決まりのファイルと前提ツールを確かめて、もう一度実行する。'); }
  const code = r.問題.length ? Math.max(...r.問題.map((p) => p.終了)) : 0;
  const result = `${JSON.stringify({ 合否: code === 0 ? '合格' : '不合格', 知らせ: r.知らせ, 問題: r.問題.map(({ 終了, ...p }) => p), ...(r.出す物 ? { 出す物: r.出す物 } : {}) }, null, 1)}\n`;
  // 書く動作は確かめのあとに行う。出す物にない名前は書かない
  for (const [n, to] of writes) if (r.出す物 && n in r.出す物) writeFile(to, typeof r.出す物[n] === 'string' ? r.出す物[n] : `${JSON.stringify(r.出す物[n], null, 2)}\n`);
  for (const [n, to] of appends) if (r.出す物 && n in r.出す物) {
    try { fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true }); fs.appendFileSync(to, `${JSON.stringify(r.出す物[n])}\n`); }
    catch (e) { console.error(`理由: ${to} に追記できない(${e.code ?? e.message})`); console.error('ユーザーが次にすること: 書き先のフォルダに書けるかを確かめて、もう一度実行する。'); process.exit(1); }
  }
  if (out) writeFile(out, result);
  process.stdout.write(result);
  process.exit(code);
}

// ---- 入口。第 1 引数が 形、つながり、前提ツール のときはその確かめ、ほかは決まりの .sql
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
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (Object.hasOwn(PLAIN, args[0] ?? '')) {
    const { run, count, usage } = PLAIN[args.shift()];
    if (args.length !== count) { console.error(stopText([usage])); process.exit(2); }
    const r = run(...args);
    if (r.lines.length) console.error(r.code === 2 ? stopText(r.lines) : r.lines.join('\n'));
    process.exit(r.code);
  } else if (args[0] === '前提ツール') {
    toolsMain(args.slice(1)).then((code) => { process.exitCode = code; }, (e) => {
      console.error(e instanceof Stop ? e.message : `理由: 前提ツールを確かめられない(${e.message})。ユーザーが次にすること: スキルを入れ直してから、もう一度実行する`);
      process.exitCode = 2;
    });
  } else rulesMain(args);
}
