#!/usr/bin/env node
// 目的: 一時フォルダの中間の JSON を読み書きする部品。読む直前と書いた直後に、references/ の形のファイル(<形の名前>.schema.json)に合うかを check-shape.mjs の確かめ方で確かめ、外れたら、理由とユーザーが次にすることを持つ誤り(StopError)を投げる。同じプロセスの中では、Ajv と形のファイルを 1 回だけ読む。CommonJS の .js からは、require("./json-files.mjs") で使う
// 引数: なし(import か require で使う。直接実行すると何もしない)
// 読むもの: references/<形の名前>.schema.json、呼び出し元が渡した JSON のファイル、check-shape.mjs と load-ajv.mjs が読む .tools/ の Ajv 一式
// 書くもの: 呼び出し元が渡したパスの JSON
// 終了コード: 該当なし(部品)。投げる StopError の code は、1 が形の外れ、2 がファイルを読めないか書けないか、Ajv 一式を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSchemaShape, describeError } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
// 理由の 1 行に並べる外れの数。同じ原因の外れが大きい配列の全件に出ても、1 行を読める長さにするため、この数で切る。
const SHOWN = 5;
// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => String(p).split(path.sep).join('/');
const firstLine = (e) => String(e?.message ?? e).split('\n')[0];

export class StopError extends Error {
  // reason と next は、「理由: 」と「ユーザーが次にすること: 」のあとに続ける文。reason の末尾に句点を付けない
  constructor(code, reason, next) { super(reason); this.name = 'StopError'; this.code = code; this.reason = reason; this.next = next; }
}

// 標準エラーに出す 2 行
export const stopLines = (reason, next) => `理由: ${String(reason).replace(/。$/, '')}。\nユーザーが次にすること: ${next}\n`; // 句点が 2 つ並ばないように、末尾の句点を 1 つ外してから付ける

let ajv = null;
const validators = new Map();

// 形の名前から、確かめる関数を作る。Ajv と形のファイルの読み込みは遅いので、作った関数を取っておいて使い回す
function validatorOf(name) {
  if (validators.has(name)) return validators.get(name);
  const file = path.join(REFERENCES, `${name}.schema.json`);
  const again = 'スキルを入れ直してから、もう一度実行する。';
  let schema;
  try { schema = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new StopError(2, `形のファイル ${slash(file)} を読めない(${e.code ?? firstLine(e)})`, again); }
  const bad = checkSchemaShape(schema);
  if (bad.length > 0) throw new StopError(2, `形のファイル ${slash(file)} に不備がある(${bad.slice(0, SHOWN).join(' / ')})`, again);
  if (ajv === null) {
    let kit;
    // load-ajv.mjs の誤りの文は「理由: … ユーザーが次にすること: …」の 1 行なので、2 つに分けて StopError に入れる
    try { kit = loadAjv(); } catch (e) {
      // load-ajv.mjs の誤りの文は、理由と次にすることを 1 行に持つので、2 つに分ける。
      const m = firstLine(e).match(/^理由: (.*?)。ユーザーが次にすること: (.*)$/);
      throw new StopError(2, m ? m[1] : firstLine(e), m ? `${m[2]}。` : 'スキルの前提ツールのインストールを行う。');
    }
    ajv = new kit.Ajv({ strict: true, allErrors: true });
    kit.addFormats(ajv);
    kit.ajvKeywords(ajv);
  }
  let validate;
  try { validate = ajv.compile(schema); } catch (e) { throw new StopError(2, `形のファイル ${slash(file)} を Ajv で読めない(${firstLine(e)})`, again); }
  validators.set(name, validate);
  return validate;
}

// check-shape.mjs の describeError が英語の文のまま出す決まりを、日本語の文にする
function describe(e) {
  const at = e.instancePath === '' ? '/' : e.instancePath;
  switch (e.keyword) {
    case 'minimum': return `${at}: 値が ${e.params.limit} より小さい。直し方: ${e.params.limit} 以上の数にする`;
    case 'maximum': return `${at}: 値が ${e.params.limit} より大きい。直し方: ${e.params.limit} 以下の数にする`;
    case 'maxItems': return `${at}: 配列の要素が ${e.params.limit} 件より多い。直し方: 要素を減らす`;
    case 'uniqueItems': return `${at}: 配列の ${e.params.j + 1} 件目と ${e.params.i + 1} 件目が同じ値で重なる。直し方: 片方を消す`;
    case 'minProperties': return `${at}: 欄が ${e.params.limit} 個より少ない。直し方: 形のファイルが決めた数の欄を持たせる`;
    case 'maxProperties': return `${at}: 欄が ${e.params.limit} 個より多い。直し方: どれか 1 つだけを持つ欄の、片方を消す`;
    case 'anyOf': return `${at}: 値が、形のファイルが決めたどの形にも合わない。直し方: どれか 1 つの形に合わせる`;
    default: return describeError(e);
  }
}

// anyOf の外れは、選べる形の数だけ外れを並べるので、直し方が分かる 1 件に絞る。選べる形の型の外れを除き、同じ場所かその下にほかの外れが残るときは、anyOf の外れも除く
function narrow(errors) {
  const inside = (e, u) => e !== u && e.schemaPath.startsWith(`${u.schemaPath}/`) && e.instancePath.startsWith(u.instancePath);
  const unions = errors.filter((e) => e.keyword === 'anyOf');
  const kept = errors.filter((e) => !(e.keyword === 'type' && unions.some((u) => inside(e, u) && e.instancePath === u.instancePath)));
  return kept.filter((e) => e.keyword !== 'anyOf' || !kept.some((x) => x.keyword !== 'anyOf' && inside(x, e)));
}

// データが形に合わない点の一覧を返す(合うときは空の配列)。1 件は「<場所>: <理由>。直し方: <直し方>」
export function shapeProblems(name, data) {
  const validate = validatorOf(name);
  if (validate(data)) return [];
  return narrow(validate.errors).map(describe);
}

// 外れの一覧を、理由の 1 行に並べる
export const joinProblems = (list) => `${list.slice(0, SHOWN).join(' / ')}${list.length > SHOWN ? ` / ほか ${list.length - SHOWN} 件` : ''}`;

function mustFit(file, name, data, next) {
  const bad = shapeProblems(name, data);
  if (bad.length > 0) throw new StopError(1, `${slash(file)} が形のファイル ${name}.schema.json に合わない(${joinProblems(bad)})`, next);
  return data;
}

// JSON のファイルを読み、形に合うときだけ中身を返す。from は、そのファイルを書く step かスクリプトの名前
export function readShaped(file, name, from) {
  const next = `${from} で ${path.basename(file)} を書き直してから、もう一度実行する。`;
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new StopError(2, `${slash(file)} を読めない(${e.code ?? firstLine(e)})`, next); }
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new StopError(2, `${slash(file)} を JSON として読めない(${firstLine(e)})`, next); }
  return mustFit(file, name, data, next);
}

// ファイルがないときに null を返す readShaped
export const readShapedIfAny = (file, name, from) => (fs.existsSync(file) ? readShaped(file, name, from) : null);

// JSON を書き、書いたファイルを読み直して形を確かめる。読み直した中身を返す。by は、書くスクリプトの名前
export function writeShaped(file, name, data, by) {
  try { fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`); } catch (e) { throw new StopError(2, `${slash(file)} を書けない(${e.code ?? firstLine(e)})`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
  return readShaped(file, name, `${by} の読むファイルを確かめ、${by}`);
}

// 誤りを標準エラーの 2 行にして出し、終了コードを返す。reason と next を持つ誤り(StopError と、各スクリプトの Stop)は、その文と code を使い、ほかの想定外の誤りは 2 とする。shapeCode は、形の外れの終了コードを持たないスクリプトが 2 を渡す
export function reportStop(e, script, shapeCode = 1) {
  const known = typeof e?.reason === 'string' && typeof e?.next === 'string';
  const reason = known ? e.reason : `${script} が思わぬ誤りで止まった(${firstLine(e)})`;
  const next = known ? e.next : '一時フォルダの、このスクリプトが読むファイルの形を確かめてから、もう一度実行する。';
  process.stderr.write(stopLines(reason, next));
  if (!known) return 2;
  return e instanceof StopError && e.code === 1 ? shapeCode : e.code;
}

// 前からの決まりで、標準出力にも理由の 1 行を出すスクリプト(CommonJS の .js)が使う reportStop。形の外れも、終了コード 2 とする
export function reportStopOnBoth(e, script) {
  process.stdout.write(`${typeof e?.reason === 'string' ? e.reason : `${script} が思わぬ誤りで止まった(${firstLine(e)})`}\n`);
  return reportStop(e, script, 2);
}
