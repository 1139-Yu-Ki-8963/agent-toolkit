#!/usr/bin/env node
// 目的: SARIF 2.1.0 の指摘の一覧(指摘の一覧.json か調べ直しの結果.json)から、直す対象の一覧を決め(指摘 1 件ごとの旧欄は 決まり/まとめ.sql/指摘の旧欄.sql が作る)、番号と指摘の識別コードと規則を持つ件が一覧の同じ 1 件の指摘を指すかを確かめる部品(ほかのスクリプトが読む)。指摘の識別コードは、作り方ごとの名前(fileQuote/v1、screenPlace/v1、fileLine/v1)のどれか 1 つを持つ。識別コードと規則が同じ指摘が一覧に 2 件以上あるときは、番号がその中の 1 件と同じときだけ、その指摘とする
// 引数: なし(require で読む。findTarget(folder)、listVersion(buf)、readSarif(path)、fingerprintIn(結果 1 件)、fingerprintHash(指紋)、identitiesOf(sarif)、identityLinks({欄: 件の配列}, 一覧のパス)、fixedLinks(直した行の記録)、linkLines(つながりの一覧の名前, 値, {先のファイルの名前: パス}, 基準フォルダ)、designPath(sarif, project)、quoteLines(値, 基準フォルダ, 定数)、sarifQuotes(sarif, project)、today() を出す)。事実 は、決まり/まとめ.sql/写真の記録.sql の事実
// 読むもの: 引数の指摘の一覧(readSarif)と、指摘の一覧のフォルダの直下のフォルダの名前(findTarget)
// 書くもの: なし
// 終了コード: 0(直接実行したときは、何もせずに終わる)
const スキル = require('./スキル.js');
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
require('./スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { checkLinks, judgeSync, runShape, 字を替える } = require("./shared/確かめる.mjs");

// 回の数は、名前「調べ直し-<回>」の数で比べる(文字の順では 調べ直し-10 が 調べ直し-9 より前になるため)。回の数が最も大きいフォルダに 調べ直しの結果.json があればそのパス、なければ 指摘の一覧.json のパスを返す
function findTarget(folder) {
  let entries = [];
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { entries = []; }
  // 名前から回の数を取り出し、大きい順に並べて、先頭を最も新しい回にする
  const rounds = entries.filter((e) => e.isDirectory()).map((e) => /^調べ直し-(\d+)$/.exec(e.name)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
  const latest = rounds.length ? path.join(folder, rounds[0][0], "調べ直しの結果.json") : null;
  return latest && fs.existsSync(latest) ? latest : path.join(folder, "指摘の一覧.json");
}

// 一覧の JSON のバイトから、一覧の版(sha256 の 16 進 64 桁)を出す
const listVersion = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

// 今日の日付を、ローカルの日付の YYYY-MM-DD で返す
function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// SARIF の JSON を読む。読めないときは null
function readSarif(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

// 指紋の名前は、作り方で分かれる(ファイルと引用、URL と写真の中の場所かセレクタ、ファイルと行)。checking-ui-against-design-md の list-sarif.mjs と同じ並びにする
const FINGERPRINT_NAMES = ["fileQuote/v1", "screenPlace/v1", "fileLine/v1"];

// 指紋の、名前のあとの 32 桁。前の版の一覧と記録は、どの作り方の指紋も fileQuote/v1 の名前で持つので、前の記録と比べるときは、この部分だけを比べる
const fingerprintHash = (fp) => String(fp).slice(String(fp).lastIndexOf(":") + 1);

// SARIF の結果 1 件の指紋
const fingerprintIn = (res) => FINGERPRINT_NAMES.map((n) => (res.partialFingerprints || {})[n]).find((v) => v !== undefined);

// 一覧の指摘ごとの、番号と指紋と規則。承認と直した行が、別のファイルの指摘を指すときの識別に使う
const identitiesOf = (sarif) => sarif.runs[0].results.map((r) => ({ number: r.properties.number, fingerprint: fingerprintIn(r), ruleId: r.ruleId }));

// 件が、一覧の同じ 1 件の指摘を番号と指紋と規則で指すかを、決まり/まとめ.sql/指摘の識別.sql で確かめる。終了コード(0、1、一覧を読めないときは 2)と外れの行を返す
const identityRules = (inputs) => judgeSync({ rules: path.join(スキル.dir(), 'scripts', '決まり/まとめ.sql/指摘の識別.sql'), inputs });
function identityLinks(value, listPath) {
  let ids;
  // 読めないときの文と終了コードも SQL が決める。パスは SQL を通すと欠ける字があるので、{0} の所に、ここで入れる
  try { ids = identitiesOf(readSarif(listPath)); } catch {
    const [p] = identityRules({ 識別: { 中身: [] }, 件: { 中身: {} }, 読めない: { 中身: true } }).問題;
    return { code: p.終了, lines: [p.場所.replace('{0}', () => String(listPath))] };
  }
  const problems = identityRules({ 識別: { 中身: ids }, 件: { 中身: value } }).問題;
  return { code: problems[0]?.終了 ?? 0, lines: problems.map((p) => p.場所) };
}
// 直した行.json の fixed_numbers を、記録の target の一覧と突き合わせる。どの件を確かめるかは SQL が決め、件の位置を返す
function fixedLinks(rec) {
  const all = rec.fixed_numbers.filter(() => true);
  const named = identityRules({ 識別: { 中身: [] }, 件: { 中身: {} }, 全件: { 中身: all } }).出す物.確かめる位置.map((i) => all[i]);
  return named.length ? identityLinks({ fixed_numbers: named }, rec.target) : { code: 0, lines: [] };
}
// つながりの一覧(references/<名前>.つながり.json)で、値の番号と引用を確かめ、外れの行を返す。先のファイルは、at が決める絶対パスから読む
function linkLines(name, value, at, base) {
  const list = JSON.parse(fs.readFileSync(スキル.part(path.join(スキル.dir(), "references", `${name}.つながり.json`)), "utf8")).つながり;
  return checkLinks({ つながり: list.map((l) => (at[l.先のファイル] ? { ...l, 先のファイル: at[l.先のファイル] } : l)) }, value, base).map((l) => Object.entries(at).reduce((s, [n, p]) => s.split(p).join(n), l));
}
// SARIF の DESIGN.md のパスを、絶対パスにする(相対パスは、プロジェクトのフォルダからのパス)
function designPath(sarif, project) {
  const p = sarif?.runs?.[0]?.properties?.["DESIGN.md のパス"];
  return typeof p !== "string" || p === "" ? null : path.isAbsolute(p) ? p : path.join(project, p);
}
// 引用がファイルの行にあるかの合否は shared/まとめ.sql/引用.sql が決める
const quoteLines = (value, base, 定数) => judgeSync({ rules: path.join(スキル.dir(), 'scripts', 'shared', 'まとめ.sql/引用.sql'), base: path.resolve(base), inputs: { 中身: { 中身: value }, 定数: { 中身: 定数 } } }).問題.map((p) => p.場所);
const sarifQuotes = (sarif, project) => quoteLines(sarif, project, { 種類: "sarif" });

// 決まり/まとめ.sql/写真の記録.sql の事実(node ../共通/scripts/shared/書き出す.mjs の --事実)。形を確かめて読んだ JSON、指摘の画面のパス、指摘の一覧が持つ画面の利用者、後-<番号> の最も大きい番号を返す。合否は決まりが決める
function 事実({ 動作, 一時, 証跡, 中止 }) {
  if (!一時 || !["前の依頼", "前の結果", "後の依頼", "後の結果"].includes(動作)) return {};
  // 読めるか、形に合うかで止めるときの文は、決まり/まとめ.sql/写真の記録の読み.sql が決める。NUL と片方だけのサロゲートは、SQL を通すと欠けるので、私用領域の字に替えて渡し、戻す
  const stopOf = (材料) => {
    const { 替える, 戻す: undo } = 字を替える(材料);
    const sent = 替える(材料);
    const [p] = judgeSync({ rules: path.join(__dirname, "決まり/まとめ.sql/写真の記録の読み.sql"), inputs: { 材料: { 中身: sent } } }).問題;
    return p && [undo(p.理由), undo(p.直し方), p.終了];
  };
  const halt = (材料) => { const stop = stopOf(材料); if (stop) throw { 止める: stop }; };
  const read = (folder, name, form) => {
    const file = path.join(folder, name);
    let text, value;
    try { text = fs.readFileSync(file, "utf8"); } catch (e) { halt({ 道: file, コード: String(e.code) }); }
    try { value = JSON.parse(text); } catch (e) { halt({ 道: file, 誤り: e.message }); }
    halt({ 道: file, 形: form, 外れ: runShape(path.join(スキル.dir(), "references", `${form}.schema.json`), file) });
    return value;
  };
  try {
    const out = {};
    const list = 動作 === "前の依頼" ? null : read(一時, "写真の一覧.json", "写真の一覧");
    if (list) out.一覧 = list;
    if (list && !list.確かめる) return out;
    const plan = () => read(一時, "直しの案.json", "直しの案");
    if (動作 === "前の依頼") {
      out.案 = plan();
      const target = fs.existsSync(out.案.folder) ? findTarget(out.案.folder) : null;
      let rows = null;
      // 一覧を読めないときに何件とするかは、決まり/まとめ.sql/写真の記録の読み.sql が決める
      if (target) try { rows = JSON.parse(fs.readFileSync(target, "utf8"))?.runs?.[0]?.properties?.画面の利用者; } catch (e) {
        rows = judgeSync({ rules: path.join(__dirname, "決まり/まとめ.sql/写真の記録の読み.sql"), inputs: { 材料: { 中身: { 利用者の誤り: e.message, 有無: fs.existsSync(target) } } } }).出す物.利用者;
      }
      out.利用者 = Array.isArray(rows) ? rows : [];
    }
    if (動作 === "前の結果" && 中止 === undefined && 証跡) out.前の記録 = read(証跡, "前の記録.json", "記録の前の記録");
    if (動作 === "後の依頼") {
      out.案 = plan();
      // 古い一覧の url は、http で始まる URL を持つ
      out.指摘 = read(一時, "選んだ指摘の中身.json", "選んだ指摘の中身").map((x) => ({ number: x.number, path: /^https?:/.test(x.url ?? "") ? new URL(x.url).pathname : x.url ?? null }));
    }
    if (動作 === "後の依頼" || 動作 === "後の結果") out.最新 = Math.max(0, ...fs.readdirSync(list.証跡のフォルダ).map((n) => Number(/^後-(\d+)$/.exec(n)?.[1] ?? 0)));
    if (動作 === "後の結果" && 中止 === undefined && out.最新 > list.頼む前の後の番号) {
      out.結果 = read(path.join(list.証跡のフォルダ, `後-${out.最新}`), "結果.json", "記録の結果");
      out.案 = plan();
    }
    return out;
  } catch (e) {
    return { 止める: e?.止める ?? stopOf({ 想定外: String((e && e.message) || e) }) };
  }
}

module.exports = { 事実, findTarget, listVersion, readSarif, fingerprintIn, fingerprintHash, identitiesOf, identityLinks, fixedLinks, linkLines, designPath, quoteLines, sarifQuotes, today };
