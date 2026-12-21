#!/usr/bin/env node
// 目的: 直しの案の JSON の skip_rows の件を、指摘の一覧の指紋と場所と引用つきで、直さないと決めた箇所の一覧の JSON に追加する。前の回の件は残し、指紋と規則が同じ件は追加しない。書く前に、共通の確かめ(形、番号が一覧と DESIGN.md にあること、引用が画面のファイルのその行にあること)を行う(step 3-8)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json の folder と project と skip_rows、直しの案の folder の直す対象の SARIF の指摘の一覧、<project>/ui-check-results/直さないと決めた箇所の一覧.json(あるとき)、SARIF の DESIGN.md のパスのファイルと、場所が指す画面のファイル
// 書くもの: 追加する件が 1 件以上で、確かめに合ったときだけ、<project>/ui-check-results/直さないと決めた箇所の一覧.json(フォルダがなければ作る。前の件を残し、追加する件を末尾に置く)。確かめのための候補を <一時フォルダのパス>/直さないと決めた箇所の一覧.json と <一時フォルダのパス>/追加する件.json に書く。標準出力に「書いた: <パス>」か「書かなかった: 追加する件が 0 件」の 1 行。終了コード 1 と 2 のときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いたか、追加する件が 0 件。1 は既にある一覧か追加する件が形かつながりの確かめに外れたか、一覧を書けない。2 は呼び出しの誤りか、直しの案の JSON か指摘の一覧を読めない
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findTarget, readSarif, today } = require('./sarif-findings.js');
const V = require('./verify-data.js');

const stop = (code, reason, next, lines = []) => { for (const l of lines) console.error(l); console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'append-skip-list.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/append-skip-list.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const tmp = argv[0];
const planPath = path.join(tmp, '直しの案.json');
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
if (typeof plan?.project !== 'string' || plan.project === '' || typeof plan?.folder !== 'string' || plan.folder === '' || !Array.isArray(plan.skip_rows)) stop(2, `${planPath} が folder と project と skip_rows を持たない。`, 'step 3-2 から、もう一度返事をする。');

const listPath = findTarget(path.resolve(plan.folder));
const sarif = readSarif(listPath);
if (sarif === null) stop(2, `指摘の一覧 ${listPath} を読めないか、JSON として読めない。`, 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度返事をする。');
const results = new Map(sarif.runs[0].results.map((r) => [r.properties.number, r]));

const target = path.join(plan.project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
let list = { 記録: [], 場所の決まらない記録: [] };
if (fs.existsSync(target)) {
  // 読む直前に、共通の確かめ(形)で確かめる
  const shaped = V.shape('直さないと決めた箇所の一覧.schema.json', target);
  if (shaped.code !== 0) stop(1, `${target} が、直さないと決めた箇所の一覧の形に合わない。`, `標準エラーの外れの行を確かめ、${target} を直すか、前の形の一覧なら別の名前に退避してから、もう一度返事をする。`, shaped.lines);
  list = JSON.parse(fs.readFileSync(target, 'utf8'));
}
// 同じ件は、指紋と規則が同じ件とする(指紋は、ファイルと空白をそろえた引用から作る。規則は入れない)
const key = (r) => `${r['指紋']}\n${r['規則']}`;
const seen = new Set([...list['記録'], ...list['場所の決まらない記録']].map(key));
const day = today();
const addedPlace = [];
const addedNoPlace = [];
for (const row of plan.skip_rows) {
  const res = results.get(row.number);
  if (!res) stop(2, `直しの案の skip_rows の番号 ${row.number} が、指摘の一覧 ${listPath} にない。`, 'step 3-2 から、もう一度返事をする。');
  // 指紋は、指摘の一覧の指紋をそのまま写す(このスキルで作り直さない)
  const item = { 指摘の番号: row.number, 規則: row.rule, 理由: row.reason, 指紋: res.partialFingerprints['fileQuote/v1'], 決めた日: day };
  if (seen.has(key(item))) continue;
  seen.add(key(item));
  const loc = Array.isArray(res.locations) && res.locations[0] ? res.locations[0].physicalLocation : null;
  const screen = res.properties['画面'];
  if (loc && Number.isInteger(loc.region.startLine)) {
    addedPlace.push({ 指摘の番号: item.指摘の番号, 引用: loc.region.snippet.text, 規則: item.規則, 理由: item.理由, 指紋: item.指紋, 決めた日: item.決めた日, ファイル: loc.artifactLocation.uri, 行: loc.region.startLine });
  } else {
    // 画面の指摘でファイルか行が決まらないものは、「場所の決まらない記録」に置く。引用は、指紋を作ったときの引用(ファイルがあればその引用、なければ「<URL> の <写真の中の場所か部品のセレクタ>」)とする
    const quote = loc ? loc.region.snippet.text : `${screen.url} の ${screen.photo_area || screen.selector || '場所なし'}`;
    const o = { 指摘の番号: item.指摘の番号, 引用: quote, 規則: item.規則, 理由: item.理由, 指紋: item.指紋, 決めた日: item.決めた日 };
    if (loc) o['ファイル'] = loc.artifactLocation.uri;
    addedNoPlace.push(o);
  }
}
if (addedPlace.length + addedNoPlace.length === 0) { console.log('書かなかった: 追加する件が 0 件'); process.exit(0); }

// 書く前に、共通の確かめを行う。追加する件だけを、番号と引用のつながりの確かめにかける(前の回の件は、今の回の一覧にない番号を指すことがあるため)
const merged = { 記録: [...list['記録'], ...addedPlace], 場所の決まらない記録: [...list['場所の決まらない記録'], ...addedNoPlace] };
const mergedPath = path.join(tmp, '直さないと決めた箇所の一覧.json');
const addedPath = path.join(tmp, '追加する件.json');
try {
  fs.writeFileSync(mergedPath, JSON.stringify(merged, null, 2) + '\n');
  fs.writeFileSync(addedPath, JSON.stringify(V.splitSkipForLinks({ 記録: addedPlace, 場所の決まらない記録: addedNoPlace })) + '\n');
} catch { stop(1, `${tmp} に確かめの候補を書けない。`, '一時フォルダに書けるかを確かめてから、もう一度返事をする。'); }
const problems = [];
const shaped = V.shape('直さないと決めた箇所の一覧.schema.json', mergedPath);
problems.push(...shaped.lines);
const design = V.designPath(sarif, plan.project);
if (design === null || !fs.existsSync(design)) problems.push(`/: DESIGN.md(${design ?? '指摘の一覧の DESIGN.md のパス'})がない。直し方: プロジェクトのフォルダを確かめる`);
else {
  const linked = V.withBase({ project: plan.project, design, list: listPath }, (base) => V.links('直さないと決めた箇所の一覧.つながり.json', addedPath, base));
  problems.push(...linked.lines);
}
problems.push(...V.skipQuotes({ 記録: addedPlace }, plan.project));
if (problems.length) stop(1, `追加する件が、直さないと決めた箇所の一覧の形かつながりの確かめに外れた(${problems.length} 件)。`, '標準エラーの外れの行を確かめ、プロジェクトのフォルダと指摘の一覧が合うかを確かめてから、もう一度返事をする。', problems);
try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, JSON.stringify(merged, null, 2) + '\n'); } catch { stop(1, `${target} を書けない。`, 'フォルダの権限を確かめてから、もう一度返事をする。'); }
console.log(`書いた: ${target}`);
