#!/usr/bin/env node
// 目的: 確かめる JSON が、形のファイル(JSON Schema)に合うかを Ajv で確かめる。形のファイル自体が、閉じた形と必須の欄と空でない文字列を持つかも確かめる
// 引数: <形のファイル(JSON Schema)> <確かめる JSON のファイル>
// 読むもの: 引数の 2 ファイルと、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(終了コード 1 のときは、外れを 1 件 1 行で標準エラーに出す。2 のときは、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ(JSON の外れか、形のファイルの不備)。2 は引数の誤りか、引数のファイルか Ajv 一式を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAjv } from './load-ajv.mjs';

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

export function run(schemaPath, jsonPath) {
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

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    console.error(stopText(['引数が 2 つでない。直し方: node check-shape.mjs "<形のファイル>" "<確かめる JSON のファイル>" の形で渡す']));
    process.exit(2);
  }
  const r = run(args[0], args[1]);
  if (r.lines.length) console.error(r.code === 2 ? stopText(r.lines) : r.lines.join('\n'));
  process.exit(r.code);
}
