#!/usr/bin/env node
// 目的: 検査の素のキーから、仕様のトレーサビリティと今の記載の文を引いて、指摘の引用(今の文書にある記載は、文書のその行の文字。消えた記載は、仕様のトレーサビリティの中身)と指紋(文書と引用から作る fileQuote/v1)と前の回と比べた状態を付け、検査の結果.json、検査の指摘.sarif.json、検査の報告.html を、出力先の下の新しい日時のフォルダに直接書く。同じパスに中身の違うファイルがあるときは、書かずに上書きするパスを出す
// 引数: "<一時フォルダのパス>" "<出力先のフォルダ>" "<検査の日時>" [--上書き]
// 読むもの: <一時フォルダのパス>/検査の素.json と 今の記載.json、検査の素が指す仕様のトレーサビリティのフォルダの 記載の一覧.json と 文書の読み方の設定.json と設計の文書、出力先の下の前の回の 検査の指摘.sarif.json(いちばん新しい日時のフォルダ)、../assets/skill-output.css、../assets/skill-output-theme.js
// 書くもの: <出力先のフォルダ>/<検査の日時>/検査の結果.json、検査の指摘.sarif.json、検査の報告.html(中身が同じファイルは書かない。前の回のフォルダは書き換えない)。<一時フォルダのパス>/今の指摘.sarif.json
// 終了コード: 0 は書いた(合否が不合格でも 0)。1 は入力の JSON が形に合わない。2 は引数の誤り。3 は中身の違うファイルがあり、上書きするパスの一覧を標準出力に出した
import fs from 'node:fs';
import path from 'node:path';
import { compare, fileQuote } from './fingerprint.mjs';
import { fail, readJson, shapeCheck, esc, KINDS, DATED, SKILL_DIR } from './ledger-common.mjs';

const args = process.argv.slice(2);
const overwrite = args.includes('--上書き');
const [tmp, outRoot, stamp] = args.filter((a) => a !== '--上書き');
if (!tmp || !outRoot || !DATED.test(stamp ?? '') || args.length < 3) fail('引数が足りないか、検査の日時の形が違う', 'node scripts/write-results.mjs "<一時フォルダのパス>" "<出力先のフォルダ>" "<検査の日時 YYYY-MM-DD-HHMMSS>" の形で実行する', 2);
const raw = readJson(path.join(tmp, '検査の素.json'));
const current = readJson(path.join(tmp, '今の記載.json'));
const ledger = readJson(path.join(raw.仕様のトレーサビリティのフォルダ, '記載の一覧.json'));
const config = readJson(path.join(raw.仕様のトレーサビリティのフォルダ, '文書の読み方の設定.json'));
const nowMap = new Map(current.記載.map((e) => [e.キー, e]));
const oldMap = new Map(ledger.記載.map((e) => [e.キー, e]));
// 記載の文は、今の記載か仕様のトレーサビリティの 1 か所から、キーで引く
const textOf = (key) => (nowMap.get(key) ?? oldMap.get(key)).中身;
// 引用は、今の文書にある記載では、文書のその行の文字(前後の空白を除く)、消えた記載では、仕様のトレーサビリティの中身とする
const sourceLine = (f) => {
  try { return fs.readFileSync(path.resolve(config.基準のフォルダ, f.文書), 'utf8').split(/\r?\n/)[f.行 - 1].trim() || null; } catch { return null; }
};
// 並びと識別と番号は、検査の素が持つ。指紋は、文書と引用だけから作る(同じ記載に 2 つ以上の指摘があるときの区別は識別が持つ)
const sorted = raw.指摘.map((f) => {
  const live = nowMap.has(f.キー);
  const 引用 = (live ? sourceLine(f) : null) ?? textOf(f.キー);
  return { ...f, 引用, 今の文書にある: live && sourceLine(f) !== null, 指紋: fileQuote(f.文書, 引用) };
});
const fpOf = (f) => f.指紋;
const sarif = (states) => ({
  version: '2.1.0',
  runs: [{
    tool: { driver: { name: 'reconciling-specification-layers' } },
    results: sorted.map((f) => ({
      ruleId: f.種類,
      level: 'error',
      message: { text: `${f.種類}: ${f.工程}の記載 ${f.キー}${f.相手のキー ? `(相手: ${f.相手のキー})` : ''}` },
      locations: [{ physicalLocation: { artifactLocation: { uri: f.文書 }, region: { startLine: f.行 } } }],
      partialFingerprints: { 'fileQuote/v1': fpOf(f) },
      properties: { 前の回と比べた状態: states.get(fpOf(f)) ?? '新しく出た' },
    })),
  }],
});
// 前の回: 出力先の下の日時のフォルダのうち、今回より前で、検査の指摘.sarif.json を持つ、いちばん新しいもの
const prevName = fs.existsSync(outRoot)
  ? fs.readdirSync(outRoot).filter((n) => DATED.test(n) && n < stamp && fs.existsSync(path.join(outRoot, n, '検査の指摘.sarif.json'))).sort().pop() ?? null
  : null;
const states = new Map();
let gone = [];
if (prevName) {
  const curPath = path.join(tmp, '今の指摘.sarif.json');
  fs.writeFileSync(curPath, JSON.stringify(sarif(new Map())));
  // 前の回の SARIF と今の回の SARIF を読む直前に、形のファイルで確かめる
  shapeCheck('検査の指摘.sarif', curPath);
  shapeCheck('検査の指摘.sarif', path.join(outRoot, prevName, '検査の指摘.sarif.json'));
  const c = compare(path.join(outRoot, prevName, '検査の指摘.sarif.json'), curPath);
  for (const f of c.指摘) { if (f.状態 === 'なくなった') gone.push(f.指紋); else states.set(f.指紋, f.状態); }
}
const HEAD = '変わったかもしれない見出し';
const total = KINDS.reduce((n, k) => n + raw.件数[k], 0);
const iso = `${stamp.slice(0, 10)}T${stamp.slice(11, 13)}:${stamp.slice(13, 15)}:${stamp.slice(15, 17)}`;
const result = {
  版: '1',
  仕様のトレーサビリティのフォルダ: raw.仕様のトレーサビリティのフォルダ,
  検査した日時: iso,
  合否: total === 0 ? '合格' : '不合格',
  件数: raw.件数,
  指摘: sorted.map((f) => ({ 識別: f.識別, 番号: f.番号, 指紋: fpOf(f), 種類: f.種類, 工程: f.工程, キー: f.キー, 相手のキー: f.相手のキー, 文書: f.文書, 行: f.行, 引用: f.引用, 今の文書にある: f.今の文書にある, 前の回と比べた状態: states.get(fpOf(f)) ?? '新しく出た', ...(f.種類 === '変わったかもしれない' ? { つながっていた相手のキー: f.つながっていた相手のキー } : {}), ...(f.種類 === HEAD ? { 見出しの道筋: f.見出しの道筋, 古いキー: f.古いキー, 新しいキー: f.新しいキー, つながっていた相手のキー: f.つながっていた相手のキー } : {}) })),
  工程の間のつながりの表: raw.工程の間のつながりの表,
  影響の範囲: raw.影響の範囲,
  承認済みの下流なし: raw.承認済みの下流なし,
  承認済みの上流なし: raw.承認済みの上流なし,
  前の回との違い: { 前の回の検査: prevName, なくなった指紋: gone.sort() },
};

const css = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'skill-output.css'), 'utf8').trimEnd();
const js = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'skill-output-theme.js'), 'utf8').trimEnd();
const cell = (v) => `<td>${esc(v)}</td>`;
const rows = (header, body) => `<table class="so-table"><thead><tr>${header.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody></table>`;
const none = '<p class="so-sub">なし</p>';
const keyList = (v) => (v.length ? v.join('、') : 'なし');
const section = (title, inner) => `<section class="so-card"><h2>${esc(title)}</h2>${inner}</section>`;
const diffRows = (list) => (list.length ? rows(['キー', '工程', '文書と行', '記載の文'], list.map((r) => [r.キー, r.工程, `${r.文書}:${r.行}`, textOf(r.キー)])) : none);
const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>仕様のトレーサビリティの検査の報告</title>
<style>
${css}
* { box-sizing: border-box; }
body { padding:var(--so-space-lg); }
main { max-width:1100px; margin:0 auto; width:100%; }
h1 { margin:0 0 var(--so-space-sm); }
.so-card { margin:0 0 var(--so-space-lg); overflow-x:auto; }
h2 { margin:0 0 var(--so-space-sm); }
td, th { overflow-wrap:anywhere; vertical-align:top; }
</style>
<script>
${js}
</script>
</head>
<body>
<main>
<h1>仕様のトレーサビリティの検査の報告</h1>
<p class="so-sub">検査した日時: ${esc(iso)}。仕様のトレーサビリティのフォルダ: ${esc(raw.仕様のトレーサビリティのフォルダ)}。前の回の検査: ${esc(prevName ?? 'なし')}。</p>
${section('合否', `<p><span class="so-tag ${total === 0 ? 'so-tag-ok' : 'so-tag-fix'}">${result.合否}</span> ${KINDS.join('、')}の合計が ${total} 件です。</p>${rows(['指摘の種類', '件数'], KINDS.map((k) => [k, `${raw.件数[k]} 件`]))}`)}
${section('工程の間のつながりの表', raw.工程の間のつながりの表.length ? rows(['要件のキー', '文書と行', '基本設計のキー', '詳細設計のキー', '届いた先'], raw.工程の間のつながりの表.map((r) => [r.要件のキー, `${r.文書}:${r.行}`, keyList(r.基本設計のキー), keyList(r.詳細設計のキー), r.届いた先])) : none)}
${KINDS.map((k) => section(`${k}(${raw.件数[k]} 件)`, sorted.some((f) => f.種類 === k) ? (k === HEAD ? rows(['番号', '工程', '文書と見出しの道筋', '古いキー', '新しいキー', 'つながっていた相手のキー', '前の回と比べた状態'], result.指摘.filter((f) => f.種類 === k).map((f) => [f.番号, f.工程, `${f.文書} > ${f.見出しの道筋}`, keyList(f.古いキー), keyList(f.新しいキー), keyList(f.つながっていた相手のキー), f.前の回と比べた状態])) : rows(['番号', '工程', 'キー', '相手のキー', '文書と行', '記載の文', '前の回と比べた状態'], result.指摘.filter((f) => f.種類 === k).map((f) => [f.番号, f.工程, f.キー, `${f.相手のキー ?? 'なし'}${f.つながっていた相手のキー?.length ? `(つながっていた相手: ${f.つながっていた相手のキー.join('、')})` : ''}`, `${f.文書}:${f.行}`, textOf(f.キー), f.前の回と比べた状態]))) : none)).join('\n')}
${section('影響の範囲', raw.影響の範囲.length ? rows(['ずれた記載か、変わったかもしれない記載の古いキー', '工程', '下流へたどれる記載のキー'], raw.影響の範囲.map((r) => [r.もとのキー, r.工程, keyList(r.下流のキー)])) : none)}
${section('承認済みの下流なし', `<p>${esc(keyList(raw.承認済みの下流なし))}</p>`)}
${section('承認済みの上流なし', `<p>${esc(keyList(raw.承認済みの上流なし))}</p>`)}
${section('前の回との違い', `<p>前の回の検査: ${esc(prevName ?? 'なし')}。今回の指摘のうち、新しく出た ${result.指摘.filter((f) => f.前の回と比べた状態 === '新しく出た').length} 件、変わらない ${result.指摘.filter((f) => f.前の回と比べた状態 === '変わらない').length} 件、変わった ${result.指摘.filter((f) => f.前の回と比べた状態 === '変わった').length} 件。前の回にあって今回なくなった指摘は ${gone.length} 件です。</p>`)}
${section('仕様のトレーサビリティとの違い(新しく出た記載)', diffRows(raw.仕様のトレーサビリティとの違い.新しく出た))}
${section('仕様のトレーサビリティとの違い(なくなった記載)', diffRows(raw.仕様のトレーサビリティとの違い.なくなった))}
${section('仕様のトレーサビリティとの違い(変わった記載)', diffRows(raw.仕様のトレーサビリティとの違い.変わった))}
${section('読めなかった資料と消えた文書', raw.読めなかった資料.length + raw.消えた文書.length ? rows(['パス', '理由'], [...raw.読めなかった資料.map((r) => [r.パス, r.理由]), ...raw.消えた文書.map((p) => [p, '文書がなくなった'])]) : none)}
</main>
</body>
</html>
`;

const dir = path.join(outRoot, stamp);
const files = new Map([
  ['検査の結果.json', JSON.stringify(result, null, 2) + '\n'],
  ['検査の指摘.sarif.json', JSON.stringify(sarif(states), null, 2) + '\n'],
  ['検査の報告.html', html],
]);
const differs = [];
for (const [name, text] of files) {
  const p = path.join(dir, name);
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') !== text) differs.push(p);
}
if (differs.length && !overwrite) {
  process.stdout.write(JSON.stringify({ 上書きするパスの一覧: differs }) + '\n');
  process.exit(3);
}
fs.mkdirSync(dir, { recursive: true });
let changed = 0;
for (const [name, text] of files) {
  const p = path.join(dir, name);
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === text) continue;
  fs.writeFileSync(p, text);
  changed++;
}
shapeCheck('検査の結果', path.join(dir, '検査の結果.json'));
shapeCheck('検査の指摘.sarif', path.join(dir, '検査の指摘.sarif.json'));
process.stdout.write(JSON.stringify({ 結果のフォルダ: dir, 合否: result.合否, 変更なし: changed === 0 }) + '\n');

