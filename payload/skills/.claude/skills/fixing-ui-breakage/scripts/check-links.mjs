#!/usr/bin/env node
// 目的: 確かめる JSON の番号の欄と引用の欄が、基準フォルダのファイルにあるかを、つながりの一覧に沿って確かめる
// 引数: <つながりの一覧のファイル> <確かめる JSON のファイル> <基準フォルダ>
// 読むもの: 引数の 2 ファイルと、つながりの一覧が指す基準フォルダの下のファイルと、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(終了コード 1 のときは、外れを 1 件 1 行で標準エラーに出す。2 のときは、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す)
// 終了コード: 0 は、すべてつながっている。1 は外れ。2 は引数の誤り、読めないファイル、読めない Ajv 一式、つながりの一覧の形の違い
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAjv } from './load-ajv.mjs';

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

// 欄の名前の中の ~ と / を、パスの区切りと取り違えないように、JSON ポインタの仕様(RFC 6901)の書き方に置き換える
const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
// JSON のパスの書き方(RFC 6901)では、「~1」が「/」、「~0」が「~」を表す。「~1」を先に戻さないと、「~01」を「/」に戻してしまう
const unesc = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');
const tokens = (ptr) => ptr.split('/').slice(1).map(unesc);
// 改行や空白の数が違うだけの引用を「ない」としないように、空白の連続を 1 つの空白にし、前後を除く
const normSpace = (s) => String(s).replace(/\s+/g, ' ').trim();
// 引用の文字列を正規表現に使うとき、正規表現の特殊文字を普通の文字として扱うため、逆斜線を付ける
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function resolve(doc, ptr) {
  let cur = doc;
  for (const t of tokens(ptr)) {
    if (cur === null || typeof cur !== 'object' || !(t in cur)) return { found: false };
    cur = cur[t];
  }
  return { found: true, value: cur };
}

// 先の欄(* は配列の全要素)に当たる値の集合
function collect(node, toks, out) {
  if (toks.length === 0) {
    if (typeof node === 'string' || typeof node === 'number') out.add(String(node));
    return;
  }
  const [t, ...rest] = toks;
  if (t === '*') {
    if (Array.isArray(node)) node.forEach((n) => collect(n, rest, out));
    return;
  }
  if (node !== null && typeof node === 'object' && t in node) collect(node[t], rest, out);
}

export function checkLinks(list, data, baseDir) {
  const out = [];
  const textCache = new Map();
  const jsonCache = new Map();
  const base = path.resolve(baseDir);
  // 絶対パスは、基準フォルダに関係なく 1 つのファイルを指すので、そのまま読む。相対パスは、基準フォルダの外(../ で出る先)を読まない
  const inside = (rel) => {
    if (path.isAbsolute(rel)) return path.normalize(rel);
    const abs = path.resolve(base, rel);
    return abs === base || abs.startsWith(base + path.sep) ? abs : null;
  };
  const readText = (rel) => {
    if (textCache.has(rel)) return textCache.get(rel);
    const abs = inside(rel);
    let v = null;
    if (abs) { try { v = fs.readFileSync(abs, 'utf8'); } catch { v = null; } }
    textCache.set(rel, v);
    return v;
  };
  const readJson = (rel) => {
    if (jsonCache.has(rel)) return jsonCache.get(rel);
    const t = readText(rel);
    let v = null;
    if (t !== null) { try { v = JSON.parse(t); } catch { v = null; } }
    jsonCache.set(rel, v);
    return v;
  };

  list.つながり.forEach((link, li) => {
    const r = resolve(data, link.配列);
    if (!r.found || !Array.isArray(r.value)) {
      out.push(`${link.配列}: つながりの一覧 /つながり/${li} が指す配列がない。直し方: 配列の場所を直すか、JSON に配列を足す`);
      return;
    }
    r.value.forEach((item, i) => {
      const at = `${link.配列}/${i}`;
      const get = (field) => (item !== null && typeof item === 'object' ? item[field] : undefined);
      if (link.種類 === '番号') {
        const v = get(link.欄);
        if (typeof v !== 'string' && typeof v !== 'number') {
          out.push(`${at}/${esc(link.欄)}: 欄がないか、文字列でも数でもない。直し方: 欄を足すか値を直す`);
          return;
        }
        const key = String(v);
        if (link.先の形式 === 'text') {
          const t = readText(link.先のファイル);
          if (t === null) { out.push(`${at}/${esc(link.欄)}: 先のファイル ${link.先のファイル} がない。直し方: 基準フォルダにファイルを置くか、つながりの一覧のパスを直す`); return; }
          // 番号「A-1」が「A-10」の一部に当たらないように、前後が英数字・ハイフン・アンダースコアでないときだけ、語として数える
          const re = new RegExp(`(?<![A-Za-z0-9_-])${escRe(key)}(?![A-Za-z0-9_-])`);
          if (!re.test(t)) out.push(`${at}/${esc(link.欄)}: 値 ${key} が ${link.先のファイル} に語としてない。直し方: 値を ${link.先のファイル} にある番号に直す`);
        } else {
          if (!link.先の欄) { out.push(`${at}/${esc(link.欄)}: つながりの一覧 /つながり/${li} の先の形式が json なのに先の欄がない。直し方: 先の欄を足す`); return; }
          const j = readJson(link.先のファイル);
          if (j === null) { out.push(`${at}/${esc(link.欄)}: 先のファイル ${link.先のファイル} がないか、JSON として読めない。直し方: ファイルを置くか、JSON の書き方を直す`); return; }
          const set = new Set();
          collect(j, tokens(link.先の欄), set);
          if (!set.has(key)) out.push(`${at}/${esc(link.欄)}: 値 ${key} が ${link.先のファイル} の ${link.先の欄} にない。直し方: 値を先の値に直す`);
        }
      } else {
        const file = get(link.ファイルの欄);
        const line = get(link.行の欄);
        const quote = get(link.引用の欄);
        if (typeof file !== 'string' || file === '') { out.push(`${at}/${esc(link.ファイルの欄)}: ファイルの欄がないか、空。直し方: 基準フォルダからのパスを書く`); return; }
        if (!Number.isInteger(line) || line < 1) { out.push(`${at}/${esc(link.行の欄)}: 行の欄がないか、1 以上の整数でない。直し方: 1 から数えた行の番号を書く`); return; }
        if (typeof quote !== 'string' || normSpace(quote) === '') { out.push(`${at}/${esc(link.引用の欄)}: 引用の欄がないか、空。直し方: 行にある文を書く`); return; }
        const t = readText(file);
        if (t === null) { out.push(`${at}/${esc(link.ファイルの欄)}: ファイル ${file} がない。直し方: パスを直す`); return; }
        // 改行の形が違っても、行の番号が同じになるようにそろえる
        const lines = t.split(/\r?\n/);
        if (line > lines.length) { out.push(`${at}/${esc(link.行の欄)}: ${file} は ${lines.length} 行で、${line} 行がない。直し方: 行の番号を直す`); return; }
        if (!normSpace(lines[line - 1]).includes(normSpace(quote))) out.push(`${at}/${esc(link.引用の欄)}: ${file} の ${line} 行に引用がない。直し方: 行の番号か引用を直す`);
      }
    });
  });
  return out;
}

export function run(listPath, jsonPath, baseDir) {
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
  const lines = checkLinks(list, data, baseDir);
  return { code: lines.length ? 1 : 0, lines };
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
  if (args.length !== 3) {
    console.error(stopText(['引数が 3 つでない。直し方: node check-links.mjs "<つながりの一覧のファイル>" "<確かめる JSON のファイル>" "<基準フォルダ>" の形で渡す']));
    process.exit(2);
  }
  const r = run(args[0], args[1], args[2]);
  if (r.lines.length) console.error(r.code === 2 ? stopText(r.lines) : r.lines.join('\n'));
  process.exit(r.code);
}
