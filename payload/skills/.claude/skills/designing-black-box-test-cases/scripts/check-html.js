#!/usr/bin/env node
// 目的: render-html.js が書いたテスト仕様書の HTML が、元のテストケースの JSON と件数と並びで合い、リンクの先があり、幅 375px と 1280px で横にはみ出さないかを確かめる。
// 引数: <テストケースの JSON のパス> <HTML のパス> [--screens <画像を書くフォルダ>]
// 読むもの: 引数の JSON と HTML
// 書くもの: --screens を指定したときの画面の画像
// 終了コード: 0 は問題なし。1 は問題あり(標準出力に 1 行 1 件、標準エラーに「理由:」と「ユーザーが次にすること:」の 2 行)。2 は呼び出しの誤り。5 はブラウザを起動できない。6 は時間切れかブラウザの停止。7 は Playwright がない。8 は JSON か HTML を読めないか、形が違う、または画像を書けない
//
// 確かめること
// 1. 概要の画面の集計の箱の件数と割合、絞り込みのボタンの件数付きの表示、一覧の行の数と列の数、モーダルの中身の数が、JSON と同じか
// 2. サイドバーの項目の件数と、各画面の表の行の数が、JSON の節と同じか
// 3. ページ内のリンク(#...)の先があるか
// 4. 見える文(ページとモーダルの innerText)にバッククォートの字がないか
// 5. モーダルの頭が、ID、確かめること、対象、結果の札、実施日、実施者、実施した環境の順に並び、# の URL から直に開けるか
// 6. 幅 375px と 1280px で、サイドバーの項目ごとの画面とモーダルが横にはみ出さず、高さが 20,000px を超えないか
// 7. トップの欄 シナリオのファイル を持つ JSON だけ、一覧に列「シナリオ」(テストケースが欄 業務 を持つときは、業務ごとの塊と、業務の選択と、概要の業務ごとの表も。列「業務」と、見える塊の頭の行は、業務が 2 つ以上のときだけ)と、シナリオで絞り込む選択と、上の帯のテストベースの文とシナリオの HTML を開くリンクがあり、選択が行を絞るか。シナリオのファイルを持たない JSON は、この 3 つを持たないか。どちらも、サイドバーに単体・結合・総合の切り替えがないか
// 8. 幅 1280px で、見えている表の見出しのセルと、一覧の種類の印が 1 行に収まるか。描くスクリプトが決まった文を書く所(サイドバーの頭、上の帯、範囲の枠、概要、記録、読み方の画面)の見える文に、流す人向けの語(もう一度流す、回目、前の回、スキルを流し直す、チャットで伝える)がないか
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { validateFile } = require('./check-test-cases-json.js');

const WIDTHS = [375, 1280];
const MAX_HEIGHT = 20000; // 開いたときのままの画面の高さの上限
const STEP_MS = +process.env.CHECK_HTML_STEP_MS || 60000; // 開く、切り替える、測る、撮るの 1 回ごとの時間の上限(テストでは環境変数で小さくする)
const PW_MS = STEP_MS + 5000; // Playwright の上限は、within より後に切れるようにする(止まった画面を、within の文で返すため)
const RESULTS = ['合格', '不合格', '保留', '実行前'];
const BANNED = ['もう一度流す', '回目', '前の回', 'スキルを流し直す', 'チャットで伝える'];
const args = process.argv.slice(2);
if (!(args.length === 2 || (args.length === 4 && args[2] === '--screens'))) {
  process.stderr.write('理由: 引数が、node check-html.js <テストケースの JSON のパス> <HTML のパス> [--screens <画像を書くフォルダ>] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
  process.exit(2);
}
const [jsonPath, htmlPath] = args;
const shots = args[3] || null;
function fail(msg, next, code) { process.stderr.write('理由: ' + msg + '\nユーザーが次にすること: ' + next + '\n'); process.exit(code || 8); }
class Timeout extends Error {}
// 1 回の処理に上限を付ける(page.evaluate には Playwright の時間の上限がかからないため)
const within = (what, pr) => { let t; return Promise.race([pr, new Promise((_, rej) => { t = setTimeout(() => rej(new Timeout(what)), STEP_MS); })]).finally(() => clearTimeout(t)); };
let doc, html;
try { doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を読めない(' + (e.code || e.message) + ')', 'テストケースの JSON のパスと読む権限を確かめてから、もう一度実行する'); }
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')', 'HTML のパスと読む権限を確かめてから、もう一度実行する'); }
const bad = validateFile(jsonPath);
if (bad.length) fail(jsonPath + ' が、テストケースの JSON の形から外れている(' + bad[0] + ')', 'node check-test-cases-json.js で外れた箇所を確かめて直してから、もう一度実行する');
const problems = [];
const cases = doc.テストケース, S = doc.節, stage = doc.工程;
const tcHash = (id) => stage + '-' + id.toLowerCase();

// 埋めた JSON の欄だけを、id で見分けて取り出すため
const pick = (id) => { const m = html.match(new RegExp('<script[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</script>')); if (!m) fail(htmlPath + ' に ' + id + ' の欄がない', 'node render-html.js で HTML を作り直してから、もう一度実行する'); try { return JSON.parse(m[1]); } catch (e) { return fail(htmlPath + ' の ' + id + ' の欄を JSON として読めない', 'node render-html.js で HTML を作り直してから、もう一度実行する'); } };
const summary = pick('summary');
const data = pick('data');
if (JSON.stringify(data) !== JSON.stringify(doc)) problems.push('データ: HTML に埋めたデータが、JSON と違う');

// ---------- 1. 集計の箱、絞り込みのボタン、一覧、モーダルの数 ----------
const total = cases.length;
const counts = Object.fromEntries(RESULTS.map((r) => [r, cases.filter((c) => c.結果.結果 === r).length]));
const pct = (n, d) => (d === 0 ? 'なし' : Math.round((n / d) * 100) + '%');
const done = counts.合格 + counts.不合格;
if (summary.total !== total) problems.push('件数: summary の全件が ' + summary.total + ' 件で、JSON の ' + total + ' 件でない');
for (const r of RESULTS) if (!summary.counts || summary.counts[r] !== counts[r]) problems.push('件数: summary の ' + r + ' が JSON の ' + counts[r] + ' 件でない');
// 集計の箱は概要の画面だけにあるので、その画面の中だけを、最短の一致で切り出すため
const overview = (html.match(new RegExp('<section class="view" id="state-' + stage + '"[\\s\\S]*?</section>')) || [''])[0];
const statBox = (label) => (overview.match(new RegExp('<div class="kpi" data-stat="' + label + '">([\\s\\S]*?)</div></div>')) || [null, null])[1];
const statText = (label) => { const b = statBox(label); return b ? b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : null; };
const wantStat = { 全件: total + ' 件 全件の ' + pct(total, total), 消化率: pct(done, total) + ' ' + done + ' / ' + total + ' 件', 合格率: pct(counts.合格, done) + ' ' + counts.合格 + ' / ' + done + ' 件' };
for (const r of RESULTS) wantStat[r] = counts[r] + ' 件 全件の ' + pct(counts[r], total);
for (const [label, want] of Object.entries(wantStat)) {
  const got = statText(label);
  if (got === null) problems.push('集計: 箱「' + label + '」がない');
  else if (!got.endsWith(want) || !got.startsWith(label)) problems.push('集計: 箱「' + label + '」が「' + got + '」で、JSON から求めた「' + want + '」でない');
}
for (const [f, n] of [['すべて', total]].concat(RESULTS.map((r) => [r, counts[r]]))) {
  if (!html.includes('data-f="' + f + '" aria-pressed="' + (f === 'すべて') + '">' + f + ' ' + n + '</button>')) problems.push('絞り込み: ボタン「' + f + ' ' + n + '」がない');
}
// 一覧の表だけを切り出し、ほかの画面の表の行を数えないため
const listPart = (html.match(/<table[^>]*data-sec="一覧"[\s\S]*?<\/table>/) || [''])[0];
const hasScn = typeof doc.シナリオのファイル === 'string';
const hasBiz = hasScn && cases.some((c) => c.業務);
// 業務の塊が 2 つ以上のときだけ、列「業務」と、見える塊の頭の行がある
const multiBiz = hasBiz && new Set(cases.map((c) => c.業務 || '')).size > 1;
// 結合と総合で、テストケースが欄 テストの種類 を持つ JSON は、列「種類」を持つ。総合は列名「確かめる業務の結果」と、シナリオの JSON が条件を持つときの列「条件の組み合わせ」を持つ
const hasType = stage !== '単体' && (doc.テストケース || []).some((c) => c.テストの種類);
let hasCond = false, hasResult = false;
if (hasType && stage === '総合' && doc.シナリオのファイル) { try { const S0 = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(jsonPath)), doc.シナリオのファイル), 'utf8')); hasCond = (S0.シナリオ || []).some((x) => x.条件の文 || x.条件); hasResult = (doc.テストケース || []).length > 0 && (doc.テストケース || []).every((c) => (S0.シナリオ || []).some((x) => x.ID === c.シナリオ && x.業務の結果)); } catch (e) { /* シナリオの JSON がないときは、条件の列を持たず、列の名前は「確かめること」 */ } }
const wantCols = ['ID'].concat(hasType ? ['種類'] : [], multiBiz ? ['業務'] : [], hasScn ? ['シナリオ'] : [], hasCond ? ['条件の組み合わせ'] : [], [hasResult ? '確かめる業務の結果' : '確かめること'], ['結果']);
// 行ごとの列を確かめられるように、一覧の行を 1 件ずつに分けるため
const rowHtml = listPart.match(/<tr class="tc-row"[\s\S]*?<\/tr>/g) || [];
// 業務を持つ JSON の一覧は、業務ごとの塊で並ぶ。塊の並びは HTML のとおりとし、塊の中は JSON の順とする
const groupBizList = [...listPart.matchAll(/<tbody class="biz-group" data-biz="([^"]*)">/g)].map((m) => m[1].replace(/&amp;/g, '&'));
let ordered = cases;
if (hasBiz) {
  // 塊の並びは決まりにないので、並びをそろえてから、業務の集まりが同じかを比べるため
  const bizSet = [...new Set(cases.map((c) => c.業務 || ''))].sort().join('|');
  if (groupBizList.slice().sort().join('|') !== bizSet || new Set(groupBizList).size !== groupBizList.length) problems.push('塊: 一覧の業務ごとの塊(' + groupBizList.join('、') + ')が、テストケースが持つ業務(' + bizSet.split('|').join('、') + ')と違う');
  ordered = groupBizList.flatMap((b) => cases.filter((c) => (c.業務 || '') === b));
  for (const b of groupBizList) {
    const want = cases.filter((c) => (c.業務 || '') === b).length;
    // 塊の頭の行が隠れているかどうかも、業務の数と合うかを 1 つの式で確かめるため
    const head = (listPart.match(new RegExp('<tbody class="biz-group" data-biz="' + b + '"><tr class="biz-head"' + (multiBiz ? '' : ' hidden') + '><th colspan="\\d+">[^<]*<span class="biz-n">(\\d+)</span> 件</th>')) || [])[1];
    if (+head !== want) problems.push('塊: 業務「' + b + '」の塊の頭の件数が ' + head + ' で、' + want + ' 件でない');
  }
// 業務の塊か塊の頭の、どちらか 1 つでも残っていれば外れにするため
} else if (/biz-group|biz-head/.test(listPart)) problems.push('塊: 業務を持たない JSON の一覧に、業務ごとの塊がある');
if (rowHtml.length !== total) problems.push('件数: 一覧の行が ' + rowHtml.length + ' 行で、JSON の ' + total + ' 件でない');
rowHtml.forEach((r, i) => {
  const n = (r.match(/<td/g) || []).length;
  if (n !== wantCols.length) problems.push('列: 一覧の ' + (i + 1) + ' 行目が ' + n + ' 列で、' + wantCols.length + ' 列(' + wantCols.join('、') + ')でない');
  // 行の列「シナリオ」のセルだけを見て、ほかの列の同じ字で合格にしないため
  if (hasScn && ordered[i] && !new RegExp('<td class="nw c-scn mono">' + (ordered[i].シナリオ || '') + '</td>').test(r)) problems.push('列: 一覧の ' + (i + 1) + ' 行目の列「シナリオ」が、JSON の ' + (ordered[i].シナリオ || '(なし)') + ' でない');
  if (multiBiz && ordered[i] && !r.includes('<td class="nw c-biz">' + (ordered[i].業務 || '').replace(/&/g, '&amp;') + '</td>')) problems.push('列: 一覧の ' + (i + 1) + ' 行目の列「業務」が、JSON の ' + (ordered[i].業務 || '(なし)') + ' でない');
  if (ordered[i] && !r.includes('<a class="mono" href="#' + tcHash(ordered[i].ID) + '">')) problems.push('並び: 一覧の ' + (i + 1) + ' 行目の ID が、JSON の ' + (ordered[i] && ordered[i].ID) + ' のリンクでない');
});
// 見出しのセルの字だけを読点の代わりのカンマで並べ、決まりの列の並びと 1 回で比べるため
const heads = (listPart.match(/<thead>[\s\S]*?<\/thead>/) || [''])[0].replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
if (heads !== ',' + wantCols.join(',') + ',') problems.push('列: 一覧の見出しが「' + heads + '」で、' + wantCols.join('、') + ' でない');
// モーダルの中身は template で持つので、id が違っても全部を数えるため
const tmpl = (html.match(/<template id="[^"]+" class="tc">/g) || []).length;
if (tmpl !== total) problems.push('件数: モーダルの中身が ' + tmpl + ' 個で、JSON の ' + total + ' 件でない');

// ---------- 2. サイドバーの項目の件数と、各画面の表の行の数 ----------
const itemN = (v) => { const m = html.match(new RegExp('<a class="item[^"]*" href="#' + v + '"[^>]*data-n="(\\d+)"')); return m ? +m[1] : null; };
const viewHtml = (v) => (html.match(new RegExp('<section class="view" id="' + v + '-' + stage + '"[\\s\\S]*?</section>')) || [''])[0];
const trRows = (v) => (viewHtml(v).match(/<tbody>[\s\S]*?<\/tbody>/) || [''])[0].split('<tr').length - 1;
const wantItems = { cases: total, tmp: S.仮に決めた点.length, gaps: S.足りない箇所.length, trace: S.トレーサビリティ.filter((x) => x.扱い === '決まりを挙げた').length, heads: S.見出しの分け方.length, ['findings-' + stage]: S.テストベースへの指摘.length };
for (const [v, n] of Object.entries(wantItems)) {
  const got = itemN(v === 'cases' || v === 'tmp' || v === 'gaps' || v === 'trace' || v === 'heads' ? v + '-' + stage : v);
  if (got !== n) problems.push('件数: サイドバーの項目「' + v + '」が ' + got + ' で、JSON の ' + n + ' 件でない');
}
// 画面「仮に決めた点」は、決めた仮があるときに表が 2 つになるので、tbody のすべての行を合計して数える。
const trRowsAll = (v) => (viewHtml(v).match(/<tbody>[\s\S]*?<\/tbody>/g) || []).reduce((n, b) => n + b.split('<tr').length - 1, 0);
if (trRowsAll('tmp') !== S.仮に決めた点.length) problems.push('件数: 画面「仮に決めた点」の表が ' + trRowsAll('tmp') + ' 行で、JSON の ' + S.仮に決めた点.length + ' 件でない');
if (S.足りない箇所.length && trRows('gaps') !== S.足りない箇所.length) problems.push('件数: 画面「足りない箇所」の表が ' + trRows('gaps') + ' 行で、JSON の ' + S.足りない箇所.length + ' 件でない');
// シナリオのファイルを持つ JSON だけ、列「シナリオ」と、絞り込みの選択と、上の帯を確かめる(持たない JSON は、この 3 つを持たない)
const scnIds = [...new Set(cases.map((c) => c.シナリオ).filter(Boolean))];
// 帯と 2 つの選択は、それぞれの要素の中だけを確かめるので、最短の一致で切り出すため
const bandHtml = (html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/) || [''])[0];
const selectHtml = (html.match(/<select class="scn-select sc-select"[\s\S]*?<\/select>/) || [''])[0];
const bizSelectHtml = (html.match(/<select class="scn-select biz-select"[\s\S]*?<\/select>/) || [''])[0];
if (hasScn) {
  // 業務を持つ JSON だけにある data-biz があってもなくても、値と見える字の組を取り出すため
  const options = [...selectHtml.matchAll(/<option value="([^"]*)"(?: data-biz="[^"]*")?>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
  if (hasBiz) {
    // 業務の選択の、値と見える字の組を取り出し、件数付きの項目と比べるため
    const bo = [...bizSelectHtml.matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
    if (!bo.length || bo[0][0] !== '' || bo[0][1] !== 'すべて') problems.push('選択: 業務の選択の先頭が「すべて」でない');
    for (const b of groupBizList) { const want = cases.filter((c) => (c.業務 || '') === b).length; if (!bo.some((o) => o[0] === b && o[1] === b + '(' + want + ')')) problems.push('選択: 業務の選択に「' + b + '(' + want + ')」がない'); }
    if (!multiBiz && !/<label class="scn-pick" hidden>業務 /.test(html)) problems.push('選択: 業務が 1 つだけなのに、業務の選択が隠れていない');
    if (bo.length !== groupBizList.length + 1) problems.push('選択: 業務の選択の項目が ' + (bo.length - 1) + ' 個で、業務の数 ' + groupBizList.length + ' 個でない');
    // 業務ごとの表が 1 つだけあるかを、表の印で数えるため
    const rowsOfBiz = [...html.matchAll(/<table[^>]*data-sec="業務ごとの件数"[\s\S]*?<\/table>/g)];
    if (rowsOfBiz.length !== 1) problems.push('表: 概要に、業務ごとの件数と結果の表がない');
    else {
      const t = rowsOfBiz[0][0];
      for (const b of groupBizList) {
        const cs = cases.filter((c) => (c.業務 || '') === b);
        // 数だけのセルは右寄せのクラスを持つので、HTML と同じ形にしてから比べるため
        const want = ['<td>' + (b || '業務なし') + '</td>', cs.length].concat(RESULTS.map((r) => cs.filter((c) => c.結果.結果 === r).length)).map((x) => String(x).replace(/^(\d+)$/, '<td class="num">$1</td>')).join('');
        if (!t.includes('<tr>' + want + '</tr>')) problems.push('表: 業務ごとの表の「' + b + '」の行が、JSON から求めた件数と違う');
      }
    }
  } else if (bizSelectHtml || /data-sec="業務ごとの件数"/.test(html)) problems.push('選択: 業務を持たない JSON の HTML に、業務の選択か業務ごとの表がある');
  if (!options.length || options[0][0] !== '' || options[0][1] !== 'すべて') problems.push('選択: シナリオの選択の先頭が「すべて」でない');
  // 選択の項目の並びによらず、シナリオの ID の集まりが同じかを比べるため
  if (options.slice(1).map((o) => o[0]).sort().join(',') !== scnIds.slice().sort().join(',')) problems.push('選択: シナリオの選択の項目が、テストケースが持つシナリオの ID(' + scnIds.join('、') + ')と違う');
  for (const [v, label] of options.slice(1)) if (!label.startsWith(v)) problems.push('選択: 項目「' + label + '」が、ID「' + v + '」で始まらない');
  // 帯の文から、シナリオのファイルの名前と件数を取り出し、JSON と比べるため
  const m = bandHtml.match(/元にしたシナリオ: ([^(<]*)\(シナリオ (\d+) 件\)/);
  if (!m || m[1] !== doc.シナリオのファイル) problems.push('帯: 上の帯に「元にしたシナリオ: ' + doc.シナリオのファイル + '(シナリオ <件数> 件)」がない');
  else {
    let want = scnIds.length;
    try { const S0 = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(jsonPath)), doc.シナリオのファイル), 'utf8')); if (Array.isArray(S0.シナリオ)) want = S0.シナリオ.length; } catch (e) { /* シナリオの JSON がないときは、テストケースが持つシナリオの数で比べる */ }
    if (+m[2] !== want) problems.push('帯: 上の帯のシナリオが ' + m[2] + ' 件で、' + want + ' 件でない');
  }
  // 属性を持つリンクも持たないリンクも、どちらも見つけるため
  if (/<a[ >]/.test(bandHtml)) problems.push('リンク: 上の帯に、ほかのファイルへのリンクがある(帯は字だけで出す)');
} else {
  // 業務の表、塊、列のどれか 1 つでも残っていれば外れにするため
  if (selectHtml || bizSelectHtml || /data-sec="業務ごとの件数"|biz-group|c-biz/.test(html)) problems.push('選択: シナリオのファイルを持たない JSON の HTML に、シナリオの選択がある');
  if (bandHtml.includes('元にしたシナリオ: ') || bandHtml.includes('シナリオの HTML を開く')) problems.push('帯: シナリオのファイルを持たない JSON の HTML の帯に、シナリオの文かリンクがある');
}
// テストの種類を持つ結合と総合の JSON だけ、種類の件数付きの切り替えと、概要の種類ごとの表を持つ。種類のカードは、どの JSON も持たない。
// 結合は、テストの種類.md の表にある種類が、テストケースが 0 件でも出る
const tableNames = () => { const t = fs.readFileSync(path.join(__dirname, '..', 'references', 'テストの種類.md'), 'utf8'); const part = (t.split(/^## 結合$/m)[1] || '').split(/^## /m)[0]; return part.split('\n').filter((l) => /^\|/.test(l)).slice(2).map((l) => l.split('|')[1].trim()); };
const typeNames = [...new Set([...(hasType && stage === '結合' ? tableNames() : []), ...(doc.テストケース || []).map((c) => c.テストの種類).filter(Boolean)])];
const cardN = (html.match(/<button type="button" class="tcard"/g) || []).length;
const pillN = (html.match(/<button type="button" class="tbtn"/g) || []).length;
// 種類ごとの表の中だけで、行の件数を比べるため
const typeTable = (html.match(/<table[^>]*data-sec="種類ごとの件数"[\s\S]*?<\/table>/) || [''])[0];
if (hasType) {
  if (cardN) problems.push('カード: テストの種類のカードが ' + cardN + ' 枚ある(カードは出さない)');
  if (pillN !== typeNames.length + 1) problems.push('切り替え: 種類の切り替えが ' + pillN + ' 個で、すべてと種類 ' + typeNames.length + ' 個の合計 ' + (typeNames.length + 1) + ' 個でない');
  if (!typeTable) problems.push('表: 概要に、テストの種類ごとの件数と結果の表がない');
  else for (const n of typeNames) { const cs = (doc.テストケース || []).filter((c) => c.テストの種類 === n); const want = '<td>' + n.replace(/&/g, '&amp;') + '</td><td class="num">' + cs.length + '</td>' + RESULTS.map((r) => '<td class="num">' + cs.filter((c) => c.結果.結果 === r).length + '</td>').join(''); if (!typeTable.includes('<tr>' + want + '</tr>')) problems.push('表: 種類ごとの表の「' + n + '」の行が、JSON から求めた件数と違う'); }
} else if (cardN || pillN || typeTable || /class="tcards/.test(html)) problems.push('カード: テストの種類を持たない JSON の HTML に、種類のカードか切り替えか表がある');
// 工程の切り替えは、クラスの名前か工程の印のどちらかで見つけるため
if (/class="sw[ "]|data-s="/.test(html)) problems.push('切り替え: サイドバーに、単体・結合・総合の切り替えがある');
const frowN = (html.match(/<details class="frow"/g) || []).length;
if (frowN !== S.テストベースへの指摘.length) problems.push('件数: 指摘が ' + frowN + ' 件で、JSON の ' + S.テストベースへの指摘.length + ' 件でない');
for (const f of S.テストベースへの指摘) if (!html.includes('id="指摘-' + f.番号 + '"')) problems.push('件数: 指摘-' + f.番号 + ' の表示がない');
const secs = { 網羅: S.網羅.length, トレーサビリティ: S.トレーサビリティ.length, テスト技法の選定: S.テスト技法の選定.length, 仮に決めた点: S.仮に決めた点.length, 足りない箇所: S.足りない箇所.length, テストしない範囲: S.テストしない範囲.length, '読んだ範囲-ファイル': S.読んだ範囲.ファイル.length, '読んだ範囲-候補': S.読んだ範囲.候補.length, 見出しの分け方: S.見出しの分け方.length, 指摘: S.テストベースへの指摘.length };
for (const [k, v] of Object.entries(secs)) if (summary.sections && summary.sections[k] !== v) problems.push('件数: summary の ' + k + ' が JSON の ' + v + ' 件でない');

// ---------- 3. リンクの先 ----------
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const caseIds = new Set(cases.map((c) => c.ID));
// ページの中へのリンクだけを集め、行き先の id があるかを確かめるため
for (const m of html.matchAll(/href="#([^"]*)"/g)) {
  const t = m[1];
  // who- と findings は、画面の JS が絞り込みに読み替える行き先なので、id がなくても外れにしないため
  if (!t || ids.has(t) || caseIds.has(t) || /^who-/.test(t) || /^findings(-|$)/.test(t)) continue;
  problems.push('リンク: #' + t + ' の先がない');
}
// 見える文のバッククォートは、文のデータを描いた生の HTML(データの JSON を除く)でも見る
const visibleRaw = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
if (visibleRaw.includes('`')) problems.push('バッククォート: HTML の本文に、バッククォートの字が残っている');

// ---------- 4〜6. ブラウザで測る ----------
function loadPlaywright() {
  try { return require(path.join(__dirname, '..', '.tools', 'node_modules', 'playwright')); } catch (e) { try { return require('playwright'); } catch (e2) { /* 次を試す */ } }
  try { return require('playwright-core'); } catch (e) { /* 次を試す */ }
  try { return require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } catch (e) { try { return require(path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'playwright')); } catch (e2) { return null; } }
}
const pw = loadPlaywright();
if (!pw) {
  process.stderr.write('理由: Playwright がない\nユーザーが次にすること: NODE_PATH に playwright か playwright-core の置き場を入れるか、このスキルの .tools/ に playwright を入れてから(SKILL.md の前提ツール)、もう一度実行する\n');
  process.exit(7);
}
(async () => {
  let browser;
  try { browser = await within('ブラウザの起動', pw.chromium.launch({ timeout: PW_MS })); } catch (e) {
    if (e instanceof Timeout || e.name === 'TimeoutError') fail('ブラウザの起動が時間切れ(1 回の上限は ' + STEP_MS / 1000 + ' 秒)', 'ほかの重い処理を止めてから、もう一度実行する', 6);
    fail('ブラウザを起動できない(' + String(e.message).split('\n')[0] + ')', 'サンドボックスがブラウザの起動を止めたときは、ユーザーが自分のターミナルで同じコマンドを実行する', 5);
  }
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const url = require('url').pathToFileURL(path.resolve(htmlPath)).href;
  // 横に動く枠(overflow が auto か scroll の要素)の外の要素が、枠をはみ出さないかを測る
  const measure = () => {
    const out = [];
    const scrollable = (e) => { const o = getComputedStyle(e).overflowX; return o === 'auto' || o === 'scroll'; };
    document.querySelectorAll('.page *, dialog[open] *').forEach((e) => {
      if (!e.getClientRects().length) return;
      for (let p = e.parentElement; p; p = p.parentElement) { if (p.tagName === 'DIALOG') break; if (scrollable(p)) return; }
      if (scrollable(e)) return;
      if (getComputedStyle(e).textOverflow === 'ellipsis') return; // 指摘の一覧の行は、押すと全文を開くので、1 行に収めて省略の印を出す
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) out.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '')) + ' ' + e.scrollWidth + 'px>' + e.clientWidth + 'px');
    });
    const d = document.querySelector('dialog[open]');
    return { page: document.documentElement.scrollWidth, view: innerWidth, height: document.documentElement.scrollHeight, bad: out.slice(0, 5), more: Math.max(0, out.length - 5), dialogOpen: !!d, dialogOver: d ? d.scrollWidth - d.clientWidth : 0 };
  };
  // モーダルの頭の並びと、見える文のバッククォートを調べる
  const headCheck = () => {
    const q = (s) => document.querySelector('#mbody ' + s);
    const order = ['.m-id', '.m-title', '.m-target', '.m-result', '.m-date', '.m-who', '.m-env'].map(q);
    if (order.some((e) => !e)) return { missing: true };
    const inOrder = order.every((e, i) => i === 0 || (order[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
    const tools = q('.mtools');
    const row = q('.mobj').getBoundingClientRect(), body = document.getElementById('mbody'), bs = getComputedStyle(body), inner = body.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
    const oneLine = ['.m-result', '.m-date', '.m-who', '.m-env'].map((k) => { const e = q(k); const lh = parseFloat(getComputedStyle(e).lineHeight) || 24; return e.getBoundingClientRect().height <= lh * 1.5; });
    // 結果の札は、まだ実行していない件だけ説明の文が続くので、その文を除いて JSON の結果と比べるため
    return { objectFull: row.width >= inner - 1, oneLine, inOrder, id: q('.m-id').textContent, title: q('.m-title').textContent, resultText: q('.m-result').textContent.trim().replace(/実行していない$/, ''), date: q('.m-date').textContent.trim(), who: q('.m-who').textContent.trim(), env: q('.m-env').textContent.trim(), titleTag: q('.m-title').tagName, tools: !!tools && tools.querySelectorAll('button').length === 4 || (!!tools && tools.querySelectorAll('button').length === 3), backtick: document.getElementById('tcdlg').innerText.includes('`') };
  };
  // 見えている表の見出しのセルと、一覧の種類の印の行の数を数える。文字の箱が縦に重ならないものを別の行とする
  const wrapped = () => {
    const lines = (e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      let n = 0, bottom = -Infinity;
      // 上から順に見て、前の箱の下に出た箱だけを、新しい行と数えるため
      for (const r of [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0).sort((a, b) => a.top - b.top)) {
        if (r.top >= bottom - 2) n++;
        bottom = Math.max(bottom, r.bottom);
      }
      return n;
    };
    const out = [];
    document.querySelectorAll('.page thead th').forEach((th) => { if (th.getClientRects().length && lines(th) > 1) out.push('表の見出し「' + th.textContent.trim() + '」'); });
    document.querySelectorAll('.page .tcl .tpill').forEach((p) => { if (p.getClientRects().length && lines(p) > 1) out.push('種類の印「' + p.textContent.trim() + '」'); });
    return [...new Set(out)];
  };
  const bannedIn = (text, label, w) => BANNED.filter((b) => text.includes(b)).forEach((b) => problems.push('文: ' + w + 'px の ' + label + ' の見える文に、「' + b + '」がある'));
  // サイドバーの項目が指す画面を、並びのとおりに全部開いて確かめるため
  const views = [...html.matchAll(/<a class="item[^"]*" href="#([^"]+)"/g)].map((m) => m[1]);
  for (const w of WIDTHS) {
    const page = await within(w + 'px の画面を作る', browser.newPage({ viewport: { width: w, height: 900 } }));
    page.setDefaultTimeout(PW_MS);
    await within(w + 'px で開く', page.goto(url));
    const report = (label, r) => {
      if (r.height > MAX_HEIGHT) problems.push('高さ: ' + w + 'px の ' + label + ' で、画面の高さが ' + r.height + 'px あり、' + MAX_HEIGHT + 'px を超える');
      if (r.page > r.view) problems.push('幅: ' + w + 'px の ' + label + ' で、ページの幅が ' + r.page + 'px あり、画面の幅 ' + r.view + 'px を超える');
      r.bad.forEach((b) => problems.push('幅: ' + w + 'px の ' + label + ' で、' + b + ' がはみ出す'));
      if (r.more) problems.push('幅: ' + w + 'px の ' + label + ' で、ほかに ' + r.more + ' 個がはみ出す');
      if (r.dialogOver > 1) problems.push('幅: ' + w + 'px の ' + label + ' で、モーダルが横に ' + r.dialogOver + 'px はみ出す');
    };
    // サイドバーの項目ごとの画面を開いて測る
    for (const v of views) {
      await within(w + 'px で #' + v + ' を開く', page.evaluate((v) => { location.hash = v; }, v));
      await page.waitForTimeout(30);
      const r = await within(w + 'px の #' + v + ' を測る', page.evaluate(measure));
      report('画面「' + v + '」', r);
      const txt = await within(w + 'px の #' + v + ' の文を読む', page.evaluate(() => document.body.innerText));
      if (txt.includes('`')) problems.push('バッククォート: ' + w + 'px の画面「' + v + '」の見える文に、バッククォートの字が出る');
      // 流す人向けの語は、描くスクリプトが決まった文を書く所だけで探す(資料と JSON から来る文を出す所は探さない)
      const fixed = await within(w + 'px の #' + v + ' の決まった文を読む', page.evaluate(() => [...document.querySelectorAll('.side:not([hidden]) .stitle, .side:not([hidden]) .sname, .side:not([hidden]) .ssub, .view:not([hidden]) .scopebar, .view:not([hidden]) .scope, .view:not([hidden])[id^="state-"], .view:not([hidden])[id^="record-"], #guide:not([hidden])')].map((e) => e.innerText).join('\n')));
      bannedIn(fixed, '画面「' + v + '」', w);
      if (w === 1280) (await within(w + 'px の #' + v + ' の行の数を数える', page.evaluate(wrapped))).forEach((x) => problems.push('折り返し: ' + w + 'px の画面「' + v + '」で、' + x + ' が 1 行に収まらない'));
    }
    await page.evaluate((v) => { location.hash = v; }, 'cases-' + stage);
    await page.waitForTimeout(30);
    const rPage = await within(w + 'px のページを測る', page.evaluate(measure));
    if (shots) await within(w + 'px のページを撮る', page.screenshot({ path: path.join(shots, 'ページ-' + w + '.png'), fullPage: rPage.height <= MAX_HEIGHT, timeout: PW_MS }));
    // 絞り込みのボタンが、行を件数どおりに絞るか
    for (const f of ['すべて'].concat(RESULTS)) {
      const n = await within(w + 'px で「' + f + '」に絞る', page.evaluate((f) => { document.querySelector('.filters .fbtn[data-f="' + f + '"]').click(); return [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length; }, f));
      const want = f === 'すべて' ? total : counts[f];
      if (n !== want) problems.push('絞り込み: ' + w + 'px で「' + f + '」を押すと ' + n + ' 行が出て、件数の ' + want + ' 行でない');
    }
    await page.evaluate(() => document.querySelector('.filters .fbtn[data-f="すべて"]').click());
    if (hasScn) {
      for (const id of scnIds.concat([''])) {
        const n = await within(w + 'px でシナリオ「' + (id || 'すべて') + '」に絞る', page.evaluate((id) => { const s = document.querySelector('.sc-select'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); return [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length; }, id));
        const want = id ? cases.filter((c) => c.シナリオ === id).length : total;
        if (n !== want) problems.push('絞り込み: ' + w + 'px でシナリオ「' + (id || 'すべて') + '」を選ぶと ' + n + ' 行が出て、' + want + ' 行でない');
      }
    }
    if (hasBiz) {
      const bizs = groupBizList.slice();
      for (const b of bizs.concat([''])) {
        const r = await within(w + 'px で業務「' + (b || 'すべて') + '」に絞る', page.evaluate((b) => { const s = document.querySelector('.biz-select'); s.value = b; s.dispatchEvent(new Event('change', { bubbles: true })); return { rows: [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length, opts: [...document.querySelector('.sc-select').options].map((o) => o.value) }; }, b));
        const inBiz = cases.filter((c) => !b || (c.業務 || '') === b);
        if (r.rows !== inBiz.length) problems.push('絞り込み: ' + w + 'px で業務「' + (b || 'すべて') + '」を選ぶと ' + r.rows + ' 行が出て、' + inBiz.length + ' 行でない');
        // 選択の項目の並びによらず、選んだ業務のシナリオだけが残るかを比べるため
        const wantOpts = [''].concat([...new Set(inBiz.map((c) => c.シナリオ))].sort());
        if (r.opts.slice().sort().join(',') !== wantOpts.sort().join(',')) problems.push('選択: ' + w + 'px で業務「' + (b || 'すべて') + '」を選ぶと、シナリオの選択が「' + r.opts.join('、') + '」で、その業務のシナリオだけでない');
        // 業務を選んだまま、結果のボタンと組み合わせる
        for (const f of RESULTS) {
          const n = await within(w + 'px で業務「' + (b || 'すべて') + '」と「' + f + '」に絞る', page.evaluate((f) => { document.querySelector('.filters .fbtn[data-f="' + f + '"]').click(); return [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length; }, f));
          const want = inBiz.filter((c) => c.結果.結果 === f).length;
          if (n !== want) problems.push('絞り込み: ' + w + 'px で業務「' + (b || 'すべて') + '」と「' + f + '」を重ねると ' + n + ' 行が出て、' + want + ' 行でない');
        }
        await page.evaluate(() => document.querySelector('.filters .fbtn[data-f="すべて"]').click());
      }
    }
    // テストケースを 1 件ずつ、# の URL から直に開く
    for (const c of cases) {
      await within(w + 'px で ' + c.ID + ' を開く', page.evaluate((id) => { location.hash = id; }, c.ID));
      await page.waitForTimeout(30);
      const h = await within(w + 'px の ' + c.ID + ' の頭を測る', page.evaluate(headCheck));
      if (h.missing) { problems.push('モーダル: ' + w + 'px で ' + c.ID + ' を # から開けないか、頭に ID、確かめること、対象、結果の札、実施日、実施者、実施した環境のどれかがない'); continue; }
      if (!h.inOrder) problems.push('モーダル: ' + c.ID + ' の頭が、ID、確かめること、対象、結果の札、実施日、実施者、実施した環境の順でない');
      if (h.id !== c.ID) problems.push('モーダル: ' + c.ID + ' を開くと ID が「' + h.id + '」になる');
      if (h.title !== c.確かめること.replace(/`/g, '')) problems.push('モーダル: ' + c.ID + ' の題が「' + h.title + '」で、JSON の確かめることでない');
      if (h.resultText !== c.結果.結果) problems.push('モーダル: ' + c.ID + ' の結果の札が「' + h.resultText + '」で、JSON の「' + c.結果.結果 + '」でない');
      // モーダルは環境の「/ e2e」から後ろを出さないので、同じ字にそろえて比べるため
      const wantEnv = (c.結果.実施した環境 || '').replace(/\s*\/\s*e2e.*$/, '').trim() || (c.結果.結果 === '合格' || c.結果.結果 === '不合格' ? '記録なし' : '');
      if (h.date !== (c.結果.実施日 || '') || h.who !== (c.結果.実施者 || '') || h.env !== wantEnv) problems.push('モーダル: ' + c.ID + ' の実施日、実施者、ブラウザが JSON と違う(実行前の行は空にする)');
      if (!h.objectFull) problems.push('モーダル: ' + w + 'px の ' + c.ID + ' で、2 段目の対象が、モーダルの横幅いっぱいの幅を持たない');
      if (!h.oneLine.every(Boolean)) problems.push('モーダル: ' + w + 'px の ' + c.ID + ' で、3 段目の結果、実施日、実施者、ブラウザのどれかが 1 行で出ない');
      if (h.titleTag !== 'H2') problems.push('モーダル: ' + c.ID + ' の確かめることが見出しでない');
      if (!h.tools) problems.push('モーダル: ' + c.ID + ' の頭の右に、前へ、次へ、閉じるの道具がない');
      if (h.backtick) problems.push('バッククォート: ' + c.ID + ' のモーダルの見える文に、バッククォートの字が出る');
      const holdBox = await page.evaluate(() => !!document.querySelector('#mbody [data-box="hold"]'));
      if (c.結果.結果 === '保留' && !holdBox) problems.push('モーダル: 保留の ' + c.ID + ' に、保留の箱がない');
      const stepRows = await page.evaluate(() => document.querySelectorAll('#mbody table.steps tbody tr').length);
      if (stepRows !== c.手順.length) problems.push('件数: ' + c.ID + ' の手順の表が ' + stepRows + ' 行で、JSON の ' + c.手順.length + ' 行でない');
      report(c.ID + ' のモーダル', await within(w + 'px の ' + c.ID + ' を測る', page.evaluate(measure)));
      if (shots && c === cases[0]) await within(w + 'px のモーダルを撮る', page.screenshot({ path: path.join(shots, 'モーダル-' + w + '.png'), timeout: PW_MS }));
    }
    // Esc で閉じるか
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const closed = await page.evaluate(() => !!document.querySelector('dialog[open]'));
    if (closed) problems.push('モーダル: ' + w + 'px で Esc を押しても、モーダルが閉じない');
    await page.close();
  }
  await browser.close();
  if (problems.length) {
    problems.forEach((p) => process.stdout.write(p + '\n'));
    process.stderr.write('理由: テスト仕様書の HTML が確かめに外れた(' + problems.length + ' 件。標準出力に 1 行 1 件で出した)\nユーザーが次にすること: 標準出力の外れの行を確かめて、render-html.js か JSON を直してから、もう一度実行する\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write('問題なし: ' + htmlPath + '(テストケース ' + total + ' 件、幅 ' + WIDTHS.join('px と ') + 'px)\n');
})().catch((e) => {
  const msg = String(e.message).split('\n')[0];
  if (e instanceof Timeout || e.name === 'TimeoutError') fail('時間切れ(' + msg + '。1 回の上限は ' + STEP_MS / 1000 + ' 秒)', 'ほかの重い処理を止めてから、もう一度実行する', 6);
  // ブラウザが落ちたときの文は版で違うので、知られた 3 つの文のどれでも見分けるため
  if (/Target (crashed|closed)|Page crashed/.test(msg)) fail('ブラウザが途中で落ちた(' + msg + '。画面が重すぎるときに起こる)', 'テストケースの件数か 1 件の文の長さを減らしてから、もう一度実行する', 6);
  if (e.code) fail('画像のフォルダか画像のファイルを書けない(' + e.code + ')', '--screens に指すフォルダに書けるかを確かめてから、もう一度実行する', 8);
  fail('ブラウザで開けない(' + msg + ')', 'HTML をブラウザで開いて、読み込みの誤りを確かめてから、もう一度実行する', 8);
});
