#!/usr/bin/env node
// 目的: スキルどうしで受け渡す JSON の読み書きと、止まるときの表示。合否と、止まるときの文と、外れの行は、決まりの .sql(まとめ.sql/受け渡しの止め.sql ほか)が決め、ここは材料を渡して、表示をする。直しを書く.mjs と、fixing-ui-against-design-md の append-skip-list.mjs が使う
// 引数: なし(部品)
// 読むもの: 呼ぶ側が渡した JSON と、スキルの references/<形の名前>.schema.json
// 書くもの: 呼ぶ側が渡したパス(writeBytes)
// 終了コード: なし(stop は、渡した終了コードで終わる)
import スキル from '../スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, runShape, writeChanged, 字を替える } from './確かめる.mjs';
import { 止まる文 } from './止まる文.mjs';

const RULES = fileURLToPath(new URL('../決まり/まとめ.sql/受け渡しの止め.sql', import.meta.url));
const AGAIN_REPLY = 'もう一度返事をする。';

// 止まる理由と次にすることを持つ誤り
export class Trouble extends Error {
  constructor(code, reason, next, lines = []) {
    super(reason);
    Object.assign(this, { code, reason, next, lines });
  }
}

export function stop(code, reason, next, lines = []) {
  for (const l of lines) console.error(l);
  console.error(止まる文(reason, next));
  process.exit(code);
}

// 想定していない誤りを Trouble にする。理由の行を 1 行に収めるため、誤りの文は 1 行目だけを使い、誤りが起きたスクリプトの行を、外れの行に出す
export function failure(e, name) {
  if (e instanceof Trouble) return e;
  // 次にすることの行に、誤りの起きた場所を 1 つだけ書くために、誤りの記録(stack)の「at 」で始まる 1 つ目の行を使う
  return new Trouble(2, `${name} が、想定していない誤りで止まった(${String((e && e.message) || e).split('\n')[0]})。`, '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。', /\n\s+at /.test(String(e && e.stack)) ? [`誤りの場所: ${e.stack.split('\n').find((l) => /^\s+at /.test(l)).trim()}`] : []);
}

// 投げられたままの誤りも、2 行の表示で止める。import しただけのプロセスの動きを変えないため、直接実行したときだけ呼ぶ
export function onUnexpected(name) {
  process.on('uncaughtException', (e) => { const t = failure(e, name); stop(t.code, t.reason, t.next, t.lines); });
}

// 決まりに材料を渡す。止まるときは投げ、止まらないときは行を返す。NUL と片方だけのサロゲートは SQL を通すと別の字になるので、材料にない私用領域の字に替えて渡し、戻す
export function judgeHandOver(material, rules = RULES) {
  const { 替える, 戻す } = 字を替える(material);
  const r = judgeSync({ rules, inputs: { 材料: { 中身: 替える(material) } } });
  const { 問題: [p], 行 } = 戻す({ 問題: r.問題, 行: r.出す物.行 });
  if (p) throw new Trouble(p.終了, p.理由, p.直し方, 行);
  return 行;
}
// 形の外れの行を返す(合うときは空)。形を確かめられないときと、stopOnMisfit で外れがあるときは、投げる
export function misfits(file, schema, { code = 2, next = AGAIN_REPLY, stopOnMisfit = false } = {}) {
  const r = runShape(path.join(スキル.dir(), 'references', `${schema}.schema.json`), file);
  return judgeHandOver({ 道: file, 形: schema, 終了: code, 次: next, 形の終了: r.code, 行: r.lines, ...(stopOnMisfit ? {} : { 止めない: 1 }) });
}
export const mustFit = (file, schema, options) => { misfits(file, schema, { ...options, stopOnMisfit: true }); };
// JSON を読む。読めない、JSON でない、のどちらかを、理由の行で分ける
export function parseJson(file, { code = 2, next = AGAIN_REPLY } = {}) {
  const stopAt = (found) => judgeHandOver({ 道: file, 終了: code, 次: next, 行: [], ...found });
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { stopAt({ 読めない: String(e.code) }); }
  try { return JSON.parse(text); } catch (e) { stopAt({ JSONの誤り: e.message.split('\n')[0] }); }
}
export function readChecked(file, schema, options) {
  const value = parseJson(file, options);
  mustFit(file, schema, options);
  return value;
}
// 中身が今と同じときは書かずに false。書けないときと、読み直した中身が違うときの文は まとめ.sql/書いた中身.sql が決める
export function writeBytes(file, body) {
  try { return writeChanged(file, body); } catch (e) { if (!e.reason) throw e; throw new Trouble(e.code, e.reason, e.next); }
}
