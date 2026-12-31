#!/usr/bin/env node
// 目的: 一時フォルダの中間の JSON を読み書きする部品。読む直前と書いた直後に、references/ の形のファイル(<形の名前>.schema.json)に合うかを 確かめる.mjs の形 の確かめ方で確かめ、外れたら、理由とユーザーが次にすることを持つ誤り(StopError)を投げる。CommonJS の .js からは、require("./json-files.mjs") で使う
// 引数: なし(import か require で使う。直接実行すると何もしない)
// 読むもの: references/<形の名前>.schema.json、呼び出し元が渡した JSON のファイル、確かめる.mjs の形 と 確かめる.mjs が読む .tools/ の Ajv 一式
// 書くもの: 呼び出し元が渡したパスの JSON
// 終了コード: 該当なし(部品)。投げる StopError の code は、1 が形の外れ、2 がファイルを読めないか書けないか、Ajv 一式を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, runShape, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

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
export const stopLines = (reason, next) => `${止まる文(`${String(reason).replace(/。$/, '')}。`, next)}\n`; // 句点が 2 つ並ばないように、末尾の句点を 1 つ外してから付ける

// 外れを絞って日本語の文にするのは、references/形の外れの文.sql。NUL と片方だけのサロゲートは SQL を通すと変わるので、文にない私用領域の字に替えて渡し、戻す
function sentences(errors, lines) {
  const facts = errors.map((e, k) => ({ 種: e.keyword, 場: e.instancePath, 形: e.schemaPath, 限: String(e.params?.limit), i: e.params?.i, j: e.params?.j, 文: lines[k] }));
  const { 替える, 戻す } = 字を替える(lines);
  const material = 替える(facts);
  const { 文 } = judgeSync({ rules: path.join(REFERENCES, '形の外れの文.sql'), inputs: { 外れ: { 中身: material } } }).出す物;
  return 戻す(文);
}

// データが形に合わない点の一覧を返す(合うときは空の配列)。1 件は「<場所>: <理由>。直し方: <直し方>」。形のファイルか Ajv 一式を使えないときは、code 2 の StopError を投げる
export function shapeProblems(name, data) {
  const { code, lines, errors } = runShape(path.join(REFERENCES, `${name}.schema.json`), null, data);
  if (code === 0) return [];
  if (errors) return sentences(errors, lines);
  // Ajv 一式を読めない誤りの文は、理由と次にすることを 1 行に持つので、2 つに分ける
  const m = lines[0].match(/^理由: (.*?)。ユーザーが次にすること: (.*)$/);
  throw m ? new StopError(2, m[1], `${m[2]}。`) : new StopError(2, `${name}.schema.json を使えない(${lines.slice(0, SHOWN).join(' / ')})`, 'スキルを入れ直してから、もう一度実行する。');
}

// 外れの一覧を、理由の 1 行に並べる
export const joinProblems = (list) => `${list.slice(0, SHOWN).join(' / ')}${list.length > SHOWN ? ` / ほか ${list.length - SHOWN} 件` : ''}`;

// 読んだあとの止めは、references/形の外れの文.sql が決める(理由、次にすること、終了コード)。事実の字は、NUL と片方だけのサロゲートを守って渡す
function judgeRead(facts) {
  const { 問題: [p] } = judgeSync({ rules: path.join(REFERENCES, '形の外れの文.sql'), inputs: { 外れ: { 中身: [] }, 読んだ: { 中身: facts } }, 守る: ['読んだ'] });
  if (p) throw new StopError(p.終了, p.理由, p.直し方);
}

// JSON のファイルを読み、形に合うときだけ中身を返す。from は、そのファイルを書く step かスクリプトの名前
export function readShaped(file, name, from) {
  const facts = { 道: slash(file), ファイル名: path.basename(file), 形: name, 書く元: from };
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new StopError(2, `${slash(file)} を読めない(${e.code ?? firstLine(e)})`, `${from} で ${path.basename(file)} を書き直してから、もう一度実行する。`); }
  let data;
  try { data = JSON.parse(text); } catch (e) { judgeRead({ ...facts, 誤り: firstLine(e) }); }
  const bad = shapeProblems(name, data);
  judgeRead({ ...facts, 外れの数: bad.length, 外れの並び: joinProblems(bad) });
  return data;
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
