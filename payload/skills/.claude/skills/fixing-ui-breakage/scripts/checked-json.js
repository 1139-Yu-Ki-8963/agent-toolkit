#!/usr/bin/env node
// 目的: スクリプトの間で受け渡す JSON を、読む直前と書いた直後に、references/ の形のファイルで確かめる部品と、書いたファイルを読み直して、書くはずだった中身とバイト単位で同じかを確かめる部品と、止まるときの 2 行の表示をそろえる部品(ほかのスクリプトが読む)
// 引数: なし(require か import で読む。Trouble、stop(終了コード, 理由, 次にすること, 外れの行)、onUnexpected(スクリプトの名前)、failure(誤り, スクリプトの名前)、parseJson(ファイル, 設定)、misfits(ファイル, 形の名前)、mustFit(ファイル, 形の名前, 設定)、readChecked(ファイル, 形の名前, 設定)、writeBytes(ファイル, 中身)、writeChecked(ファイル, 値, 形の名前, 設定) を出す。設定は { code: 終了コード, next: ユーザーが次にすること })
// 読むもの: 引数のファイル。references/<形の名前>.schema.json(verify-data.js が、check-shape.mjs を子のプロセスで実行して読む)
// 書くもの: writeBytes と writeChecked が、引数のファイルを書く(writeBytes は、中身が今と同じファイルを書かない)。止まるときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0(直接実行したときは、何もせずに終わる)。stop と onUnexpected は、読み込んだスクリプトを、渡された終了コード(想定していない誤りは 2)で終わらせる
const fs = require("fs");
const path = require("path");
const V = require("./verify-data.js");

const TOOLS_NEXT = "スキルの前提ツールのインストールを確かめてから、もう一度返事をする。";
const AGAIN = "もう一度返事をする。";

// 止まる理由と次にすることを持つ誤り
class Trouble extends Error {
  constructor(code, reason, next, lines = []) {
    super(reason);
    Object.assign(this, { code, reason, next, lines });
  }
}

function stop(code, reason, next, lines = []) {
  for (const l of lines) console.error(l);
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
}

// 想定していない誤りを Trouble にする。理由の行を 1 行に収めるため、誤りの文は 1 行目だけを使い、誤りが起きたスクリプトの行を、外れの行に出す
function failure(e, name) {
  if (e instanceof Trouble) return e;
  // 次にすることの行に、誤りの起きた場所を 1 つだけ書くために、誤りの記録(stack)の「at 」で始まる 1 つ目の行を使う
  return new Trouble(2, `${name} が、想定していない誤りで止まった(${String((e && e.message) || e).split("\n")[0]})。`, "理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。", /\n\s+at /.test(String(e && e.stack)) ? [`誤りの場所: ${e.stack.split("\n").find((l) => /^\s+at /.test(l)).trim()}`] : []);
}

// 投げられたままの誤りも、2 行の表示で止める。import しただけのプロセスの動きを変えないため、直接実行したときだけ呼ぶ
function onUnexpected(name) {
  process.on("uncaughtException", (e) => { const t = failure(e, name); stop(t.code, t.reason, t.next, t.lines); });
}

// JSON を読む。読めない、JSON でない、のどちらかを、理由の行で分ける
function parseJson(file, { code = 2, next = AGAIN } = {}) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) {
    if (e.code === "ENOENT") throw new Trouble(code, `${file} がない。`, next);
    throw new Trouble(code, `${file} を読めない(${e.code})。`, `${file} の権限と、ファイルであることを確かめてから、もう一度返事をする。`);
  }
  try { return JSON.parse(text); } catch (e) { throw new Trouble(code, `${file} を JSON として読めない(${e.message.split("\n")[0]})。`, next); }
}

// 形の外れの行の配列を返す(合うときは空)。前提ツールがなく確かめられないときは、外れと分けて誤りを投げる
function misfits(file, schema) {
  const r = V.shape(`${schema}.schema.json`, file);
  if (r.code === 0) return [];
  if (r.code === 2) throw new Trouble(2, `${file} の形の確かめを実行できない。`, TOOLS_NEXT, r.lines);
  // if と then を持つ形では、Ajv が、欄の外れの行のほかに「must match "then" schema」の行も出す。直す場所を指さないので除く。同じ欄の外れは、1 行だけを残す
  const lines = [...new Set(r.lines.filter((l) => !/must match "(?:then|else)" schema/.test(l)))];
  return lines.length ? lines : r.lines;
}

function mustFit(file, schema, { code = 2, next = AGAIN } = {}) {
  const lines = misfits(file, schema);
  if (lines.length) throw new Trouble(code, `${file} の中身が、形のファイル ${schema}.schema.json に合わない(${lines.length} 件。${lines[0]})。`, next, lines);
}

function readChecked(file, schema, options) {
  const value = parseJson(file, options);
  mustFit(file, schema, options);
  return value;
}

// 中身が今と同じときは、書かずに false を返す。書いたときは、読み直して、書くはずだった中身と同じかを確かめ、true を返す。io は、テストが差し替える
function writeBytes(file, body, io = fs) {
  const want = Buffer.from(body);
  let now = null;
  try { now = io.readFileSync(file); } catch { now = null; }
  if (now !== null && want.equals(now)) return false;
  try { io.writeFileSync(file, want); } catch (e) {
    throw new Trouble(2, `${file} を書けない(${e.code || e.message})。`, `${path.dirname(file)} に書けるかと、ファイルの権限を確かめてから、もう一度返事をする。`);
  }
  let got = null;
  try { got = io.readFileSync(file); } catch { got = null; }
  if (got === null || !want.equals(got)) throw new Trouble(2, `${file} に書いた中身が、書くはずだった中身と違う。`, `ほかのプログラムが ${file} を書き換えていないかと、ディスクの空きを確かめ、${file} の中身を見てから、もう一度返事をする。`);
  return true;
}

// JSON を書き、書いた直後に形を確かめる
function writeChecked(file, value, schema, options) {
  const wrote = writeBytes(file, `${JSON.stringify(value, null, 2)}\n`);
  mustFit(file, schema, options);
  return wrote;
}

module.exports = { Trouble, stop, failure, onUnexpected, parseJson, misfits, mustFit, readChecked, writeBytes, writeChecked, TOOLS_NEXT };
