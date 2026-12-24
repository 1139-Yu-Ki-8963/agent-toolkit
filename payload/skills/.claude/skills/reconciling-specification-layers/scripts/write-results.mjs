#!/usr/bin/env node
// 目的: spec.db の今の回から、spec.sql(spec.db の .dump と同じ文字)、仕様管理票.html、検査の指摘.sarif.json を、仕様管理のフォルダに直接書く。仕様管理票は、今の文書と比べた疎通の記号を decide-marks.mjs の固定の SQL で決めて組み立て、検査の指摘は SARIF 2.1.0 の形で、抜けとずれの 1 件につき results の 1 件(抜けとずれが 0 件のときは results が空の 1 ファイル)を書き、results の properties の欄「番号」に、人が読む通し番号 F001 から(check-layers.mjs が付ける)を持つ。指紋は partialFingerprints の fileQuote/v1(ファイルと空白をそろえた引用)と fileQuoteTarget/v1(指す欄かつながりを足したもの)に持ち、前の回との状態は baselineState に持つ(前の回にない指摘は new、前の回と同じ欄かつながりを指し、引用か規則か文が違う指摘は updated、どれも同じ指摘は unchanged、前の回にあり今の回にない指摘は absent で、前の回の記録の中身を results の最後に足す)。同じ引用の文は、results の最初の 1 件だけが snippet に持ち、ほかの結果は、その番号を properties の欄「引用の番号」に持つ。書く前に、3 つのファイルの今の中身と書く中身を比べ、中身が同じファイルは書かず、中身が違うファイルがあって --overwrite がないときは、何も書かずに終了コード 4 で終わる。日時と乱数を書かないので、同じ spec.db なら同じ中身になる
// 引数: "<仕様管理のフォルダ>" [--overwrite]
// 読むもの: <仕様管理のフォルダ>/spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json(あるときだけ)、../assets/ledger-template.html、../assets/skill-output.css、../assets/skill-output-theme.js、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <仕様管理のフォルダ>/spec.sql、仕様管理票.html、検査の指摘.sarif.json(中身が違うか、ないものだけ)。環境変数 TMPDIR の下に、回の検査の記録と、「同じ仕様か」の問い合わせの中身の形を確かめる一時のファイルを作り、終わる前に消す。標準出力に JSON({"書いたファイルの一覧", "変更なしのパスの一覧"})。終了コード 4 のときは、上書きするパスを標準出力に 1 行ずつ出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。3 は 3 つとも中身が同じで書かなかった。4 は中身の違うファイルがあり、--overwrite がない。1 は spec.db を読めないか、版がスキルの版と違うか、spec.db に書き出しを決めていない表があるか、spec.db に検査の結果がないか、回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わないか、形を確かめる Ajv を読めないか、書けない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { dumpLedgerSql } from './dump-ledger-sql.mjs';
import { LedgerError, currentRunId, guard, isMain, requireSqlite } from './ledger-db.mjs';
import { renderLedgerHtml } from './render-ledger-html.mjs';
import { QUOTE_KEY, RULES, TARGET_KEY, evaluate, matchPrevious, previousFindings } from './check-layers.mjs';
import { dropCurrentView } from './read-current-entries.mjs';
import { openSpecDb, readRunRecord } from './check-inputs.mjs';

export const TOOL_NAME = 'reconciling-specification-layers';
// 指摘 1 件を SARIF の結果 1 件にする
const toResult = (f, state) => ({
  ruleId: f.rule,
  level: RULES[f.rule]?.level ?? 'note',
  message: { text: f.message },
  locations: f.file ? [{ physicalLocation: { artifactLocation: { uri: f.file }, region: f.line ? { startLine: f.line, ...(f.quote ? { snippet: { text: f.quote } } : {}) } : undefined } }] : [],
  partialFingerprints: { [QUOTE_KEY]: f.fp, [TARGET_KEY]: f.fpTarget },
  baselineState: state,
  // 人が読む通し番号 F001 から
  properties: { 番号: f.番号 },
});
// 同じ引用の文を 1 か所だけに持つために、文を持つ最初の結果を残し、あとの結果からは snippet を除いて、文を持つ結果の番号を欄「引用の番号」に入れる
function shareQuotes(results) {
  const holder = new Map();
  for (const r of results) {
    const region = r.locations[0]?.physicalLocation.region;
    if (!region?.snippet) continue;
    const { text } = region.snippet;
    if (!holder.has(text)) { holder.set(text, r.properties.番号); continue; }
    delete region.snippet;
    r.properties.引用の番号 = holder.get(text);
  }
}
// 検査の指摘(SARIF 2.1.0)を組み立てる。prev は、前の回の指摘の記録(キーは fpTarget。なければ null)。
// 前の回と比べた状態は、check-layers.mjs の matchPrevious の結び付けで決める。前の回にない指摘が new、結び付いた前の回の記録と引用の指紋 fp か規則か文が違う指摘が updated、どれも同じ指摘が unchanged、
// 前の回にあり今の回にない指摘が absent(前の回の記録の中身で、results の最後に足す)
export function buildSarif(findings, prev) {
  const pairs = matchPrevious(findings, prev);
  const results = findings.map((f) => {
    const old = pairs.get(f);
    const changed = old && (old.fp !== f.fp || old.rule !== f.rule || old.message !== f.message);
    return toResult(f, !pairs.has(f) ? 'new' : changed ? 'updated' : 'unchanged');
  });
  if (prev !== null) {
    const matched = new Set(pairs.values());
    // 今の回にない指摘のうち、中身を持つ記録だけを結果にする(指紋だけを持つ古い回の指摘は、規則と引用が分からないので足せない)
    // 同じ spec.db なら同じ並びの SARIF になるように、absent の結果を fpTarget の文字の順に並べる(Map の並びは記録を読んだ順で、回ごとに変わり得る)
    for (const [target, old] of [...prev.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (old && !matched.has(old)) results.push(toResult({ ...old, fpTarget: target }, 'absent'));
    }
  }
  shareQuotes(results);
  const rules = Object.entries(RULES).map(([id, r]) => ({ id, name: id, shortDescription: { text: r.text }, properties: { 種類: r.kind } }));
  return { version: '2.1.0', runs: [{ tool: { driver: { name: TOOL_NAME, rules } }, results }] };
}

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// Windows の区切り(\)を / にそろえて、標準出力のパスの区切りを OS によらず / にする
const posix = (p) => p.split(path.sep).join('/');

function main() {
  requireSqlite();
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');
  const pos = args.filter((a) => a !== '--overwrite');
  if (pos.length !== 1 || args.some((a) => a.startsWith('--') && a !== '--overwrite')) {
    console.error('理由: 書くスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つと、任意の --overwrite の組でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/write-results.mjs" "<仕様管理のフォルダ>" [--overwrite] の形で、もう一度実行する');
    process.exit(2);
  }
  const dir = pos[0];
  const specDb = path.join(dir, 'spec.db');
  const db = openSpecDb(specDb);
  let sql;
  let html;
  let sarif;
  try {
    const runId = currentRunId(db);
    if (runId === null || readRunRecord(db, runId).検査の結果 === undefined) throw new LedgerError(1, `${specDb} に今の回の検査の結果がない(疎通、抜け、ずれを決めていない)`, '疎通、抜け、ずれを決める step を行ってから、もう一度実行する');
    const r = evaluate(db);
    html = renderLedgerHtml(db).html;
    sarif = `${JSON.stringify(buildSarif(r.findings, previousFindings(db, runId)), null, 2)}\n`;
    dropCurrentView(db);
    sql = dumpLedgerSql(db);
  } finally { db.close(); }
  const targets = [['spec.sql', sql], ['仕様管理票.html', html], ['検査の指摘.sarif.json', sarif]].map(([name, text]) => ({ name, text, file: path.join(dir, name) }));
  const over = targets.filter((t) => fs.existsSync(t.file) && read(t.file) !== t.text);
  if (over.length > 0 && !overwrite) {
    console.log(over.map((t) => posix(t.file)).join('\n'));
    process.exit(4);
  }
  const wrote = [];
  const unchanged = [];
  for (const t of targets) {
    if (read(t.file) === t.text) { unchanged.push(posix(t.file)); continue; }
    try { fs.writeFileSync(t.file, t.text); } catch (e) { throw new LedgerError(1, `${posix(t.file)} を書けない(${String(e.message).split('\n')[0]})`, '書くフォルダの権限と空き容量を確かめてから、もう一度実行する'); }
    wrote.push(posix(t.file));
  }
  console.log(JSON.stringify({ 書いたファイルの一覧: wrote, 変更なしのパスの一覧: unchanged }));
  process.exit(wrote.length === 0 ? 3 : 0);
}
if (isMain(import.meta.url)) guard(main);
