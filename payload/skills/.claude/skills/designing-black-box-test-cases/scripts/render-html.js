#!/usr/bin/env node
// 目的: テストケースの JSON(全件が実行前のものも、結果入りのものも)から、左のサイドバーの項目ごとに、テスト仕様書、網羅表、テストベースへの指摘を出す 1 ファイルのテスト仕様書の HTML を書く。
// 引数: <テストケースの JSON のパス> <出力する HTML のパス> [--yes](既にある違う中身の HTML を上書きする)
// 読むもの: 引数の JSON、出力する HTML のパスにある今のファイル、assets/skill-output.css と skill-output-theme.js、references/テスト観点表.md(ないときは、同じ値を持つ、このファイルの定数)
// 書くもの: 出力する HTML(JSON が外れのとき、引数の誤りのとき、今のファイルと同じ中身のとき、上書きの承認がないときは書かない。元の JSON は書き換えない)。標準出力に、書いたときは「書いた: <パス>(テストケース <件数> 件)」、今のファイルと同じ中身のときは「変更なし: <パス>」、上書きの承認がないときは「上書き: <パス>」の 1 行
// 終了コード: 0 は書けたか、同じ中身で書かなかった。1 は JSON を読めないか、形が外れている(標準エラーに「理由:」と「ユーザーが次にすること:」で始まる 2 行)。2 は引数の誤り。3 は既にある違う中身の HTML があり、--yes がないので書かなかった
//
// 画面の作りは、コミット 6cfb65e2 の render-html.js(テストケースの md から書いた版)と同じで、入力だけをテストケースの JSON にした。
// JSON は 1 工程だけを持つので、サイドバーの「この工程の指摘」と「全工程の指摘」は、同じ件数になる。
// サイドバーの頭の 3 行目は、工程の印と回の印とし、単体・結合・総合の切り替えは持たない。
// テストケースが欄 業務 を持つ JSON(結合と総合)は、さらに、一覧に列「業務」と、業務ごとの塊(頭に業務の名前と件数)と、業務で絞り込む選択(業務を選ぶと、シナリオの選択がその業務のシナリオだけになり、結果のボタンと組み合わせて効く)を出し、今回の状態に、業務ごとの件数と結果の内訳の表を出す。単体の JSON は、これらを出さない。
// トップの欄 シナリオのファイル を持つ JSON(結合と総合)だけ、テストケースの一覧に列「シナリオ」と、シナリオで絞り込む選択を出し、上の帯に「元にしたシナリオ: <シナリオのファイル>(シナリオ <件数> 件)」を字だけで出す(ほかのファイルへのリンクは置かない)。
// 結合と総合の JSON は、上の帯の左の線と工程の印を工程の色(結合は濃い青、総合は濃い緑)にし、帯の 2 行目に「このテストで見ること: …」の観点の 1 行を出す。
// 結合と総合の JSON で、テストケースが欄 テストの種類 を持つときだけ、一番上に欄「テストの種類」(種類ごとのカード)、一覧の上に種類の件数付きの切り替えと列「種類」、今回の状態に表「テストの種類ごとの件数と結果」、モーダルに行「テストの種類」を出す。欄 実施方法 を持つときは、結合の一覧に列「実施方法」、モーダルに行「実施方法」を足す。総合の一覧は、列「条件の組み合わせ」(シナリオの JSON から読む)と、列名「確かめる業務の結果」にする。単体の JSON は、これらを出さない。
// 種類の名前と印と 1 文は、references/テストの種類.md の表から読む(ファイルがないときは、このファイルの既定の表を読む)。シナリオの名前と件数は、同じフォルダの シナリオのファイル があれば、そこから読む。
'use strict';
const fs = require('fs');
const path = require('path');
const { validateFile } = require('./check-test-cases-json.js');

const RESULT_HEAD = '結果(合格、不合格、保留)';
const STAGES = ['単体', '結合', '総合'];
// テスト観点表の縦軸、横軸、工程ごとに使う行は、スキルの references/テスト観点表.md の 3 つの表から読む(loadViewTable)。そのファイルがないときは、次の既定の表を読む
const VIEW_TABLE = path.join(__dirname, '..', 'references', 'テスト観点表.md');
const VIEW_TABLE_DEFAULT = [
  '## 縦軸', '', '| 品質特性 |', '|---|', '| 機能性 |', '| 相互運用性 |', '| セキュリティ |', '| 信頼性 |', '| 使用性 |', '| 効率性 |', '| 保守性 |', '| 移植性 |', '',
  '## 横軸', '', '| ハイレベルなテスト観点 | 説明 |', '|---|---|', '| 機能 | 働き |', '| データ | 値 |', '| 状態 | いつもと違う状況 |', '| 操作 | 操作のしかた |', '',
  '## 工程ごとに使う行', '', '| 工程 | 使う行 | 説明 |', '|---|---|---|',
  '| 単体 | 機能性 | 単体テストでは、1 つの画面が仕様どおりに動くかを見るので、機能性の行だけを見る。 |',
  '| 結合 | 機能性、相互運用性 | 結合テストでは、業務の流れの中で、画面から画面、機能から機能へ移るところが正しく受け渡すかと、流れを通したときに値が引き継がれるかを見るので、機能性と相互運用性の行を見る。入力チェックと値の端は単体で見る。 |',
  '| 総合 | 機能性、相互運用性、セキュリティ、信頼性、使用性、効率性、移植性 | 総合テストでは、システム全体を見るので、保守性を除く 7 つの行を見る。 |', '',
].join('\n');
// QUALITY_HEAD と AREA_HEAD は、章「縦軸」の表の見出しの名前と、章「横軸」の表の 1 列目の見出しの名前
let QUALITIES, AREAS, AREA_LABEL, STAGE_ROWS, STAGE_NOTE, NEVER_ROWS, TOTAL_CELLS, QUALITY_HEAD, AREA_HEAD;
const TECHS = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];
const VALUE_KIND = { '境界の値': '境界値分析', '値のグループ(正しい値)': '同値分割法', '値のグループ(誤った値)': '同値分割法', '条件の組み合わせ': 'デシジョンテーブルテスト', '状態の移り変わり': '状態遷移テスト', '値の組(2 つの因子)': '直交表', '業務の流れ(主要業務)': 'シナリオテスト', '業務の流れ(例外業務)': 'シナリオテスト' };
const TESTER = 'テストを行う人';
// 工程ごとの、上の帯の色の名前と、観点の 1 行(結合と総合だけ)
const STAGE_VIEW = {
  結合: { cls: 'join', view: '機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)' },
  総合: { cls: 'all', view: '業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)' },
};
// テストの種類の表。references/テストの種類.md の章「結合」「総合」の表から読む。ファイルがないときは、次の既定の表を読む
const TYPE_FILE = path.join(__dirname, '..', 'references', 'テストの種類.md');
const TYPE_DEFAULT = [
  '# テストの種類', '',
  '## 結合', '', '| 種類 | 印 | 範囲と確かめること |', '|---|---|---|',
  '| インターフェーステスト | I | 画面・バックエンド・DB の連携。API の要求と応答、DB の更新結果、エラー処理を、正常系と異常系で |',
  '| シナリオテスト(画面の業務の流れ) | S | 複数の画面と機能の業務の流れ。画面遷移、処理結果、DB の整合性、データの引継ぎを、シナリオに沿って |',
  '| シナリオテスト(バッチ・外部 I/F) | B | バッチと外部 I/F の連携。入出力データ、後続処理への反映、エラー通知、再実行を、スタブか連携ファイルで |', '',
  '## 総合', '', '| 種類 | 印 | 範囲と確かめること |', '|---|---|---|',
  '| 業務シナリオ | 業 | 業務の結果を左右する条件の組み合わせ 1 つごとに、開始条件から業務の結果まで |',
  '| 業務の連なり | 連 | 前の業務の結果を開始条件にして、後に続く業務まで通す |',
  '| 状態の移り変わり | 状 | 業務のもの(受注など)の状態が、状態遷移の資料どおりに移るか |',
  '| 操作をしてよい人 | 操 | してよい人はでき、そうでない人はできず、業務の結果が変わらないか |', '',
].join('\n');
let TYPE_LIST = {};
// 種類の名前から、絞り込みのボタンと一覧の印に出す短い名前を作る(「シナリオテスト(<中身>)」は <中身>、語尾の「テスト」は除く)
const shortType = n => String(n).replace(/^シナリオテスト\((.*)\)$/, '$1').replace(/(.)テスト$/, '$1');
const NOT_RUN = '実行していない(', PROPOSAL = 'テストケースの修正の提案';
const FOLD_ROWS = 40; // 表の行がこの数を超えたら、この数より後ろの行を隠す
const MOVE_KIND = '移るところ';
const FIND_GROUP = 100; // 指摘の一覧を、この件数ずつの畳みに分ける
// 行が FOLD_ROWS を超える表は、先頭の FOLD_ROWS 行を見せ、後ろの行を隠す(画面が空に見えず、伸びすぎもしないように)。
// 表を 2 つに割らないのは、行をまたぐセル(rowspan)を崩さないため。押すと全行を出す
const foldTable = (n, label, html) => n > FOLD_ROWS ? '<details class="tmore"><summary>' + label + 'は ' + n + ' 行。先頭の ' + FOLD_ROWS + ' 行を出している(押すと全行を出す)</summary></details><div class="tclip">' + html + '</div>' : html;
// 網羅の行「<移るところ>(業務：<流れ>)」を、流れと移るところに分ける
const splitMove = s => { const m = String(s).match(/^(.*)\((業務：[^()]+)\)$/); return m ? { flow: m[2].trim(), move: m[1].trim() } : { flow: '(流れの名前なし)', move: String(s) }; };
const KINDS = ['欠落', '矛盾', '曖昧'];
const TECH_NOTE = { 境界値分析: '境界値分析(境界の両側の 2 値)', 同値分割法: '同値分割法(値のまとまりごとに 1 つ)', デシジョンテーブルテスト: 'デシジョンテーブルテスト(条件の組み合わせの列ごとに 1 つ)', 状態遷移テスト: '状態遷移テスト(決まった移り変わりごとに 1 つ)', 直交表: '直交表(2 つの因子の値の組ごとに、どれかの行で 1 回)', シナリオテスト: 'シナリオテスト(業務の流れごとに 1 つ)' };
// 指摘の番号の一覧を、続く番号をまとめて書く(指摘-13〜16)
function joinFindings(list) {
  const ns = [...new Set(list)].map(x => +x.replace('指摘-', '')).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < ns.length;) { let j = i; while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++; out.push(j - i >= 2 ? '指摘-' + ns[i] + '〜' + ns[j] : ns.slice(i, j + 1).map(n => '指摘-' + n).join('、')); i = j + 1; }
  return out.join('、');
}

function fail(msg, next) { process.stderr.write('理由: ' + msg + '\nユーザーが次にすること: ' + (next || 'スキルのフォルダの references/ のファイルを確かめ、スキルを入れ直してから、もう一度実行する') + '\n'); process.exit(1); }
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function splitRow(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
    if (t[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}
// テスト観点表.md の章「縦軸」「横軸」「工程ごとに使う行」の表を読み、観点表の行と列と、工程ごとに見る行と説明を決める
function loadViewTable() {
  let text;
  text = fs.existsSync(VIEW_TABLE) ? fs.readFileSync(VIEW_TABLE, 'utf8') : VIEW_TABLE_DEFAULT;
  const lines = text.split(/\r?\n/);
  // 章の見出しの次の行から、次の章の前までにある最初の表の見出しの名前と行(見出しの行と区切りの行を除く)を返す。
  // 差し替えてよい見出しの名前(縦軸の表と横軸の表の 1 列目)は列の数だけを確かめ、ほかの見出しの名前は fixed の名前と同じかを確かめる
  const tableOf = (name, cols, fixed = []) => {
    const at = lines.findIndex(l => l.trim() === '## ' + name);
    if (at < 0) fail(VIEW_TABLE + ' が、章「' + name + '」を持たない');
    let i = at + 1;
    while (i < lines.length && !/^## /.test(lines[i]) && !(/^\|/.test(lines[i]) && /^\|\s*-/.test(lines[i + 1] || ''))) i++;
    const head = i < lines.length && !/^## /.test(lines[i]) ? splitRow(lines[i]) : [];
    if (head.length !== cols || head.some(c => !c)) fail(VIEW_TABLE + ' の章「' + name + '」の表の見出しが、名前のある ' + cols + ' 列でない');
    fixed.forEach((f, k) => { if (f && head[k] !== f) fail(VIEW_TABLE + ' の章「' + name + '」の表の ' + (k + 1) + ' 列目の見出しが「' + f + '」でない'); });
    const rows = [];
    for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) {
      const r = splitRow(lines[i]);
      if (r.length !== head.length || r.some(c => !c)) fail(VIEW_TABLE + ' の章「' + name + '」の行「' + lines[i].trim() + '」が、値のある ' + head.length + ' 個のセルを持たない');
      rows.push(r);
    }
    if (!rows.length) fail(VIEW_TABLE + ' の章「' + name + '」の表が、行を持たない');
    if (new Set(rows.map(r => r[0])).size !== rows.length) fail(VIEW_TABLE + ' の章「' + name + '」の表の列「' + head[0] + '」に、同じ値の行がある');
    return { head, rows };
  };
  const quals = tableOf('縦軸', 1);
  QUALITY_HEAD = quals.head[0];
  QUALITIES = quals.rows.map(r => r[0]);
  const areaT = tableOf('横軸', 2, [null, '説明']);
  AREA_HEAD = areaT.head[0];
  const areas = areaT.rows;
  AREAS = areas.map(r => r[0]);
  AREA_LABEL = Object.fromEntries(areas.map(r => [r[0], r[0] + '(' + r[1] + ')']));
  const stageT = tableOf('工程ごとに使う行', 3, ['工程', '使う行', '説明']);
  const stages = stageT.rows;
  if (stages.map(r => r[0]).join('|') !== STAGES.join('|')) fail(VIEW_TABLE + ' の章「工程ごとに使う行」の列「' + stageT.head[0] + '」が、単体、結合、総合の 3 行でない');
  STAGE_ROWS = {};
  for (const [s, use] of stages) {
    STAGE_ROWS[s] = use.split('、').map(x => x.trim());
    const bad = STAGE_ROWS[s].filter(q => !QUALITIES.includes(q));
    if (bad.length) fail(VIEW_TABLE + ' の章「工程ごとに使う行」の' + s + 'の' + stageT.head[1] + '「' + bad.join('、') + '」が、章「縦軸」の' + QUALITY_HEAD + 'にない');
  }
  // どの工程でも見ない行
  NEVER_ROWS = QUALITIES.filter(q => !STAGES.some(s => STAGE_ROWS[s].includes(q)));
  // 説明の文の後ろに、この工程では見ず、ほかの工程で見る行(灰色の行)があるときだけ「ほかの行は灰色にした。」を追加する
  STAGE_NOTE = Object.fromEntries(stages.map(([s, , note]) => [s, note + (QUALITIES.some(q => !STAGE_ROWS[s].includes(q) && !NEVER_ROWS.includes(q)) ? 'ほかの行は灰色にした。' : '')]));
  TOTAL_CELLS = QUALITIES.length * AREAS.length;
}

// 章「結合」「総合」の表(列 種類、印、範囲と確かめること)から、工程ごとの種類の一覧を読む
function loadTypes() {
  const text = fs.existsSync(TYPE_FILE) ? fs.readFileSync(TYPE_FILE, 'utf8') : TYPE_DEFAULT;
  const lines = text.split(/\r?\n/);
  TYPE_LIST = {};
  for (const stage of ['結合', '総合']) {
    const at = lines.findIndex(l => l.trim() === '## ' + stage);
    if (at < 0) fail(TYPE_FILE + ' が、章「' + stage + '」を持たない');
    let i = at + 1;
    while (i < lines.length && !/^## /.test(lines[i]) && !(/^\|/.test(lines[i]) && /^\|\s*-/.test(lines[i + 1] || ''))) i++;
    const head = i < lines.length && !/^## /.test(lines[i]) ? splitRow(lines[i]) : [];
    if (head.join('|') !== '種類|印|範囲と確かめること') fail(TYPE_FILE + ' の章「' + stage + '」の表の見出しが、「種類、印、範囲と確かめること」の 3 列でない');
    const rows = [];
    for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) {
      const r = splitRow(lines[i]);
      if (r.length !== 3 || r.some(c => !c)) fail(TYPE_FILE + ' の章「' + stage + '」の行「' + lines[i].trim() + '」が、値のある 3 個のセルを持たない');
      rows.push({ name: r[0], mark: r[1], sentence: r[2] });
    }
    if (!rows.length) fail(TYPE_FILE + ' の章「' + stage + '」の表が、行を持たない');
    if (new Set(rows.map(r => r.name)).size !== rows.length) fail(TYPE_FILE + ' の章「' + stage + '」の表の列「種類」に、同じ値の行がある');
    TYPE_LIST[stage] = rows;
  }
}

// テストベースのパスの一覧(「、」区切り)を配列にする
const splitBases = s => String(s || '').split('、').map(x => x.trim()).filter(Boolean);
const baseCount = s => splitBases(s).length;
// 文の中の「フォルダ/…/ファイル名.拡張子」は、ファイル名だけにする(フォルダの付いた場所は、「詳しい記録」の中だけに出す)
const stripDirs = s => String(s == null ? '' : s).replace(/(?:[^\s、。()()「」『』`<>|:/]+\/)+([^\s、。()()「」『』`<>|:/]+\.[A-Za-z0-9]+)(:\d+(?:-\d+)?)?/g, '$1$2');
// 実施した環境「<ブラウザの名前と版> / e2e <版>」を、ブラウザと E2E の道具に分ける。形が違う値は、全体をブラウザにする
const splitEnv = v => { const m = String(v || '').match(/^(.*?)\s*\/\s*(e2e.*)$/); return m ? { browser: m[1].trim(), tool: m[2].trim() } : { browser: String(v || '').trim(), tool: '' }; };
const baseName = p => String(p).replace(/^.*\//, '');
// テスト仕様書の名前。テストベースのファイル名から、フォルダと拡張子を除く。2 本以上のときは「<最初のファイル名> ほか <残りの本数> 本」
const specName = list => { const names = list.map(p => baseName(p).replace(/\.[^.]+$/, '')); return names.length >= 2 ? names[0] + ' ほか ' + (names.length - 1) + ' 本' : (names[0] || 'テストベースなし'); };
// 文の中のバッククォートで囲んだ字は、バッククォートを出さずに <code> にする。対にならない 1 字は消す。タグの中と <script>、<style> の中は変えない
const codeSpans = html => html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>)/).map((part, i) => (i % 2 ? part : part.replace(/`([^`]+)`/g, '<code class="so-code">$1</code>').replace(/`/g, ''))).join('');

// テストケースの JSON(検査済み)を、画面を作る関数が読む doc と、指摘の store に移す
function scenarioInfo(J, dir) {
  const file = J.シナリオのファイル;
  const names = {};
  const bizOf = {};
  const bizOrder = [];
  const cond = {};
  const prev = {};
  const result = {};
  let total = null;
  try {
    const S = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (Array.isArray(S.シナリオ)) {
      total = S.シナリオ.length;
      S.シナリオ.forEach(x => {
        if (!x || typeof x.ID !== 'string') return;
        if (typeof x.名前 === 'string') names[x.ID] = stripDirs(x.名前);
        const ct = x.条件の文 || (Array.isArray(x.条件) ? x.条件.map(c => c.値).join('・') : '');
        if (ct) cond[x.ID] = stripDirs(ct);
        // 業務の結果は、文字列の配列(1 件以上)。複数あるときは、読点でつなぐ
        const rs = (Array.isArray(x.業務の結果) ? x.業務の結果 : [x.業務の結果]).filter((r) => typeof r === 'string' && r !== '');
        if (rs.length) result[x.ID] = rs.map(stripDirs).join('、');
        if (Array.isArray(x.前のシナリオ) && x.前のシナリオ.length) prev[x.ID] = x.前のシナリオ.slice();
        if (typeof x.業務 === 'string' && x.業務 !== '') { bizOf[x.ID] = x.業務; if (!bizOrder.includes(x.業務)) bizOrder.push(x.業務); }
      });
    }
  } catch (e) { /* シナリオの JSON がないか読めないときは、ID と、テストケースが持つ業務だけを出す */ }
  // 業務の並びは、シナリオの JSON で最初に出る順。シナリオの JSON にない業務は、テストケースの順に後ろへ足す
  J.テストケース.forEach(c => { if (c.シナリオ && c.業務 && !(c.シナリオ in bizOf)) bizOf[c.シナリオ] = c.業務; if (c.業務 && !bizOrder.includes(c.業務)) bizOrder.push(c.業務); });
  const ids = [...new Set(J.テストケース.map(c => c.シナリオ).filter(Boolean))];
  ids.sort((a, b) => parseInt(a.slice(3), 10) - parseInt(b.slice(3), 10));
  if (total === null) total = ids.length;
  const hasBiz = J.テストケース.some(c => c.業務);
  return { file, html: 'シナリオ-' + J.工程 + '.html', total, names, cond, prev, result, ids, bizOf, bizOrder: hasBiz ? bizOrder : [], hasBiz };
}
function toDoc(J, file, dir) {
  const S = J.工程, N = J.節;
  const sd = stripDirs;
  const list = a => (a.length ? a.join('、') : 'なし');
  const tags = l => l.map(n => '仮-' + n).join(' ');
  const sentences = lines => lines.map(l => (/[。.]$/.test(l) ? l : l + '。')).join('');
  const cases = J.テストケース.map(c => {
    const r = c.結果, p = c.前提条件;
    const url = p.開始する画面.URL ? '(' + p.開始する画面.URL + ')' : '';
    const pre = [['実施する利用者', p.実施する利用者.役割 + ' ' + tags(p.実施する利用者.仮の番号)], ['開始する画面', p.開始する画面.名前 + url + ' ' + tags(p.開始する画面.仮の番号)], ['事前のデータ', p.事前のデータ.内容 + ' ' + tags(p.事前のデータ.仮の番号)]].map(([k, v]) => [k, sd(v).trim()]);
    return {
      id: c.ID, type: c.テストの種類 || '', method: c.実施方法 || '', target: sd(c.対象), viewpoint: sd(c.テスト観点), check: sd(c.確かめること), technique: c.テスト技法.length ? c.テスト技法.join('、') : 'なし',
      precondition: pre.map(x => x[0] + ': ' + x[1]).join(' '), preList: pre,
      prev: c.先に行うテストケース.length ? c.先に行うテストケース.join('、') : 'なし', preparation: sd(c.準備),
      stepList: c.手順.map(s => ({ step: sd(s.手順), expected: sd(s.期待結果) })),
      steps: c.手順.map((s, i) => (i + 1) + '. ' + s.手順).join(' '), expected: c.手順.map((s, i) => (s.期待結果 ? (i + 1) + '. ' + s.期待結果 : '')).filter(Boolean).join(' '),
      result: r.結果, actual: sd(sentences(r.実際の結果)), judge: sd(r.判定), date: r.実施日, tester: r.実施者, caseEnv: r.実施した環境,
      evidenceItems: r.証跡.map(e => ({ name: sd(e.名前), path: e.パス })), holdReason: r.保留の理由,
    };
  });
  const proposals = {};
  J.テストケース.forEach(c => { if (c.結果.修正の提案.length) proposals[c.ID] = c.結果.修正の提案.map(x => ({ from: sd(x.元の文), to: sd(x.直す案), why: x.根拠, ok: x.承認 })); });
  const st = N.今回の状態;
  const fmtCount = v => (v == null ? 'なし' : v + ' 件');
  const state = [
    ['回', st.回], ['前の回の md', st.前の回], ['調べた候補', st.調べた候補],
    ['この工程に影響のある指摘', list(st.この工程に影響のある指摘)], ['消えた指摘', list(st.消えた指摘)], ['増えた指摘', list(st.増えた指摘)], ['残った指摘', list(st.残った指摘)],
    ['仮に決めた点の件数', '前の回 ' + fmtCount(st.仮に決めた点の件数.前の回) + '、今回 ' + fmtCount(st.仮に決めた点の件数.今回)],
    ['追加したテストケース', list(st.追加したテストケース)], ['消したテストケース', list(st.消したテストケース)],
    ['中身が変わったテストケース', st.中身が変わったテストケース.length ? st.中身が変わったテストケース.map(x => x.ID + '(' + x.作り直した列.join('、') + ')').join('、') : 'なし'],
    ['これまでに振った最大の番号', 'テストケース ' + st.これまでに振った最大の番号.TC + '、仮 ' + st.これまでに振った最大の番号.仮],
  ];
  const coverage = N.網羅.map(x => [sd(x.確かめるべきもの), x.種類, x.テストケース.join('、'), x.網羅, sd(x.確かめていない理由)]);
  // シナリオのファイル(トップの任意の欄)を持つ JSON だけ、一覧に列「シナリオ」と絞り込みの選択を出す。
  // 同じフォルダの シナリオ-<工程>.json があれば、シナリオの名前と件数をそこから読む。なければ、ID だけと、テストケースが持つシナリオの数にする
  const scn = J.シナリオのファイル ? scenarioInfo(J, dir) : null;
  if (scn) cases.forEach((c, i) => { c.scenario = J.テストケース[i].シナリオ || ''; c.biz = J.テストケース[i].業務 || ''; });
  const trace = N.トレーサビリティ.map(x => [x.ファイル + ':' + x.開始行 + (x.終了行 !== x.開始行 ? '-' + x.終了行 : ''), sd(x.原文), x.扱い, x.決まり ? x.決まり.番号 + ' ' + sd(x.決まり.文) : '', x.挙げた人, x.テストケース.length ? x.テストケース.join('、') : 'なし', sd(x.期待結果の導き方か理由)]);
  const techs = N.テスト技法の選定.map(x => [sd(x.テスト条件)].concat(TECHS.map(t => { const v = x.技法[t]; return v.判定 + ': ' + sd(v.理由) + (v.指摘 ? '(' + v.指摘 + ')' : ''); })));
  const tmp = N.仮に決めた点.map(x => ['仮-' + x.番号, sd(x.テストベースのどこが読めなかったか), sd(x.仮に決めた中身), sd(x.確かめる相手), x.指摘 || 'なし']);
  const heads = N.見出しの分け方.map(x => [x.ファイル, sd(x.見出し), x.分け方, sd(x.決め手になった文), x.指摘 || 'なし']);
  const missing = { rows: N.足りない箇所.map(x => [(x.種類 === '観点表のマス' ? '' : x.種類 + ': ') + sd(x.名前), sd(x.テストベースのどこに書かれていなかったか), sd(x.確かめる相手), x.指摘]) };
  const outScope = { head: ['範囲の外と決めたもの', '理由'], rows: N.テストしない範囲.map(x => [sd(x.範囲の外と決めたもの), sd(x.理由)]) };
  const read = [
    { head: ['テストベースのファイル', '行の数', '読んだ行の範囲'], rows: N.読んだ範囲.ファイル.map(x => [x.テストベースのファイル, String(x.行の数), x.読んだ行の範囲]) },
    { head: ['候補', '書かれている所', '中身の濃さ', '扱い'], rows: N.読んだ範囲.候補.map(x => [sd(x.名前), x.出典.map(o => baseName(o.ファイル) + '(' + sd(o.見出し) + '、' + o.行の範囲 + ')').join('、'), x.中身の濃さ, x.扱い]) },
  ];
  const doc = { stage: S, file, base: J.テストベース.join('、'), bases: J.テストベース.slice(), range: sd(J.確かめる範囲), env: J.テスト環境, cases, proposals, state, coverage, trace, techs, tmp, heads, missing, outScope, read, scn };
  const findings = N.テストベースへの指摘.map(x => ({ n: x.番号, no: '指摘-' + x.番号, kind: x.種類, place: sd(x.場所), problem: sd(x.問題), fix: sd(x.直し方の案), ask: sd(x.確かめる相手), file: x.ファイル, line: x.行, impacts: { [S]: sd(x.影響) } })).sort((a, b) => a.n - b.n);
  return { doc, store: { next: findings.length + 1, bases: J.テストベース.slice(), updated: {}, findings } };
}

// 「TC-001〜TC-004」「指摘-1〜指摘-9」を 1 件ずつに広げる
function expand(s, prefix) {
  const re = new RegExp(prefix + '(\\d+)(?:〜' + prefix + '(\\d+))?', 'g');
  const out = [];
  let m;
  while ((m = re.exec(String(s)))) {
    const a = +m[1], b = m[2] ? +m[2] : a, w = m[1].length;
    for (let n = a; n <= b && out.length < 500; n++) out.push(prefix + (prefix === 'TC-' ? String(n).padStart(w, '0') : n));
  }
  return out;
}
// 長いパスは、フォルダの部分を「…」で縮め、ファイルの名前を残す(違いが名前にあるので、末尾を切らない。全文は title で出す)
const pathHtml = f => { f = String(f); return '<span class="path" title="' + esc(f) + '"><span class="pbase">' + esc(f.slice(f.lastIndexOf('/') + 1)) + '</span></span>'; };
const tcId = (stage, id) => stage + '-' + id.toLowerCase();
// 今の工程の md にあるテストケースの ID(ない ID は、リンクにせず、印を付ける)
let CUR_IDS = new Set();
const tcA = (stage, id) => CUR_IDS.has(id) ? '<a class="mono" href="#' + tcId(stage, id) + '">' + id + '</a>' : '<span class="mono miss" title="この JSON にないテストケース">' + id + '</span>';
const tcLinks = (stage, s) => expand(s, 'TC-').map(id => tcA(stage, id)).join(' ');
const fLinks = s => esc(s).replace(/指摘-\d+/g, n => '<a href="#' + n + '">' + n + '</a>');
// 文の中の TC-番号、仮-番号、「画面の外:」に印を付ける
function rich(s, stage) {
  return esc(s)
    .replace(/TC-\d+/g, id => stage ? tcA(stage, id) : id)
    .replace(/指摘-\d+/g, n => '<a href="#' + n + '">' + n + '</a>')
    .replace(/仮-\d+/g, t => '<span class="tmp">' + t + '</span>')
    .replace(/画面の外:/g, '<span class="off">画面の外</span>').replace(/\s*外した項目: /g, '<br><span class="off">外した項目</span> ');
}
function numbered(s) {
  const map = new Map();
  const parts = String(s).split(/\s(?=\d+\.\s)/);
  for (const p of parts) { const m = p.match(/^(\d+)\.\s*(.*)$/); if (m) map.set(+m[1], m[2]); }
  return map;
}
const resultOf = c => c.result || '実行前', RESULT_KIND = [['合格', /^合格$/, 'r-pass'], ['不合格', /^不合格/, 'r-fail'], ['保留', /^保留/, 'r-hold']], resultKind = c => RESULT_KIND.find(k => k[1].test(c.result || '')) || ['実行前', null, 'r-none'];

// 実際の結果と証跡の文を、人向けの文と、ファイルの場所の一覧に分ける。
// 場所(work/results/all-1/report.json、trace.md:61)は文から抜き、バッククォートで囲まれた別の字はコードの見た目で出し、
// 文は句点(。)のあとで 1 文ずつの行に分ける。dropProposal が真のときは、文「テストケースの修正の提案(…)」を出さない(モーダルの上の修正の提案と同じことなので)
const FILE_EXT = 'md|json|js|mjs|cjs|html|css|txt|csv|png|jpg|log|yml|yaml|ts|tsx|sql|sh';
const PATH_CH = '[^\\s、。,()()「」『』`<>|:]';
const PATH_SRC = PATH_CH + '+\\.(?:' + FILE_EXT + ')(?::\\d+(?:-\\d+)?)?';
const PATH_ONLY = new RegExp('^' + PATH_SRC + '$'), PATH_IN_TEXT = new RegExp(PATH_SRC + '(?:\\s*(?:から|[をにでのとへはが]))?', 'g');
const PROPOSAL_SENTENCE = new RegExp(PROPOSAL + '(?:[((][^))]*[))])?[。.]?', 'g');
function human(s, dropProposal) {
  let t = String(s == null ? '' : s);
  if (dropProposal) t = t.replace(PROPOSAL_SENTENCE, '');
  const paths = [], codes = [];
  t = t.replace(/`([^`]+)`/g, (_, inner) => {
    if (PATH_ONLY.test(inner.trim())) { paths.push(inner.trim()); return ''; }
    codes.push(inner);
    return '\u0000' + (codes.length - 1) + '\u0000';
  });
  t = t.replace(PATH_IN_TEXT, m => { paths.push(m.replace(/\s*(?:から|[をにでのとへはが])$/, '')); return ''; });
  t = t.replace(/[((]\s*[))]|「\s*」/g, '').replace(/\s{2,}/g, ' ').replace(/([。、])\1+/g, '$1').replace(/、([。])/g, '$1').replace(/^[。、\s]+/, '').trim();
  const lines = t.split(/(?<=。)/).map(x => x.trim()).filter(x => x && x !== '。');
  const html = lines.map(x => '<span class="sent">' + esc(x).replace(/\u0000(\d+)\u0000/g, (_, i) => '<code class="so-code">' + esc(codes[+i]) + '</code>') + '</span>').join('');
  return { html, paths };
}

// 値が無い欄の「–」。字そのものは CSS(.dash::after)で出し、文の中に「-」だけの値を置かない
const DASH = '<span class="dash"></span>';
const notRun = c => String(c.actual || '').startsWith(NOT_RUN);
const notRunMark = c => notRun(c) ? '<span class="notrun">実行していない</span>' : '';
const pill = c => '<span class="pill ' + resultKind(c)[2] + '">' + resultKind(c)[0] + '</span>';
const FILTERS = ['すべて', '合格', '不合格', '保留', '実行前'];

// 一覧の上の集計と数え方の文。箱は、どれも同じ並び(見出し、数、割合)にし、数え方の説明は箱の並びの下に 1 行で書く
function summaryHtml(cases) {
  const all = cases.length;
  const n = k => cases.filter(c => resultKind(c)[0] === k).length;
  const [pass, fail, hold, none] = FILTERS.slice(1).map(n);
  const rate = (a, b) => b ? Math.round(a / b * 100) + '%' : 'なし';
  const box = (label, num, sub) => '<div class="kpi" data-stat="' + label + '"><div class="lbl">' + label + '</div><div class="num">' + num + '</div><div class="sub">' + sub + '</div></div>';
  const count = (label, k) => box(label, k + ' <small>件</small>', '全件の ' + rate(k, all));
  return '<div class="kpis sum">' + count('全件', all) + count('合格', pass) + count('不合格', fail) + count('保留', hold) + count('実行前', none)
    + box('消化率', rate(pass + fail, all), (pass + fail) + ' / ' + all + ' 件') + box('合格率', rate(pass, pass + fail), pass + ' / ' + (pass + fail) + ' 件') + '</div>'
    + '<p class="note">消化率は、(合格 + 不合格)÷ 全件。合格率は、合格 ÷(合格 + 不合格)。</p>' + envLine(cases);
}
// 集計の箱の下の「実施した環境」の 1 行。結果の入った行(実施した環境が空でない行)が無いときは出さない。ブラウザが行によって違うときは、モーダルを見るよう出す
function envLine(cases) {
  const envs = cases.map(c => splitEnv(c.caseEnv)).filter(e => e.browser);
  if (!envs.length) return '';
  const browsers = new Set(envs.map(e => e.browser)), tools = new Set(envs.map(e => e.tool));
  const text = browsers.size === 1 && tools.size === 1 ? envs[0].browser + (envs[0].tool ? ' / ' + envs[0].tool : '') : '行ごとに違う(モーダルのブラウザの欄を見る)';
  return '<p class="note" data-env-line>実施した環境: ' + esc(text) + '</p>';
}

// 絞り込みのボタンと、テストケースの一覧の表
// scn は、シナリオのファイルを持つ JSON だけが渡す。あるときだけ、列「シナリオ」と、シナリオで絞り込む選択を出す
// tx は、テストの種類を持つ結合と総合の JSON だけが渡す。あるときだけ、列「種類」と、種類の件数付きの切り替えを出す(実施方法の列と、総合の条件の列は、tx の持つ値で決める)
function listHtml(S, cases, scn, tx) {
  const buttons = FILTERS.map((f, i) => '<button type="button" class="fbtn" data-f="' + f + '" aria-pressed="' + (i === 0) + '">' + f + ' ' + (i ? cases.filter(c => resultKind(c)[0] === f).length : cases.length) + '</button>').join('');
  const biz = scn && scn.hasBiz;
  const bizN = Object.fromEntries((biz ? scn.bizOrder : []).map(k => [k, cases.filter(c => c.biz === k).length]));
  const scnLabel = id => id + (scn && scn.names[id] ? ' ' + scn.names[id] : '');
  const picks = scn ? '<div class="scn-picks">'
    + (biz ? '<label class="scn-pick">業務 <select class="scn-select biz-select" aria-label="業務で絞り込む"><option value="">すべて</option>' + scn.bizOrder.map(k => '<option value="' + esc(k) + '">' + esc(k + '(' + bizN[k] + ')') + '</option>').join('') + '</select></label>' : '')
    + '<label class="scn-pick">シナリオ <select class="scn-select sc-select" aria-label="シナリオで絞り込む"><option value="">すべて</option>' + scn.ids.map(id => '<option value="' + esc(id) + '" data-biz="' + esc(scn.bizOf[id] || '') + '">' + esc(scnLabel(id)) + '</option>').join('') + '</select></label></div>' : '';
  const typePills = tx ? '<div class="tpills" role="group" aria-label="種類で絞り込む"><span class="lbl">種類</span><button type="button" class="tbtn" data-t="" aria-pressed="true">すべて ' + cases.length + '</button>'
    + tx.list.map(x => '<button type="button" class="tbtn" data-t="' + esc(x.name) + '" aria-pressed="false">' + esc(x.short) + ' ' + x.count + '</button>').join('') + '</div>' : '';
  const typeOf = c => (tx ? tx.list.find(x => x.name === c.type) : null);
  const typeCell = c => { const x = typeOf(c); return x ? '<span class="tpill"><span class="ticon ti-' + x.idx + '">' + esc(x.mark) + '</span> ' + esc(x.short) + '</span>' : DASH; };
  const condCell = c => (scn && scn.cond[c.scenario]) ? esc(scn.cond[c.scenario]) : DASH;
  // 総合で、すべてのテストケースのシナリオが業務の結果を持つときだけ、列の名前を「確かめる業務の結果」にし、シナリオの業務の結果を出す。ほかは、列の名前を「確かめること」にし、テストケースの確かめることを出す
  const resCol = !!(tx && S === '総合' && scn && cases.length && cases.every(c => scn.result[c.scenario]));
  const checkCell = c => (resCol ? esc(scn.result[c.scenario]) : esc(c.check)) + (tx && S === '総合' && scn && scn.prev[c.scenario] ? ' <span class="prevsc">(前のシナリオ: ' + scn.prev[c.scenario].map(esc).join('、') + ')</span>' : '');
  // 列の定義。1 列が、見出し、1 行のセルを作る関数、セルの class を持つ。欄がないときは、その列を出さない
  const cols = [
    { h: 'ID', c: c => '<a class="mono" href="#' + esc(tcId(S, c.id)) + '">' + esc(c.id) + '</a>', cls: 'nw' },
    ...(tx ? [{ h: '種類', c: typeCell, cls: 'nw c-type' }] : []),
    ...(biz ? [{ h: '業務', c: c => esc(c.biz), cls: 'nw c-biz' }] : []),
    ...(scn ? [{ h: 'シナリオ', c: c => esc(c.scenario), cls: 'nw c-scn mono' }] : []),
    ...(tx && tx.cond ? [{ h: '条件の組み合わせ', c: condCell, cls: 'c-cond' }] : []),
    { h: resCol ? '確かめる業務の結果' : '確かめること', c: checkCell, cls: 'ck' },
    ...(tx && tx.method ? [{ h: '実施方法', c: c => (c.method ? esc(c.method) : DASH), cls: 'nw c-method' }] : []),
    { h: '結果', c: pill, cls: 'nw c-res' },
    { h: '実施日', c: c => esc(c.date), cls: 'nw c-date' },
    { h: '実施者', c: c => esc(c.tester), cls: 'nw c-tester' },
  ];
  const row = c => '<tr class="tc-row" data-kind="' + resultKind(c)[0] + '"' + (tx ? ' data-type="' + esc(c.type) + '"' : '') + (scn ? ' data-scn="' + esc(c.scenario) + '"' + (biz ? ' data-biz="' + esc(c.biz) + '"' : '') : '') + ' data-case="' + esc(tcId(S, c.id)) + '">' + cols.map(x => '<td' + (x.cls ? ' class="' + x.cls + '"' : '') + '>' + x.c(c) + '</td>').join('') + '</tr>';
  const body = biz
    ? scn.bizOrder.filter(k => bizN[k] > 0).map(k => '<tbody class="biz-group" data-biz="' + esc(k) + '"><tr class="biz-head"><th colspan="' + cols.length + '">' + esc(k) + ' <span class="biz-n">' + bizN[k] + '</span> 件</th></tr>' + cases.filter(c => c.biz === k).map(row).join('') + '</tbody>').join('')
      + (cases.some(c => !c.biz) ? '<tbody class="biz-group" data-biz=""><tr class="biz-head"><th colspan="' + cols.length + '">業務なし <span class="biz-n">' + cases.filter(c => !c.biz).length + '</span> 件</th></tr>' + cases.filter(c => !c.biz).map(row).join('') + '</tbody>' : '')
    : '<tbody>' + cases.map(row).join('') + '</tbody>';
  return typePills + picks + '<div class="filters" role="group" aria-label="結果で絞り込む">' + buttons + '</div>'
    + '<p class="sub">表示 <b class="shown">' + cases.length + '</b> 件(全 ' + cases.length + ' 件)</p>'
    + '<div class="scroll tlist"><table class="mx tcl' + (S === '単体' ? '' : ' tfit') + '" data-sec="一覧"><thead><tr>' + cols.map(x => '<th>' + x.h + '</th>').join('') + '</tr></thead>' + body + '</table></div>'
    + '<p class="sub none-row"' + (cases.length ? ' hidden' : '') + '>この結果のテストケースはありません</p>';
}

// 保留の理由は、「テストケースの修正の提案がある」「設計書への質問がある」の文だけを出し、ファイルの名前を出さない。
// 修正の提案の根拠は、人が読める文を出し、根拠の中のファイルの場所は、paths に集めて「詳しい記録」の中に出す
const HOLD_SENTENCES = ['テストケースの修正の提案がある', '設計書への質問がある'];
function holdHtml(c, proposals, paths) {
  const list = Object.prototype.hasOwnProperty.call(proposals, c.id) ? proposals[c.id] : [];
  const isHold = resultKind(c)[0] === '保留';
  if (!isHold && !list.length) return '';
  // 保留の理由の文は、「テストケースの修正の提案がある」「設計書への質問がある」だけを出す。どちらにも当たらない理由は、人が読める文にして出す
  const text = String(c.holdReason || '');
  const known = HOLD_SENTENCES.filter(k => text.includes(k) || (k === HOLD_SENTENCES[0] && list.length > 0));
  const reasons = known.length ? known.map(k => '<span class="sent">' + k + '。</span>').join('') : human(text).html;
  const items = list.map(p => {
    const why = human(p.why);
    paths.push(...why.paths);
    return '<dl class="prop">' + [['元の文', esc(p.from)], ['直す案', esc(p.to)], ['根拠', why.html || 'なし'], ['承認', esc(p.ok)]].map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
  }).join('');
  // モーダルの上の欄の表の中の、結果の行と前提条件の行の間に置く行のまとまり
  return '<tbody class="hold" data-box="hold" data-so-keep>' + (isHold ? kvRow('保留の理由', (reasons || 'なし') + (notRun(c) ? human(c.actual).html : '')) : '') + kvRow(PROPOSAL, items || 'なし') + '</tbody>';
}
// モーダルの欄の表(左の列に欄の名前、右の列に値)の 1 行と、表。列の幅は、colgroup の 1 列目(.kc)で揃える
const kvRow = (k, v, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th>' + k + '</th><td>' + v + '</td></tr>';
const kvTable = (cls, body) => '<table class="kv ' + cls + '"><colgroup><col class="kc"><col></colgroup>' + body + '</table>';
// 期待結果を、確かめる所ごとに分ける。文(「。」まで。括弧の中の「。」では切らない)ごとに 1 つにし、
// 1 つの文の中に「」で囲んだ名前が 4 つ以上続く(間に何も無いか、「、」だけ)ときは、続く所を「次の <個数> 個」に置き換え、名前を names に並べる。字は変えない
const NAME_RUN = /「[^「」]*」(?:、?「[^「」]*」){3,}/;
function splitExpected(s) {
  const out = [];
  let cur = '', depth = 0;
  for (const ch of String(s == null ? '' : s)) {
    cur += ch;
    if ('「『（(['.includes(ch)) depth++;
    else if ('」』）)]'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (ch === '。' && depth === 0) { out.push(cur); cur = ''; }
  }
  out.push(cur);
  return out.map(t => t.trim()).filter(Boolean).map(t => {
    const m = t.match(NAME_RUN);
    if (!m) return { text: t, names: null };
    const names = m[0].match(/「[^「」]*」/g).map(x => x.slice(1, -1));
    return { text: t.slice(0, m.index) + '次の ' + names.length + ' 個' + t.slice(m.index + m[0].length), names };
  });
}


function renderStage(doc, bases, store) {
  const S = doc.stage;
  // 項目 1 つの画面。題名と 1 文の説明と本文だけを持つ
  const page = (v, title, lead, body, pre) => '<section class="view" id="' + v + '-' + esc(S) + '" hidden>' + (pre || '') + '<div class="sec so-card"><div class="crumb">' + esc(S) + '</div><h1>' + title + '</h1><p class="lead">' + lead + '</p>' + body + '</div></section>';
  CUR_IDS = new Set(doc.cases.map(c => c.id));
  const R = t => rich(t, S);
  const L = t => tcLinks(S, t);
  const st = Object.fromEntries((doc.state || []).map(r => [r[0], r[1]]));
  const tmpRows = doc.tmp;
  const tmpById = Object.fromEntries(tmpRows.map(r => [r[0], r]));
  const others = tmpRows.filter(r => r[3] !== TESTER);
  const byAsk = {};
  others.forEach(r => { byAsk[r[3]] = (byAsk[r[3]] || 0) + 1; });
  const tester = tmpRows.length - others.length;
  const affected = st['この工程に影響のある指摘'] ? expand(st['この工程に影響のある指摘'], '指摘-') : null;
  const resultCounts = {};
  doc.cases.forEach(c => { resultCounts[resultKind(c)[0]] = (resultCounts[resultKind(c)[0]] || 0) + 1; });

  // ---------- テストの種類(結合と総合で、テストケースが欄 テストの種類 を持つときだけ) ----------
  const typed = S !== '単体' && doc.cases.some(c => c.type);
  const methodN = typed && S === '結合' && doc.cases.some(c => c.method);
  const tx = typed ? (() => {
    const known = TYPE_LIST[S] || [];
    const names = known.map(x => x.name).concat([...new Set(doc.cases.map(c => c.type).filter(n => n && !known.some(x => x.name === n)))]);
    const list = names.map((name, idx) => {
      const k = known.find(x => x.name === name), cs = doc.cases.filter(c => c.type === name);
      const res = {};
      ['合格', '不合格', '保留', '実行前'].forEach(r => { res[r] = cs.filter(c => resultKind(c)[0] === r).length; });
      return { name, idx: idx % 4, short: shortType(name), mark: k ? k.mark : name.slice(0, 1), sentence: k ? k.sentence : '', count: cs.length, res, methods: [...new Set(cs.map(c => c.method).filter(Boolean))] };
    }).filter(x => x.count > 0);
    return { list, method: methodN, cond: S === '総合' };
  })() : null;
  if (tx && tx.cond && !(doc.scn && Object.keys(doc.scn.cond).length)) tx.cond = false;
  const sv = STAGE_VIEW[S];
  const RESN = ['合格', '不合格', '保留', '実行前'];
  const typeCards = tx ? '<div class="sec so-card tcards-sec" data-scope="types"><div class="cards-head"><h2>テストの種類</h2><span class="sub">' + tx.list.length + ' つのテストの種類ごとに、件数と進み具合を出す。押すと、その種類だけに絞る。</span></div><div class="tcards" data-so-keep>'
    + tx.list.map(x => '<button type="button" class="tcard" data-t="' + esc(x.name) + '" aria-pressed="false"><span class="tc-head"><span class="ticon ti-' + x.idx + '">' + esc(x.mark) + '</span><b class="tc-name">' + esc(x.name) + '</b></span>'
      + (x.sentence ? '<span class="tc-sent">' + esc(x.sentence) + '</span>' : '')
      + '<span class="tc-foot"><span class="tc-n">' + x.count + ' <small>件</small></span>' + (x.methods.length ? '<span class="mpill">' + esc(x.methods.join('・')) + '</span>' : '') + '</span>'
      + '<span class="pbar" aria-hidden="true">' + RESN.map((r, j) => x.res[r] ? '<span class="pb pb' + j + '" style="width:' + (x.res[r] / x.count * 100).toFixed(2) + '%"></span>' : '').join('') + '</span>'
      + '<span class="tc-res">' + RESN.map(r => r + ' ' + x.res[r]).join('・') + '</span></button>').join('') + '</div></div>' : '';
  const typeTable = tx ? '<h3 class="biz-h">テストの種類ごとの件数と結果</h3><div class="scroll"><table class="mx" data-sec="種類ごとの件数"><thead><tr><th>種類</th><th>件数</th>' + RESN.map(k => '<th>' + k + '</th>').join('') + '</tr></thead><tbody>'
    + tx.list.map(x => '<tr><td>' + esc(x.name) + '</td><td class="num">' + x.count + '</td>' + RESN.map(r => '<td class="num">' + x.res[r] + '</td>').join('') + '</tr>').join('')
    + '<tr class="total"><td>合計</td><td class="num">' + doc.cases.length + '</td>' + RESN.map(r => '<td class="num">' + (resultCounts[r] || 0) + '</td>').join('') + '</tr></tbody></table></div>' : '';

  // ---------- 今回の状態 ----------
  const first = /^1 回目/.test(st['回'] || '');
  const list = k => (st[k] && st[k] !== 'なし') ? expand(st[k], '指摘-') : [];
  const stageFindings = store.findings.filter(x => x.impacts[S]);
  const kindN = k => stageFindings.filter(x => x.kind === k).length;
  const aff = stageFindings.length;
  const moveRowsAll = doc.coverage.filter(r => r[1] === MOVE_KIND);
  const flowCount = new Set(moveRowsAll.map(r => splitMove(r[0]).flow)).size;
  const targetCount = new Set(doc.cases.map(c => c.target)).size;
  let nextText;
  if (aff && others.length) nextText = 'この工程に影響のある指摘が ' + aff + ' 件、テストを行う人以外に確かめる仮に決めた点が ' + others.length + ' 件残っている。テストベースを直して、もう一度流す。';
  else if (aff) nextText = 'この工程に影響のある指摘が ' + aff + ' 件残っている。テストベースを直すか、今回は直さないと決めて、もう一度流す。';
  else if (others.length) nextText = 'テストを行う人以外に確かめる仮に決めた点が ' + others.length + ' 件残っている。確かめる相手に聞いてテストベースを直し、もう一度流す。';
  else nextText = 'この工程に影響のある指摘は 0 件で、テストを行う人以外に確かめる仮に決めた点も 0 件。確定してよいかを、確認する人が決める。';
  const kpi = (label, n, sub, warn) => '<div class="kpi' + (warn ? ' warn' : '') + '"><div class="lbl">' + label + '</div><div class="num">' + n + ' <small>件</small></div><div class="sub">' + sub + '</div></div>';
  const resultText = ['合格', '不合格', '保留', '実行前'].map(k => k + ' ' + (resultCounts[k] || 0)).join('・');
  const diffKeys = [['消えた指摘', 'gone'], ['増えた指摘', 'new'], ['残った指摘', '']];
  const diffHtml = first ?'<p class="sub">前の回との差: なし(この工程の 1 回目)</p>'
    : '<div class="diff"><span class="lbl">前の回との差</span>' + diffKeys.map(([k, c]) => '<span class="dchip ' + c + '">' + k + ' <b>' + list(k).length + '</b></span>').join('') + '<span class="dchip">仮に決めた点 <b>' + esc(st['仮に決めた点の件数'] || '') + '</b></span></div>'
      + (diffKeys.some(([k]) => list(k).length) ? '<p class="small">' + diffKeys.filter(([k]) => list(k).length).map(([k]) => esc(k.replace('指摘', '')) + ': ' + (k === '消えた指摘' ? esc(st[k]) : fLinks(st[k]))).join('。') + '。消えた指摘は、テストベースが直ったもの。増えた指摘は、新しく見つかったもの。</p>' : '');
  const tcDiffKeys = [['追加したテストケース', 'new'], ['消したテストケース', 'gone'], ['中身が変わったテストケース', 'new']];
  const tcDiffIds = k => (st[k] && st[k] !== 'なし') ? (String(st[k]).match(/TC-\d+/g) || []) : [];
  const tcDiffHtml = (first || !tcDiffKeys.some(([k]) => st[k])) ? '' : '<div class="diff"><span class="lbl">テストケースの前の回との差</span>' + tcDiffKeys.map(([k, c]) => '<span class="dchip ' + c + '">' + k.replace('テストケース', '') + ' <b>' + tcDiffIds(k).length + '</b></span>').join('') + '</div>'
    + (tcDiffKeys.some(([k]) => tcDiffIds(k).length) ? '<p class="small">' + tcDiffKeys.filter(([k]) => tcDiffIds(k).length).map(([k]) => esc(k) + ': ' + (k === '消したテストケース' ? esc(st[k]) : esc(st[k]).replace(/TC-\d+/g, id => tcA(S, id)))).join('。') + '。追加したテストケースと中身が変わったテストケースは、承認し直す。中身が変わったテストケースの括弧は、作り直した列。消したテストケースは、この JSON にないので、リンクにしない。</p>' : '');
  // 範囲の枠(今回の状態の一番上)と、範囲の帯(テストケースの上)
  const scopeName = specName(doc.bases), stageTest = esc(S) + 'テスト';
  const scopeCard = '<div class="sec so-card scope" data-scope="card"><div class="scope-head"><span class="lbl">このテスト仕様書の範囲</span><h2 class="scope-name">' + esc(scopeName) + '</h2><span class="pill">' + stageTest + '</span></div>'
    + '<dl class="scope-fields"><div><dt>テストベース</dt><dd>' + doc.bases.map(b => '<span class="path-line">' + esc(baseName(b)) + '</span>').join('') + '</dd></div><div><dt>回</dt><dd>' + esc(st['回'] || 'なし') + '</dd></div><div><dt>テスト環境</dt><dd>' + (doc.env ? esc(doc.env) : 'まだ流していない') + '</dd></div></dl>'
    + '<div class="scope-range"><div class="lbl">確かめる範囲</div><p>' + (doc.range ? esc(doc.range) : 'なし') + '</p></div></div>';
  const scopeBand = '<div class="sec so-card scopebar"' + (sv ? ' data-stg="' + sv.cls + '"' : '') + ' data-scope="band"><b class="sb-name">' + esc(scopeName) + '</b><span class="pill' + (sv ? ' stg-pill' : '') + '">' + stageTest + '</span>' + (doc.scn
    ? '<span class="sb-files">元にしたシナリオ: ' + esc(doc.scn.file) + '(シナリオ ' + doc.scn.total + ' 件)</span>'
    : '<span class="sb-files">' + doc.bases.map(b => esc(baseName(b))).join('、') + '</span><a class="sb-link" href="#state-' + esc(S) + '">確かめる範囲を見る</a>')
    + (sv ? '<span class="sb-view"><b>このテストで見ること:</b> ' + esc(sv.view) + '</span>' : '') + '</div>';
  // 業務ごとの件数と結果の内訳の表(シナリオのファイルと業務を持つ JSON だけ)
  const RES = ['合格', '不合格', '保留', '実行前'];
  const bizTable = doc.scn && doc.scn.hasBiz ? '<h3 class="biz-h">業務ごとの件数と結果</h3><div class="scroll"><table class="mx" data-sec="業務ごとの件数"><thead><tr><th>業務</th><th>テストケース</th>' + RES.map(k => '<th>' + k + '</th>').join('') + '</tr></thead><tbody>'
    + doc.scn.bizOrder.concat(doc.cases.some(c => !c.biz) ? [''] : []).map(k => { const cs = doc.cases.filter(c => c.biz === k); return cs.length ? '<tr><td>' + esc(k || '業務なし') + '</td><td class="num">' + cs.length + '</td>' + RES.map(r => '<td class="num">' + cs.filter(c => resultKind(c)[0] === r).length + '</td>').join('') + '</tr>' : ''; }).join('')
    + '<tr class="total"><td>合計</td><td class="num">' + doc.cases.length + '</td>' + RES.map(r => '<td class="num">' + (resultCounts[r] || 0) + '</td>').join('') + '</tr></tbody></table></div>' : '';
  const statePage = page('state', '今回の状態', esc(nextText),
    '<div class="kpis">' + kpi('テストケース', doc.cases.length, doc.scn ? 'シナリオ ' + doc.scn.total + ' 件から' : S === '結合' && flowCount ? '業務の流れ ' + flowCount + ' 本から' : '対象 ' + targetCount + ' 個から')
    + kpi('この工程に影響のある指摘', aff, '欠落 ' + kindN('欠落') + '・矛盾 ' + kindN('矛盾') + '・曖昧 ' + kindN('曖昧'), aff > 0)
    + kpi('仮に決めた点', tmpRows.length, '決めた仮 ' + tmpRows.filter(r => /^決めた: /.test(r[2])).length + ' 件・まだ決まっていない仮 ' + tmpRows.filter(r => !/^決めた: /.test(r[2])).length + ' 件<br>確かめる相手: ' + Object.entries(byAsk).map(([k, v]) => esc(k) + ' ' + v).concat(TESTER + ' ' + tester).join('・'), others.length > 0)
    + kpi('結果', doc.cases.length, resultText) + '</div>' + typeTable + bizTable + diffHtml + tcDiffHtml
    + '<p class="small">' + ((st['前の回の md'] || 'なし') === 'なし' ? '前の回はない。' : '前の回がある。') + '調べた候補は、' + esc(st['調べた候補'] || '') + '。' + (st['これまでに振った最大の番号'] ? 'これまでに振った最大の番号は、' + esc(st['これまでに振った最大の番号']) + '(次の回の新しいテストケースと仮に決めた点は、この次の番号から振り、消した番号は使い回さない)。' : '') + '</p>'
    + '<p class="note">終わりの条件は 2 つ。1: この工程に影響のある指摘が 0 件か、残りのすべてを「今回は直さない」と決めた(スキルはこの決定を記録しないので、件数から引かない。影響の欄に「この工程のテストケースは当たらない」と書いた指摘も、件数に入る)。2: テストを行う人以外に確かめる仮に決めた点が 0 件。この画面は、確定してよいかを判定しない。</p>', scopeCard);

  // ---------- テストケースの一覧と、モーダルの中身 ----------
  const details = doc.cases.map(c => {
    const expHtml = e => { const parts = splitExpected(e); return parts.map((p, i) => '<div class="exp-line' + (i > 0 && parts[i - 1].names ? ' after-list' : '') + '">' + R(p.text) + (p.names ? '<ul class="exp-names">' + p.names.map(n => '<li>' + R(n) + '</li>').join('') + '</ul>' : '') + '</div>').join(''); };
    const rows = c.stepList.map((s, i) => '<tr><td class="mono dim">' + (i + 1) + '</td><td>' + R(s.step) + '</td><td>' + (s.expected ? expHtml(s.expected) : '<span class="faint">この手順では見ない</span>') + '</td></tr>').join('');
    const used = [...new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])];
    const tmpHtml = used.length ? '<div class="tmpbox"><div class="lbl warn">仕様に書かれていない点(このテストケースで仮に決めたこと)</div><ul>' + used.map(t => {
      const r = tmpById[t];
      return '<li><span class="tmp">' + t + '</span> ' + (r ? esc(r[1]) + '。' + esc(r[2]) + '。<span class="sub">確かめる相手: ' + esc(r[3]) + (r[4] && r[4] !== 'なし' ? '(' + fLinks(r[4]) + ')' : '') + '</span>' : '<span class="sub">節「仮に決めた点」にない</span>') + '</li>';
    }).join('') + '</ul></div>' : '';
    const dash = v => v ? esc(v) : 'なし';
    const empty = v => (v ? esc(v) : '');
    const env = splitEnv(c.caseEnv);
    // ブラウザの欄: 実行前の行は空、流したのに記録が取れなかった行は「記録なし」
    const browserCell = env.browser ? esc(env.browser) : (c.result === '合格' || c.result === '不合格' ? '記録なし' : '');
    const holdPaths = [];
    const hold = holdHtml(c, doc.proposals, holdPaths);
    const act = human(c.actual);
    const files = [...new Set([...act.paths, ...holdPaths, ...c.evidenceItems.map(e => e.path)])];
    const humanDd = h => h.html || 'なし';
    // 同じ名前のリンクが 2 つ以上あるときだけ、名前の後ろに、そのファイルの名前(フォルダは除く)を小さい字で添える
    const nameN = {};
    c.evidenceItems.forEach(e => { nameN[e.name] = (nameN[e.name] || 0) + 1; });
    const evid = c.evidenceItems.length ? '<ul class="files">' + c.evidenceItems.map(e => '<li><a href="../' + esc(e.path) + '">' + esc(e.name) + (nameN[e.name] > 1 ? '<span class="evfile">(' + esc(baseName(e.path)) + ')</span>' : '') + '</a></li>').join('') + '</ul>' : 'なし';
    const recHtml = '<details class="more"><summary>詳しい記録</summary>'
      + kvTable('mrec', '<tbody>' + kvRow('E2E の道具', dash(env.tool)) + kvRow('ファイルの場所', files.length ? '<ul class="files">' + files.map(f => '<li><code class="so-code">' + esc(f) + '</code></li>').join('') + '</ul>' : 'なし')
      + kvRow('テスト観点', dash(c.viewpoint)) + kvRow('テスト技法', dash(c.technique)) + '</tbody>') + '</details>';
    // 前提条件は、軸ごとに 1 行にし、行の頭に軸の名前を小さい字で揃えて置く
    const pre = '<div class="pre">' + c.preList.map(([k, v]) => '<span class="ax">' + k + '</span><span class="axv">' + R(v) + '</span>').join('') + '</div>';
    // モーダルの一番上は、ID と工程と道具の帯(中身を下へ読み進めても、#mbody の上に貼り付く)。その下に、確かめることを横幅いっぱいに出し、対象から準備までを 1 つの欄の表にする
    const typeRows = (tx && c.type ? kvRow('テストの種類', esc(c.type)) : '') + (tx && c.method ? kvRow('実施方法', esc(c.method)) : '');
  return `<template id="${esc(tcId(S, c.id))}" class="tc">
<header class="mtop"><div class="mhl"><span class="m-id mono">${esc(c.id)}</span><span class="m-stage">${esc(S)}</span></div><div class="mtools"></div></header>
<h2 class="m-title">${esc(c.check)}</h2>
${kvTable('mfields', '<tbody>' + kvRow('対象', '<span class="m-target">' + dash(c.target) + '</span>', 'mobj') + typeRows
  + kvRow('結果', '<dl class="mmeta"><div><dd class="m-result">' + pill(c) + notRunMark(c) + '</dd></div><div><dt>実施日</dt><dd class="m-date">' + (empty(c.date) || DASH) + '</dd></div><div><dt>実施者</dt><dd class="m-who">' + (empty(c.tester) || DASH) + '</dd></div><div><dt>ブラウザ</dt><dd class="m-env">' + (browserCell || DASH) + '</dd></div></dl>') + '</tbody>'
  + hold
  + '<tbody>' + kvRow('前提条件', pre) + kvRow('先に行うテスト', c.prev === 'なし' ? 'なし' : c.prev.split('、').map(x => tcA(S, esc(x.trim()))).join('、')) + kvRow('準備', R(c.preparation)) + '</tbody>')}
<h3>手順と期待結果</h3>
<div class="scroll"><table class="tbl steps"><colgroup><col class="kc"><col class="sc"><col></colgroup><thead><tr><th>No.</th><th>手順</th><th>期待結果</th></tr></thead><tbody>${rows}</tbody></table></div>
${tmpHtml}
<h3>結果の記録</h3>
${kvTable('mrec', '<tbody>' + kvRow('実際の結果', humanDd(act)) + (c.judge ? kvRow('判定', esc(c.judge)) : '') + kvRow('証跡', evid) + '</tbody>')}
${recHtml}
</template>`;
  });

  const casesPage = page('cases', 'テストケース', '1 行を押すと、そのテストケースの詳しい中身を開く。結果のボタンで、一覧を絞り込む。',
    doc.cases.length ? summaryHtml(doc.cases) + listHtml(S, doc.cases, doc.scn, tx) + details.join('\n') : '<p class="sub">テストケースはありません</p>', scopeBand + typeCards);
  const usedBy = {};
  doc.cases.forEach(c => { for (const t of new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])) (usedBy[t] = usedBy[t] || []).push(c.id); });
  // 決めた仮(「決めた: 」で始まる行)が 1 件以上あるときだけ、画面を「決めた仮」と「まだ決まっていない仮」の 2 つの表に分ける。0 件のときは 1 つの表のまま出す。
  const tmpRowHtml = r => '<tr><td class="nw"><span class="tmp">' + esc(r[0]) + '</span></td><td>' + R(r[1]) + '</td><td>' + R(r[2]) + '</td><td>' + esc(r[3]) + '</td><td class="nw">' + (r[4] && r[4] !== 'なし' ? fLinks(r[4]) : 'なし') + '</td><td class="ids">' + ((usedBy[r[0]] || []).map(id => tcA(S, id)).join(' ') || 'なし') + '</td></tr>';
  const tmpTableOf = (rows) => foldTable(rows.length, '仮に決めた点の表', '<div class="scroll"><table class="mx"><thead><tr><th>番号</th><th>テストベースのどこが読めなかったか</th><th>仮に決めた中身</th><th>確かめる相手</th><th>指摘</th><th>使うテストケース</th></tr></thead><tbody>' + rows.map(tmpRowHtml).join('') + '</tbody></table></div>');
  const isDecided = r => /^決めた: /.test(r[2]);
  const decidedRows = tmpRows.filter(isDecided);
  const decidedRowHtml = r => { const m = /^決めた: ([\s\S]*?)\((決めた人: (.+?)、決めた日: ([^。)]+)。テストのために決めた値)\)$/.exec(r[2]); const v = m ? m[1] : r[2], who = m ? m[3] : 'なし', day = m ? m[4] : 'なし'; return '<tr><td class="nw"><span class="tmp">' + esc(r[0]) + '</span></td><td>' + R(v) + '</td><td>' + esc(who) + '</td><td class="nw">' + esc(day) + '</td><td>' + esc(r[3]) + '</td><td class="nw">' + (r[4] && r[4] !== 'なし' ? fLinks(r[4]) : 'なし') + '</td></tr>'; };
  const decidedTable = foldTable(decidedRows.length, '決めた仮の表', '<div class="scroll"><table class="mx"><thead><tr><th>番号</th><th>決めた値</th><th>決めた人</th><th>決めた日</th><th>確かめる相手</th><th>指摘</th></tr></thead><tbody>' + decidedRows.map(decidedRowHtml).join('') + '</tbody></table></div>');
  const undecidedRows = tmpRows.filter(r => !isDecided(r));
  const tmpTable = !tmpRows.length ? '<p class="sub">仮に決めた点はない</p>' : !decidedRows.length ? tmpTableOf(tmpRows)
    : '<h2>決めた仮</h2>' + decidedTable + '<h2>まだ決まっていない仮</h2>' + (undecidedRows.length ? tmpTableOf(undecidedRows) : '<p class="sub">まだ決まっていない仮はない</p>');
  const tmpPage = page('tmp', '仮に決めた点', 'テストベースに書かれていないので、テストケースを作るために仮に決めた点。確かめる相手がテストを行う人以外の ' + others.length + ' 件は、テストベースを直す相手に確かめる。', tmpTable);
  const gapRows = doc.missing ? doc.missing.rows : [];
  const gapsPage = page('gaps', '足りない箇所', 'テストベースに決まりがなく、テストケースを作れなかった所(テスト観点表のマス、結合の移るところ、見つからなかった工程の単位)。',
    gapRows.length ? foldTable(gapRows.length, '足りない箇所の表', '<div class="scroll"><table class="mx"><thead><tr><th>観点表のマスか単位</th><th>テストベースのどこに書かれていなかったか</th><th>確かめる相手</th><th>指摘</th></tr></thead><tbody>' + gapRows.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + R(r[1]) + '</td><td>' + esc(r[2]) + '</td><td class="nw">' + (r[3] && r[3] !== 'なし' ? fLinks(r[3]) : 'なし') + '</td></tr>').join('') + '</tbody></table></div>') : '<p class="sub">足りない箇所はない</p>');

  // ---------- 網羅表 ----------
  const trace = doc.trace || [];
// 列「行」は「パス:行」か「パス:始まり-終わり」。行ごとに、扱いを 1 つ決める
  const spanOf = line => { const m = String(line).match(/^(.*):(\d+)(?:-(\d+))?$/); return m ? { file: m[1], a: +m[2], b: m[3] ? +m[3] : +m[2] } : { file: String(line), a: 0, b: -1 }; };
  const kindOfLine = {};
  trace.forEach(r => { const sp = spanOf(r[0]); for (let n = sp.a; n <= sp.b; n++) kindOfLine[sp.file + ':' + n] = r[2]; });
  const lineCount = Object.keys(kindOfLine).length;
  const cells = {};
  doc.coverage.filter(r => r[1] === 'テスト観点').forEach(r => {
    const m = r[0].match(/^(.*)\(([^×()]+?)\s*×\s*([^()]+?)\)$/);
    // テスト観点表.md の縦軸と横軸にないマスは、数えない
    if (!m || !QUALITIES.includes(m[2].trim()) || !AREAS.includes(m[3].trim())) return;
    const key = m[2].trim() + '|' + m[3].trim();
    (cells[key] = cells[key] || []).push({ name: m[1].trim(), cases: r[2], mark: r[3], reason: r[4] });
  });
  // 見る行は、この工程で使う行(STAGE_ROWS)と、md がマスを持つ行。見る行のマスは、md にマスがなくても見るマスに数える
  const seenRows = QUALITIES.filter(q => STAGE_ROWS[S].includes(q) || AREAS.some(a => cells[q + '|' + a]));
  const seen = seenRows.length * AREAS.length;
  const okCells = Object.values(cells).filter(v => v.some(x => x.mark === '○')).length;
  const usedTechs = TECHS.filter((t, j) => (doc.techs || []).some(r => /^使った/.test(r[j + 1])));
  // 仕様のカード: 見出しと空の行は、決まりを含まない行に入れる
  const specGroups = {};
  Object.values(kindOfLine).forEach(k => { const g = (k === '見出し' || k === '空の行' || k === '決まりを含まない') ? '決まりを含まない' : k.replace(/^別の工程で扱う.*$/, '別の工程で扱う'); specGroups[g] = (specGroups[g] || 0) + 1; });
  const specOrder = Object.keys(specGroups).sort((a, b) => (a === '決まりを挙げた' ? -1 : b === '決まりを挙げた' ? 1 : a === '決まりを含まない' ? 1 : b === '決まりを含まない' ? -1 : 0));
  const specText = specOrder.map(k => esc(k) + (/候補$/.test(k) ? 'の行 ' : '行 ') + specGroups[k]).join('、');
  // 見ない行が 1 行だけのときは「<見ない行>を除く <見る行の数> 行」、ほかは見る行を「と」でつなぐ
  const leftRows = QUALITIES.filter(q => !seenRows.includes(q));
  const rowsText = leftRows.length === 1 && seenRows.length >= 2 ? leftRows[0] + 'を除く ' + seenRows.length + ' 行' : seenRows.join('と') + 'の行';
  const gapFindings = joinFindings(Object.values(cells).filter(v => !v.some(x => x.mark === '○')).flatMap(v => v.flatMap(x => (x.reason.match(/指摘-\d+/g) || []))));
  const notUsed = TECHS.filter(t => !usedTechs.includes(t) && (doc.techs || []).some(rw => !/^掛けない/.test(rw[TECHS.indexOf(t) + 1])));
  const cantUse = notUsed.filter(t => (doc.techs || []).some(rw => /^使えなかった/.test(rw[TECHS.indexOf(t) + 1])));
  const skipped = notUsed.length - cantUse.length;
  const techRest = [skipped ? '見送った ' + skipped + ' 技法' : '', cantUse.length ? '使えなかった ' + cantUse.length + ' 技法' : ''].filter(Boolean).join('と、');
  const traceHtml = (() => {
    const files = [];
    const byFile = {};
    for (const row of trace) { const f = spanOf(row[0]).file; if (!byFile[f]) { byFile[f] = []; files.push(f); } byFile[f].push(row); }
    const sum = files.map(f => {
      const rows = byFile[f];
      const lines = Math.max(0, ...rows.map(x => spanOf(x[0]).b));
      const rules = rows.filter(x => x[2] === '決まりを挙げた');
      const noTc = rules.filter(x => x[5] === 'なし').length;
      return { f, rows, lines, rules: rules.length, noTc };
    });
    const id = f => 'tr-' + S + '-' + files.indexOf(f);
    const summary = '<div class="scroll"><table class="mx"><thead><tr><th>ファイル</th><th>行の数</th><th>決まり</th><th>テストケースのない決まり</th></tr></thead><tbody>'
      + sum.map(x => '<tr><td><a href="#' + id(x.f) + '">' + pathHtml(x.f) + '</a></td><td class="num-r">' + x.lines + '</td><td class="num-r">' + x.rules + '</td><td class="num-r">' + (x.noTc ? '<span class="miss">' + x.noTc + '</span>' : '0') + '</td></tr>').join('') + '</tbody></table></div>';
    // テストケースのない決まりを持つファイルは、先の 3 つだけを開いて出す(画面が伸びすぎないように)
    const openSet = new Set(sum.filter(x => x.noTc && x.rows.length <= 40).slice(0, 3).map(x => x.f));
    const body = sum.map(x => {
      const out = [];
      for (let k = 0; k < x.rows.length;) {
        let n = 1;
        while (k + n < x.rows.length && x.rows[k + n][0] === x.rows[k][0]) n++;
        const grp = x.rows.slice(k, k + n);
        const [line, src, kind] = grp[0];
        const sp = spanOf(line);
        const ln = sp.b > sp.a ? sp.a + '〜' + sp.b : String(sp.a);
        const cls = kind === '決まりを挙げた' ? 'k-rule' : (kind === '見出し' || kind === '空の行' || kind === '決まりを含まない' || kind === '候補の外' || kind === '参照の見出しの決まり(候補の外)') ? 'k-none' : 'k-other';
        grp.forEach((row, j) => {
          const head = j === 0 ? '<td class="ln" rowspan="' + n + '">' + esc(ln) + '</td><td class="src" rowspan="' + n + '">' + esc(src) + '</td><td class="' + cls + '" rowspan="' + n + '">' + esc(kind) + '</td>' : '';
          if (kind === '決まりを挙げた' || kind === '参照の見出しの決まり(候補の外)') out.push('<tr>' + head + '<td>' + esc(row[3]) + '</td><td>' + esc(row[4]) + '</td><td>' + (row[5] === 'なし' ? '<span class="miss">なし</span>' : L(row[5])) + '</td><td>' + R(row[6]) + '</td></tr>');
          else out.push('<tr>' + head + '<td colspan="4" class="sub">' + R(row[6]) + '</td></tr>');
        });
        k += n;
      }
      return '<details class="tfile" id="' + id(x.f) + '"' + (openSet.has(x.f) ? ' open' : '') + '><summary>' + pathHtml(x.f) + ' <span class="sub">' + x.lines + ' 行、決まり ' + x.rules + (x.noTc ? '、テストケースのない決まり ' + x.noTc : '') + '</span></summary>'
        + '<div class="scroll"><table class="mx wide"><thead><tr><th>行</th><th style="width:30%">原文</th><th style="width:13%">扱い</th><th style="width:20%">決まり</th><th>挙げた人</th><th>テストケース</th><th style="width:20%">期待結果の導き方</th></tr></thead><tbody>' + out.join('') + '</tbody></table></div></details>';
    }).join('');
    return '<h3>ファイルごとの要約</h3>' + summary + '<h3>ファイルごとの決まりと範囲</h3><p class="small">ファイルの名前を押すと開く。赤い数は、テストケースのない決まり。</p>' + body;
  })();
  const qualityRows = QUALITIES.map(q => {
    const later = STAGES.filter(x => x !== doc.stage && STAGE_ROWS[x].includes(q));
    if (!seenRows.includes(q)) return '<tr><th class="offc">' + esc(q) + '</th><td class="offc" colspan="' + AREAS.length + '">' + (NEVER_ROWS.includes(q) ? 'どの工程でも見ない(' + esc(q) + 'は、このスキルのブラックボックステストの外)' : 'この工程では見ない' + (later.length ? '(' + later.join('と') + 'で見る)' : '')) + '</td></tr>';
    let prev = null;
    return '<tr><th>' + esc(q) + '</th>' + AREAS.map(a => {
      const v = cells[q + '|' + a];
      // 見る行の、md にないマスは、足りない箇所と同じ灰色の地と言葉で出す
      if (!v) { prev = null; return '<td class="nospec">仕様に決まりがなく作れなかったマス</td>'; }
      const ok = v.some(x => x.mark === '○');
      const key = ok ? null : v.map(x => x.name + '|' + x.reason).join('/');
      const same = key && key === prev;
      prev = key;
      if (same) return '<td class="nospec">同上(' + joinFindings(v.flatMap(x => x.reason.match(/指摘-\d+/g) || [])) + ')</td>';
      return '<td class="' + (ok ? 'covered' : 'nospec') + '">' + v.map(x => ok ? '<div class="sub">' + esc(x.name) + '</div>' + L(x.cases) : '<div class="small">' + esc(x.name) + '</div>' + R(x.reason)).join('') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  const techHtml = (() => {
    const rows = doc.techs.map((r, ri) => {
      if (r.slice(1).every(c => /^掛けない/.test(c))) return '<tr><th>' + esc(r[0]) + '</th><td class="skip" colspan="' + TECHS.length + '"><b>技法を掛けない</b>: ' + R(r[1].replace(/^掛けない:\s*/, '')) + '</td></tr>';
      return '<tr><th>' + esc(r[0]) + '</th>' + r.slice(1).map((c, ci) => {
        const above = ri > 0 ? doc.techs[ri - 1][ci + 1] : null;
        if (above && above === c && !/^(使った|掛けない)/.test(c)) c = c.replace(/^(見送った|使えなかった):.*$/, '$1: 同上');
        const m = c.match(/^(使った|見送った|使えなかった|掛けない):\s*(.*)$/);
        const k = m ? m[1] : '';
        const cls = k === '使った' ? 'use' : k === '使えなかった' ? 'nospec' : 'skip';
        return '<td class="' + cls + '">' + (k === '使った' || k === '使えなかった' ? '<b>' + k + '</b>' : esc(k)) + (m ? ': ' + R(m[2]) : R(c)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return foldTable(doc.techs.length, 'テスト技法の選定の表', '<div class="scroll"><table class="mx wide"><thead><tr><th style="width:14%">テスト条件</th>' + TECHS.map(t => '<th>' + t + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>');
  })();
  const values = {};
  doc.coverage.filter(r => VALUE_KIND[r[1]]).forEach(r => { (values[VALUE_KIND[r[1]]] = values[VALUE_KIND[r[1]]] || []).push(r); });
  const valueRows = Object.values(values).reduce((a, x) => a + x.length, 0);
  const valuesHtml = Object.keys(values).length ? foldTable(valueRows, '技法が求める値の表', '<div class="scroll"><table class="mx"><thead><tr><th>技法</th><th>技法が求める値</th><th>テストケース</th></tr></thead><tbody>' + Object.entries(values).map(([t, rs]) => rs.map((r, j) => '<tr>' + (j === 0 ? '<td rowspan="' + rs.length + '">' + (TECH_NOTE[t] || t) + '</td>' : '') + '<td>' + esc(r[0]) + (/^(値のグループ|業務の流れ)/.test(r[1]) ? '<span class="sub">' + esc(r[1].replace(/^(値のグループ|業務の流れ)/, '')) + '</span>' : '') + '</td><td>' + (r[3] === '○' ? L(r[2]) : '<span class="miss">なし</span> ' + R(r[4])) + '</td></tr>').join('')).join('') + '</tbody></table></div>') : '<p class="sub">技法が求める値はない(技法を掛けていない)。</p>';
  const simple = (t, empty) => t && t.rows.length ? '<div class="scroll"><table class="mx"><thead><tr>' + t.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + t.rows.map(r => '<tr>' + r.map(x => '<td>' + R(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">' + empty + '</p>';
  // テストできなかった単位は、「足りない箇所」の工程の単位の行と、網羅の工程の単位の行のうち、理由が「どの候補の流れにも入らなかった」で始まる行
  const unitRows = (doc.missing ? doc.missing.rows.filter(r => /^工程の単位:/.test(r[0])).map(r => [r[0].replace(/^工程の単位:\s*/, ''), r[1] + (r[3] && r[3] !== 'なし' ? '(' + r[3] + ')' : '')]) : [])
    .concat(doc.coverage.filter(r => r[1] === '工程の単位' && /^どの候補の流れにも入らなかった/.test(r[4] || '')).map(r => [r[0].replace(/^工程の単位:\s*/, ''), r[4]]));
  const units = doc.missing || unitRows.length ? { head: ['単位', '理由'], rows: unitRows } : null;
  const moveRows = doc.coverage.filter(r => r[1] === MOVE_KIND);
  let movesSub = '';
  const movesHtml = (() => {
    if (!moveRows.length) return '';
    const flows = [];
    const byFlow = {};
    moveRows.forEach(r => { const x = splitMove(r[0]); if (!byFlow[x.flow]) { byFlow[x.flow] = []; flows.push(x.flow); } byFlow[x.flow].push({ move: x.move, r }); });
    const ok = moveRows.filter(r => r[3] === '○').length;
    const table = flows.map(f => byFlow[f].map((x, j) => '<tr class="move">' + (j === 0 ? '<td rowspan="' + byFlow[f].length + '">' + esc(f) + '</td>' : '') + '<td class="mono-w">' + esc(x.move) + '</td><td class="' + (x.r[3] === '○' ? 'covered' : 'nospec') + '">' + (x.r[3] === '○' ? L(x.r[2]) : '<span class="miss">なし</span> ' + R(x.r[4])) + '</td></tr>').join('')).join('');
    const flowRows = doc.coverage.filter(r => /^業務の流れ/.test(r[1]));
    const flowOk = flowRows.filter(r => r[3] === '○').length;
    movesSub = '業務の流れ ' + flows.length + ' 本の中で、画面から画面、機能から機能へ移るところ ' + moveRows.length + ' か所。テストケースで確かめたのは ' + ok + ' か所。確かめていない所は、移る先か移る先へつなぐ機能が書かれていない所で、理由と指摘を書く。' + (flowRows.length ? '流れを通すシナリオは ' + flowRows.length + ' 本で、テストケースで確かめたのは ' + flowOk + ' 本。' : '流れを通すシナリオはない。');
    const flowTable = flowRows.length ? '<h3>流れを通すシナリオ</h3><div class="scroll"><table class="mx"><thead><tr><th style="width:22%">種類</th><th>通る並び</th><th style="width:34%">テストケース</th></tr></thead><tbody>' + flowRows.map(r => '<tr class="flow"><td>' + esc(r[1].replace(/^業務の流れ/, '').replace(/^\(|\)$/g, '')) + '</td><td class="mono-w">' + esc(r[0]) + '</td><td class="' + (r[3] === '○' ? 'covered' : 'nospec') + '">' + (r[3] === '○' ? L(r[2]) : '<span class="miss">なし</span> ' + R(r[4])) + '</td></tr>').join('') + '</tbody></table></div>' : '';
    return foldTable(moveRows.length, '移るところの表', '<div class="scroll"><table class="mx"><thead><tr><th style="width:22%">業務の流れ</th><th>移るところ</th><th style="width:34%">テストケース</th></tr></thead><tbody>' + table + '</tbody></table></div>') + flowTable;
  })();
  const candT = doc.read[1];
  const cands = candT ? { head: ['候補', '書かれている所', '中身の濃さ'], rows: candT.rows.filter(r => /テストケースにしていない/.test(r[3])).map(r => r.slice(0, 3)) } : null;

  // ---------- 見出しの分け方 ----------
  // doc.heads が null のときは、節「見出しの分け方」を持たない前の形の md で、画面もサイドバーの項目も出さない
  const heads = doc.heads;
  const headsPage = (() => {
    if (!heads) return '';
    const kindN = (rs, k) => rs.filter(r => r[2] === k).length;
    const withF = heads.filter(r => r[4] && r[4] !== 'なし').length;
    const top = '<div class="kpis">' + kpi('見出し', heads.length, 'テストベースのファイル ' + new Set(heads.map(r => r[0])).size + ' 本')
      + kpi('範囲', kindN(heads, '範囲'), '分け方が範囲の見出し') + kpi('参照', kindN(heads, '参照'), '分け方が参照の見出し')
      + kpi('指摘のある見出し', withF, '指摘の番号を持つ見出し', withF > 0) + '</div>';
    const lead = '見出し ' + heads.length + ' 個のうち、範囲 ' + kindN(heads, '範囲') + ' 個、参照 ' + kindN(heads, '参照') + ' 個。テストベースのファイルごとにまとめ、見出しごとの分け方と、決め手になった文を出す。';
    if (!heads.length) return page('heads', '見出しの分け方', lead, top + '<p class="sub">見出しの行はない</p>');
    // ファイルごとに、初めて出た順にまとめる
    const files = [];
    const byFile = {};
    heads.forEach(r => { if (!byFile[r[0]]) { byFile[r[0]] = []; files.push(r[0]); } byFile[r[0]].push(r); });
    const kindCell = k => '<td class="nw"><span class="hk hk-' + (k === '範囲' ? 'range' : k === '参照' ? 'ref' : 'other') + '">' + esc(k) + '</span></td>';
    const sumTable = '<h3>ファイルごとの件数</h3>' + foldTable(files.length, 'ファイルごとの件数の表', '<div class="scroll"><table class="mx"><thead><tr><th>テストベースのファイル</th><th>見出し</th><th>範囲</th><th>参照</th></tr></thead><tbody>'
      + files.map(f => '<tr><td>' + pathHtml(f) + '</td><td class="num-r">' + byFile[f].length + '</td><td class="num-r">' + kindN(byFile[f], '範囲') + '</td><td class="num-r">' + kindN(byFile[f], '参照') + '</td></tr>').join('') + '</tbody></table></div>');
    const rows = files.map(f => byFile[f].map((r, j) => '<tr>' + (j === 0 ? '<td rowspan="' + byFile[f].length + '">' + pathHtml(f) + '<div class="sub">範囲 ' + kindN(byFile[f], '範囲') + '・参照 ' + kindN(byFile[f], '参照') + '</div></td>' : '')
      + '<td>' + esc(r[1]) + '</td>' + kindCell(r[2]) + '<td>' + R(r[3]) + '</td><td>' + (r[4] && r[4] !== 'なし' ? fLinks(r[4]) : 'なし') + '</td></tr>').join('')).join('');
    const table = '<h3>見出しごとの分け方</h3><p class="small">枠の付いた「範囲」と灰色の地の「参照」で分け方を見分ける。指摘の番号を押すと、その指摘を開く。</p>'
      + foldTable(heads.length, '見出しの分け方の表', '<div class="scroll"><table class="mx wide" style="table-layout:fixed"><thead><tr><th style="width:22%">テストベースのファイル</th><th style="width:24%">見出し</th><th style="width:7em">分け方</th><th>決め手になった文</th><th style="width:9.5em">指摘の番号</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    return page('heads', '見出しの分け方', lead, top + sumTable + table);
  })();

  const movesPage = moveRows.length ? page('moves', '業務の流れと移るところ', movesSub, movesHtml) : '';
  const tracePage = page('trace', '仕様のトレーサビリティ', 'テストベースの全 ' + lineCount + ' 行を、決まりの行(1 行ずつ)と、扱いが同じで続く行をまとめた範囲の行で覆う(' + (specText || 'なし') + ')。決まりは 2 人の突き合わせ役が挙げる。', traceHtml);
  // 横軸の列の幅は、縦軸の列(11%)を除いた残りの幅を、横軸の列の数で割った幅とする
  const areaWidth = +((100 - 11) / AREAS.length).toFixed(4) + '%';
  const matrixPage = page('matrix', 'テスト観点表', TOTAL_CELLS + ' マス(' + esc(QUALITY_HEAD) + ' ' + QUALITIES.length + ' × ' + esc(AREA_HEAD) + ' ' + AREAS.length + ')のうち、この工程で見るのは ' + seen + ' マス(' + esc(rowsText) + ')。確かめた ' + okCells + '、仕様に決まりがない ' + (seen - okCells) + (gapFindings ? '(' + gapFindings + ')' : '') + '。見ない ' + (TOTAL_CELLS - seen) + '。',
    '<p class="small">' + esc(STAGE_NOTE[doc.stage] || '') + '薄い紺の地は確かめたマス、灰色の地は仕様に決まりがなく作れなかったマスか確かめていないマス、行の全体を 1 つの灰色のマスにした行はこの工程で見ない行。</p><div class="scroll"><table class="mx" style="min-width:' + (110 + 130 * AREAS.length) + 'px"><thead><tr><th style="width:11%">' + esc(QUALITY_HEAD + ' \\ ' + AREA_HEAD) + '</th>' + AREAS.map(a => '<th style="width:' + areaWidth + '">' + esc(AREA_LABEL[a]) + '</th>').join('') + '</tr></thead><tbody>' + qualityRows + '</tbody></table></div>');
  const techPage = page('tech', 'テスト技法の選定', TECHS.length + ' 技法のうち ' + usedTechs.length + ' 技法を使った(' + (usedTechs.join('、') || 'なし') + ')' + (techRest ? '。' + techRest + 'は、理由つき' : '') + '。',
    techHtml + '<h3>使った技法が求める値と、テストケース</h3>' + valuesHtml);
  const outCount = (doc.outScope ? doc.outScope.rows.length : 0) + (units ? units.rows.length : 0) + (cands ? cands.rows.length : 0);
  const outPage = page('out', 'テストしない範囲', 'このスキルの範囲の外と決めたもの、テストできなかった単位、読んだが今回テストケースにしていない候補。',
    simple(doc.outScope, 'なし') + '<h3>テストできなかった単位</h3>' + simple(units, 'なし') + '<h3>読んだが、今回テストケースにしていない候補</h3>' + simple(cands, 'なし(読んだ候補は、すべてテストケースにした)'));
  const recordPage = page('record', '記録', 'この画面の元にしたテストケースの JSON の、確かめる範囲と回。',
    '<dl class="rec"><div><dt>確かめる範囲</dt><dd>' + (doc.range ? esc(doc.range) : 'なし') + '</dd></div><div><dt>テスト環境</dt><dd>' + (doc.env ? esc(doc.env) : '記録なし') + '</dd></div>'
    + '<div><dt>回</dt><dd>' + esc(st['回'] || 'なし') + '</dd></div><div><dt>テストベースのファイルの数</dt><dd>' + bases.length + ' ファイル</dd></div></dl>'
    + '<details class="more"><summary>詳しい記録</summary><dl class="msec"><div><dt>テストベース</dt><dd><ul class="baselist">' + bases.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul></dd></div><div><dt>前の回のテストケースの JSON</dt><dd>' + esc(st['前の回の md'] || 'なし') + '</dd></div></dl></details>');

  const pages = [statePage, casesPage, tmpPage, gapsPage, movesPage, tracePage, headsPage, matrixPage, techPage, outPage, recordPage].join('\n');
  const pageIds = ['state', 'cases', 'tmp', 'gaps'].concat(moveRows.length ? ['moves'] : [], ['trace'], heads ? ['heads'] : [], ['matrix', 'tech', 'out', 'record']).map(v => v + '-' + S);
  const counts = { cases: doc.cases.length, tmp: tmpRows.length, gaps: gapRows.length, moves: moveRows.length, trace: trace.filter(r => r[2] === '決まりを挙げた').length, heads: heads ? heads.length : 0, matrix: seen, tech: usedTechs.length, out: outCount, findings: stageFindings.length };
  const asks = {};
  stageFindings.forEach(x => { asks[x.ask] = (asks[x.ask] || 0) + 1; });
  const sub = first ?'1 回目' : (st['回'] || '') + '(前の回から 指摘 ' + ((d => (d > 0 ? '+' : '') + d)(list('増えた指摘').length - list('消えた指摘').length)) + ' 件)';
  return { pages, ids: pageIds, counts, asks, sub, hasMoves: moveRows.length > 0, hasHeads: !!heads };
}
// テストベースへの指摘の画面
function renderFindings(store, stagesWithMd, tcIds, askList) {
  const F = store.findings.slice().sort((a, b) => a.n - b.n);
  const caseLink = (stage, t) => esc(t).replace(/TC-\d+/g, id => (tcIds[stage] || new Set()).has(id) ? '<a class="mono" href="#' + tcId(stage, id) + '">' + id + '</a>' : id);
  const rows = F.map(x => '<details class="frow" id="' + esc(x.no) + '" data-st="' + STAGES.filter(st => x.impacts[st]).join(' ') + '" data-ask="' + askList.indexOf(x.ask) + '"><summary><span class="mono">' + esc(x.no) + '</span><span class="kind k-' + esc(x.kind) + '">' + esc(x.kind) + '</span><span class="fplace">' + esc(x.place) + '</span><span class="fprob">' + esc(x.problem) + '</span><span class="fask">' + esc(x.ask) + '</span></summary>'
    + '<dl class="fbody"><div><dt>場所</dt><dd>' + esc(x.place) + '</dd></div><div><dt>確かめる相手</dt><dd>' + esc(x.ask) + '</dd></div><div><dt>何が問題か</dt><dd>' + esc(x.problem) + '</dd></div><div><dt>直し方の案</dt><dd>' + esc(x.fix) + '</dd></div><div><dt>影響(工程ごと)</dt><dd>' + STAGES.filter(st => x.impacts[st]).map(st => '<div class="imp"><span class="stg">' + st + '</span> ' + caseLink(st, x.impacts[st]) + '</div>').join('') + '</dd></div></dl><details class="more"><summary>詳しい記録</summary><code class="so-code">' + esc(x.file) + ':' + esc(x.line) + '</code></details></details>');
  // 番号の順に FIND_GROUP 件ずつの畳みに分ける。絞ったあとに、行の残る最初の畳みだけを開く
  const chunks = Array.from({ length: Math.ceil(F.length / FIND_GROUP) }, (_, k) => '<details class="fgroup"' + (k === 0 ? ' open' : '') + '><summary>' + esc(F[k * FIND_GROUP].no) + '〜' + esc(F[Math.min(F.length, (k + 1) * FIND_GROUP) - 1].no) + '</summary>' + rows.slice(k * FIND_GROUP, (k + 1) * FIND_GROUP).join('\n') + '</details>').join('\n');
  const kinds = KINDS.map(k => k + ' ' + F.filter(x => x.kind === k).length).join('・');
  const askN = askList.map(a => esc(a) + ' ' + F.filter(x => x.ask === a).length).join('、');
  return '<section class="view" id="findings" hidden><div class="sec so-card"><div class="crumb" id="fcrumb">テストベースへの指摘</div><h1 id="ftitle">全工程の指摘</h1><p class="lead" id="flead">工程をまたいで 1 つの一覧。1 行が 1 件の指摘で、押すと直し方の案と工程ごとの影響が開く。</p>'
    + '<p class="small" id="fall">全 ' + F.length + ' 件(' + kinds + ')。確かめる相手ごと: ' + (askN || 'なし') + '</p>'
    + '<section class="flist" id="flist"><div class="fhead"><span>番号</span><span>種類</span><span>場所</span><span>何が問題か</span><span>確かめる相手</span></div>'
    + (F.length ? chunks : '<p class="sub empty-f">指摘はありません</p>') + '<p class="sub" id="fnone" hidden>この絞り込みに当たる指摘はありません</p></section></div></section>';
}

// 読み方の画面(工程によらず 1 つ)
function renderGuide() {
  return '<section class="view" id="guide" hidden><div class="sec so-card"><div class="crumb">読み方</div><h1>読み方</h1><p class="lead">確認する人とテストを行う人の読み方と、画面の印と語の意味。</p>'
    + '<div class="grid2"><div class="box"><div class="b">確認する人(くり返しの間)</div><ol>'
    + '<li>「今回の状態」で、次にすることと、前の回との差を見る。</li><li>「テストベースへの指摘」で直し方の案を、網羅表の項目で見送った所と仕様にない所を見る。</li><li>テストケースごとに、確かめることと期待結果が仕様のとおりかを見る。</li>'
    + '<li>見つけた誤りを分ける。テストベースの誤りは、テストベースを直す。AI の作り方の誤りは、チャットで伝える。今回は直さないものは、そのままにする。</li><li>テストベースを直したら、スキルを流し直す。テストケースの JSON と、この画面は、次の回に作り直すので、手で直さない。</li></ol></div>'
    + '<div class="box"><div class="b">テストを行う人(確定のあと)</div><ol><li>「前提条件」の状態にする。</li><li>「準備」のものを用意する。</li><li>手順を 1 から順に行い、同じ番号の期待結果と合うかを見る。</li><li>結果は、automating-e2e-test-execution が実行して、結果入りのテストケースの JSON に、合格、不合格(アプリの不具合の候補)、保留のどれかで書く。この画面は、その JSON から作る。</li></ol></div></div>'
    + '<div class="box"><div class="b">指摘の直し方の選び方(確認する人)</div><ul><li>テストベースの誤りなら、「直し方の案」を見て、テストベースを直す。自分で直せないときは、「確かめる相手」に渡す。</li><li>指摘そのものが誤り(AI の作り方の誤り)なら、チャットで伝える。</li><li>今回は直さないと決めたものは、そのままにする。スキルは、この決定を記録しない。</li><li>直したら、スキルを流し直す。直った指摘は、次の回に、その工程の一覧から消える。</li></ul></div>'
    + '<dl class="rec"><div><dt><span class="tmp">仮-1</span></dt><dd>仕様に書かれていないので、仮に決めた点。中身と確かめる相手は、各テストケースの中と「仮に決めた点」にある。</dd></div><div><dt><span class="off">画面の外</span></dt><dd>受信箱、API の応答、会員の状態のような、画面でない所で確かめる結果。</dd></div>'
    + '<div><dt>テストベース</dt><dd>テストのために集めた情報で、仕様書、画面定義書、要件定義書、API の仕様のような、文字で書かれたインプット資料。ソースコード、テストケース、テスト計画書は含まない。</dd></div>'
    + '<div><dt>欠落・矛盾・曖昧</dt><dd>欠落: テストベースに書かれていない。矛盾: 2 か所以上で値や決まりが食い違う。曖昧: 2 通り以上に読める。</dd></div><div><dt>結果の値</dt><dd>合格: 手順のとおりに行い、期待結果のとおりになった。不合格(アプリの不具合の候補): 環境の不足とテストコードの誤りを除いても、期待結果のとおりにならなかった。保留(テストケースの修正の提案がある、設計書への質問がある): テストケースを直す案か、テストベースへの質問があり、答えが出るまで合否を決めない。期待結果から外した項目を持つテストケースも、保留にする。実行前: まだ実行していない。</dd></div><div><dt><span class="off">外した項目</span></dt><dd>テストベースの矛盾のために、期待結果から外した項目。括弧の中の指摘の番号が、その矛盾の指摘を指す。</dd></div></dl></div></section>';
}

const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8');
// 明るい表示と暗い表示の切り替えのボタンを作る JS。skill-output.css と同じく、写しを読んで <head> の中に入れる
const SO_JS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output-theme.js'), 'utf8');
// 並び(幅、格子、表示の切り替え)だけを書く。色、余白、文字の大きさは skill-output.css の変数で書く。
// 節(見出しとその中身)は、1 つの白い枠(.so-card)に入れ、枠の中の表、項目の並び、集計の箱は、外側の線を持たず、区切りの線(--so-line-row)だけで分ける。例外は、保留の理由の箱(data-so-keep)
const CSS_BODY = `
*{box-sizing:border-box}
.layout{display:grid;grid-template-columns:264px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;overflow-x:hidden;background:var(--so-surface);border-right:1px solid var(--so-line);padding:var(--so-space-xl) var(--so-space-md) var(--so-space-2xl) max(var(--so-space-md),env(safe-area-inset-left,0px))}
.side[hidden]{display:none}.tocbtn{display:none}.sidebody{display:flex;flex-direction:column;min-height:100%}
.stitle{font-size:var(--so-text-caption);color:var(--so-sub);padding:0 var(--so-space-sm)}.sname{font-size:var(--so-text-h3);line-height:var(--so-leading-h3);font-weight:var(--so-weight-h1);padding:var(--so-space-2xs) var(--so-space-sm) 0;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}.ssub{font-size:var(--so-text-caption);color:var(--so-sub);padding:var(--so-space-2xs) var(--so-space-sm) var(--so-space-md);display:flex;flex-wrap:wrap;gap:var(--so-space-xs)}
.swrow.mode{border-radius:var(--so-radius-full)}.mw{flex:1;font:inherit;font-size:var(--so-text-caption);text-align:center;padding:var(--so-space-xs) var(--so-space-sm);border:0;background:transparent;color:var(--so-sub);cursor:pointer}.mw.on{background:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}
.item[hidden],.grp[hidden]{display:none}.item.quiet:not(.on){color:var(--so-sub)}
.scope-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--so-space-xs) var(--so-space-md)}.scope-name{margin:0;font-size:var(--so-text-h1);line-height:var(--so-leading-h1);overflow-wrap:anywhere}
.scope-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--so-space-lg);margin:var(--so-space-lg) 0 0}.scope-fields dd{overflow-wrap:anywhere}.path-line{display:block}
.scope-range{border-top:1px solid var(--so-line-row);margin-top:var(--so-space-lg);padding-top:var(--so-space-md)}.scope-range p{margin:var(--so-space-xs) 0 0}
.scopebar{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--so-space-xs) var(--so-space-md);padding:var(--so-space-md) var(--so-space-lg)}.sb-files{min-width:0;overflow-wrap:anywhere;color:var(--so-sub);font-size:var(--so-text-caption)}.sb-link{margin-left:auto;font-size:var(--so-text-menu);color:var(--so-accent)}
.swrow{display:flex;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);overflow:hidden;margin:0 var(--so-space-xs) var(--so-space-md)}
.grp{font-size:var(--so-text-caption);color:var(--so-sub);letter-spacing:.04em;margin-top:var(--so-space-lg);border-top:1px solid var(--so-line-row);padding:var(--so-space-md) var(--so-space-md) var(--so-space-xs);font-weight:var(--so-weight-h1)}
.item{position:relative;display:flex;justify-content:space-between;gap:var(--so-space-sm);align-items:baseline;padding:var(--so-space-sm) var(--so-space-md) var(--so-space-sm) calc(var(--so-space-md) - 3px);border-left:3px solid transparent;border-radius:0 var(--so-radius-sm) var(--so-radius-sm) 0;color:var(--so-fg);text-decoration:none;font-size:var(--so-text-menu)}.item>span:first-child{min-width:0;text-wrap:pretty}.item:not(.on):hover{background:var(--so-th)}.item.on{background:var(--so-accent-soft);border-left-color:var(--so-accent);color:var(--so-accent);font-weight:var(--so-weight-h1)}
.item .cnt{flex:none;font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap}.item.on .cnt{font-weight:var(--so-weight-body)}.item .cnt.warn{color:var(--so-fix)}.item .ask{min-width:0;overflow-wrap:anywhere}
.item.sub2{margin-left:var(--so-space-xl);font-size:var(--so-text-caption);color:var(--so-sub)}.item.sub2::before{content:'';position:absolute;left:-3px;top:0;bottom:0;width:1px;background:var(--so-line)}.item.sub2.on::before{display:none}.item.sub2.on{color:var(--so-accent)}
.sfoot{margin-top:auto;padding-top:var(--so-space-sm);border-top:1px solid var(--so-line-row);display:flex;flex-wrap:wrap;gap:var(--so-space-xs) var(--so-space-sm)}.sfoot .item{flex:none}
.page{max-width:1120px;width:100%;margin:0;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) var(--so-space-3xl);overflow-wrap:break-word}
.view{display:flex;flex-direction:column;gap:var(--so-space-lg)}.view[hidden]{display:none}
h1{margin:0}h2{margin:0 0 var(--so-space-sm)}h3{margin:var(--so-space-md) 0 var(--so-space-sm)}
.sec>h3:first-child,.sec>.crumb+h1{margin-top:0}
.crumb{font-size:var(--so-text-caption);color:var(--so-sub)}.sec>p{margin:var(--so-space-sm) 0 0}.lead{color:var(--so-fg);font-size:var(--so-text-body)}
.sub{color:var(--so-sub);font-size:var(--so-text-caption);line-height:var(--so-leading-caption)}.small{font-size:var(--so-text-caption)}.faint{color:var(--so-sub)}.dim{color:var(--so-sub)}.b{font-weight:var(--so-weight-h1);margin-bottom:var(--so-space-xs)}
.lbl{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub);letter-spacing:.04em}.lbl.warn{color:var(--so-fix)}
.note{font-size:var(--so-text-caption);color:var(--so-sub)}
.mono,.mono-w{font-family:var(--so-mono);font-size:var(--so-text-caption)}.mono{white-space:nowrap}
.box{padding:0}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--so-space-lg);margin-bottom:var(--so-space-md)}.grid2 ol,.box ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-xl);font-size:var(--so-text-menu)}
.tmp{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-accent-soft);color:var(--so-accent);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);white-space:nowrap}
.off{font-size:var(--so-text-caption);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-xs);white-space:nowrap}
.pill{display:inline-block;max-width:100%;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);line-height:var(--so-leading-h3);padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);border:1px solid var(--so-line);background:var(--so-th);color:var(--so-fg);white-space:nowrap}
.pill.r-pass{background:var(--so-ok-bg);border-color:var(--so-ok-bg);color:var(--so-ok)}.pill.r-fail{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.pill.r-hold{background:var(--so-warn-bg);border-color:var(--so-warn-bg);color:var(--so-warn)}.pill.r-none{background:var(--so-th);border-style:dashed;color:var(--so-sub)}
dl dt{font-size:var(--so-text-caption);color:var(--so-sub)}dl dd{margin:var(--so-space-2xs) 0 0}
.scroll{overflow-x:auto}
.tbl,.mx{width:100%;border-collapse:collapse;font-size:var(--so-text-menu);background:var(--so-surface)}
.tbl th,.mx th,.tbl td,.mx td{border:0;border-bottom:1px solid var(--so-line-row);padding:var(--so-space-sm) var(--so-space-md);vertical-align:top;text-align:left}
.tbl th,.mx thead th{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);background:var(--so-th)}
.tbl td,.mx td{min-width:7em;background:var(--so-surface)}.mx.wide{min-width:1000px}.mx.fx{min-width:1120px}.mx td.ln{min-width:0}.mx td.ids{min-width:18em}
.mx td.nw,.mx td.nw *{white-space:nowrap}
.ln{font-family:var(--so-mono);font-size:var(--so-text-caption);color:var(--so-sub);text-align:right}.src{font-family:var(--so-mono);font-size:var(--so-text-caption)}
.k-rule{color:var(--so-fg);font-weight:var(--so-weight-h1)}.k-other{color:var(--so-accent)}.k-none{color:var(--so-sub)}
.covered,.use{background:var(--so-accent-soft)!important}.nospec,.offc,th.offc{background:var(--so-th)!important;color:var(--so-sub)}.skip{color:var(--so-sub)}
.miss{color:var(--so-fix);font-weight:var(--so-weight-h3)}.num-r{text-align:right;white-space:nowrap}
.num{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:var(--so-leading-h1)}.num small{font-size:var(--so-text-menu);font-weight:var(--so-weight-body);color:var(--so-sub)}.gone{color:var(--so-fg)}.new{color:var(--so-fix)}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;overflow:hidden;margin-top:var(--so-space-md)}.kpi{box-shadow:-1px -1px 0 0 var(--so-line-row);padding:var(--so-space-md) var(--so-space-lg);min-width:0;display:grid;grid-template-rows:auto auto auto;align-content:start}.kpi.warn .num{color:var(--so-fix)}
.kpis.sum{grid-template-columns:repeat(7,minmax(0,1fr))}.kpis.sum .kpi{padding:var(--so-space-md)}
.diff{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);align-items:center;margin-top:var(--so-space-lg)}.dchip{background:var(--so-th);border-radius:var(--so-radius-sm);padding:var(--so-space-xs) var(--so-space-md);font-size:var(--so-text-caption)}.dchip.gone b{color:var(--so-fg)}.dchip.new b{color:var(--so-fix)}
.rec{display:grid;gap:var(--so-space-md);margin:var(--so-space-md) 0 0}.rec>div{display:grid;grid-template-columns:12em minmax(0,1fr);gap:var(--so-space-md)}.baselist{margin:0;padding-left:var(--so-space-lg);max-height:24em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}
.filters{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);margin:var(--so-space-lg) 0 var(--so-space-sm)}
.fbtn{font:inherit;font-size:var(--so-text-menu);min-height:44px;padding:0 var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);cursor:pointer}.fbtn[aria-pressed="true"]{background:var(--so-accent);border-color:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}.fbtn:disabled{opacity:.4;cursor:default}
.tlist{max-height:70vh;overflow:auto}.tcl thead th{position:sticky;top:0}.tcl td.ck{min-width:14em}.tcl td.c-res{min-width:7em}.tcl td.c-date{min-width:8.5em}.tcl td.c-tester{min-width:9em}.tc-row{cursor:pointer}.tc-row:hover td{background:var(--so-accent-soft)}
.dash::after{content:'–';color:var(--so-line)}.evfile{margin-left:var(--so-space-2xs);font-size:var(--so-text-caption);color:var(--so-sub)}
.notrun{display:inline-block;margin-left:var(--so-space-xs);font-size:var(--so-text-caption);color:var(--so-warn);background:var(--so-warn-bg);border-radius:var(--so-radius-sm);padding:0 var(--so-space-sm)}
.tcdlg{width:min(880px,calc(100vw - 24px));max-height:calc(100vh - 48px);padding:0;border:1px solid var(--so-line);border-radius:var(--so-radius-md);background:var(--so-surface);color:var(--so-fg);overflow:hidden}.tcdlg[open]{display:flex;flex-direction:column}.tcdlg::backdrop{background:color-mix(in srgb,var(--so-fg) 55%,transparent)}@media (prefers-color-scheme:dark){.tcdlg::backdrop{background:color-mix(in srgb,var(--so-bg) 70%,transparent)}}
.mbody{--mpx:var(--so-space-xl);--mk:9rem;overflow:auto;min-height:0;padding:0 var(--mpx) var(--so-space-lg);display:flex;flex-direction:column;gap:var(--so-space-lg);overflow-wrap:break-word}.mbody>*{flex:none}.mbody h2,.mbody h3{margin:0}
.mtop{position:sticky;top:0;z-index:2;margin:0 calc(-1 * var(--mpx));padding:var(--so-space-md) var(--mpx);background:var(--so-th);border-bottom:1px solid var(--so-line);display:flex;justify-content:space-between;gap:var(--so-space-sm) var(--so-space-md);align-items:center;flex-wrap:wrap}.mhl{display:flex;gap:var(--so-space-md);align-items:baseline;flex-wrap:wrap;min-width:0}.m-stage{font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap;border:1px solid var(--so-line);border-radius:var(--so-radius-full);padding:0 var(--so-space-sm)}
.mtools,.mtool-inner{display:flex;gap:var(--so-space-sm);align-items:center;flex-wrap:wrap}.mtools{margin-left:auto}.mtools .pos{font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap}
.kv{width:100%;table-layout:fixed;border-collapse:collapse;font-size:var(--so-text-body);border-top:1px solid var(--so-line-row)}.kv col.kc,.steps col.kc{width:var(--mk)}.steps col.sc{width:30%}
.kv>tbody>tr>th,.kv>tbody>tr>td{border-bottom:1px solid var(--so-line-row);padding:var(--so-space-sm) var(--so-space-md);vertical-align:top;text-align:left;min-width:0}.kv>tbody>tr>th{font-size:var(--so-text-caption);font-weight:var(--so-weight-body);color:var(--so-sub);background:var(--so-th)}
.tbl.steps{table-layout:fixed}.tbl.steps td{min-width:0}
.mmeta{display:grid;grid-template-columns:repeat(4,minmax(max-content,1fr));gap:var(--so-space-xs) var(--so-space-xl);margin:0;align-items:baseline}.mmeta>div{flex:none;display:flex;gap:var(--so-space-sm);align-items:baseline}.mmeta dd{margin:0;white-space:nowrap;min-height:1.7em}
.pre{display:grid;grid-template-columns:auto minmax(0,1fr);gap:var(--so-space-2xs) var(--so-space-md);align-items:baseline}.ax{font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap}
.exp-line.after-list{border-top:1px dotted var(--so-line);margin-top:var(--so-space-xs);padding-top:var(--so-space-xs)}.exp-names{display:grid;grid-template-columns:repeat(auto-fill,minmax(9em,1fr));gap:var(--so-space-2xs) var(--so-space-md);margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-lg)}
.msec{display:grid;gap:var(--so-space-md);margin:0}
.tmpbox{background:var(--so-th);padding:var(--so-space-md) var(--so-space-lg);font-size:var(--so-text-menu);border-radius:var(--so-radius-sm)}.tmpbox ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-lg)}
.kv>tbody.hold{outline:1px solid var(--so-accent);outline-offset:-1px}.prop{display:grid;gap:var(--so-space-xs);margin:var(--so-space-sm) 0 0;padding-top:var(--so-space-sm);border-top:1px dashed var(--so-line-row)}.prop:first-child{margin-top:0;padding-top:0;border-top:0}.prop>div{display:grid;grid-template-columns:4em minmax(0,1fr);gap:var(--so-space-sm)}.prop dd{margin:0}
.view[id^="tmp-"] .sec>h2{margin-top:var(--so-space-md)}
.sent{display:block;max-width:40em}.files{margin:0;padding:0;list-style:none;display:grid;gap:var(--so-space-xs)}.more>summary{cursor:pointer;font-size:var(--so-text-menu)}.more[open]>summary{margin-bottom:var(--so-space-md)}.more .msec{margin-bottom:var(--so-space-md)}
.path{display:inline-flex;max-width:100%;min-width:0;vertical-align:bottom;font-family:var(--so-mono);font-size:var(--so-text-caption)}.pbase{flex:0 1 auto;min-width:0;overflow-wrap:anywhere}
details.tmore>summary{padding:var(--so-space-sm) var(--so-space-xs);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu)}details.tmore:not([open])+.tclip tbody>tr:nth-child(n+41){display:none}
details.tfile{border-top:1px solid var(--so-line-row);margin-top:var(--so-space-sm)}details.tfile>summary{padding:var(--so-space-sm) 0;cursor:pointer}
.flist{margin-top:var(--so-space-md)}
.fhead,details.frow>summary{display:grid;grid-template-columns:5.5em 4em minmax(0,1.2fr) minmax(0,2fr) minmax(0,1fr);gap:var(--so-space-md);padding:var(--so-space-sm) var(--so-space-lg);align-items:baseline}
.fhead{background:var(--so-th);font-size:var(--so-text-caption);color:var(--so-sub)}details.frow{border-top:1px solid var(--so-line-row)}details.frow>summary{cursor:pointer;list-style:none;font-size:var(--so-text-menu)}details.frow>summary::-webkit-details-marker{display:none}
.fplace,.fprob,.fask{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fplace{color:var(--so-sub);font-size:var(--so-text-caption)}details.frow[open]>summary .fprob{white-space:normal}
.fbody{margin:0;padding:var(--so-space-sm) var(--so-space-lg) var(--so-space-md);display:grid;gap:var(--so-space-sm);font-size:var(--so-text-menu);background:var(--so-th)}
details.frow:target{outline:2px solid var(--so-accent)}
details.fgroup{border-top:1px solid var(--so-line-row)}details.fgroup>summary{padding:var(--so-space-sm) var(--so-space-lg);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu);background:var(--so-th)}
.kind{justify-self:start;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md);white-space:nowrap}
.k-欠落{background:var(--so-th);color:var(--so-fg)}.k-矛盾{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.k-曖昧{background:var(--so-accent-soft);border-color:var(--so-accent-soft);color:var(--so-accent)}
.imp{margin-bottom:var(--so-space-xs)}.stg{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-2xs)}
.hk{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md);white-space:nowrap}.hk-range{background:var(--so-th);color:var(--so-fg)}.hk-ref{background:var(--so-th);border-color:var(--so-th);color:var(--so-sub)}.hk-other{background:var(--so-surface);border-style:dashed;color:var(--so-sub)}
.empty{padding:var(--so-space-2xl);text-align:center}.full{grid-column:1/-1}
.cards-head{display:flex;flex-wrap:wrap;gap:var(--so-space-xs) var(--so-space-md);align-items:baseline}.cards-head h2{margin:0}
:root{--stg-join:#1f3f7a;--stg-join-fill:#1f3f7a;--stg-all:#1b6a3a;--stg-all-fill:#1b6a3a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--stg-join:#8fb3ec;--stg-join-fill:#2f5fb8;--stg-all:#7fd49a;--stg-all-fill:#1f7a45}}
:root[data-theme="dark"]{--stg-join:#8fb3ec;--stg-join-fill:#2f5fb8;--stg-all:#7fd49a;--stg-all-fill:#1f7a45}
.scopebar[data-stg="join"]{--stg:var(--stg-join);--stg-fill:var(--stg-join-fill)}.scopebar[data-stg="all"]{--stg:var(--stg-all);--stg-fill:var(--stg-all-fill)}
.scopebar[data-stg]{border-left:4px solid var(--stg)}.so-theme-toggle{position:absolute;top:var(--so-space-md);right:var(--so-space-md)}
@media (min-width:761px){.page{padding-top:calc(var(--so-space-md) * 2 + 44px)}}
.stg-pill{background:var(--stg-fill,var(--so-th));border-color:var(--stg-fill,var(--so-line));color:#fff}
.sb-view{flex:1 1 100%;font-size:var(--so-text-menu);overflow-wrap:anywhere}
@media (max-width:1100px){.kpis.sum{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (min-width:1280px){.tcl.tfit td,.tcl.tfit th{min-width:0;padding-left:var(--so-space-sm);padding-right:var(--so-space-sm)}.tcl.tfit td.ck{min-width:9em}.tcl.tfit td.c-cond{min-width:7em}.tcl.tfit td.c-type{min-width:7.5em}.tcl.tfit td.c-type,.tcl.tfit td.c-type *,.tcl.tfit td.c-method,.tcl.tfit td.c-tester{white-space:normal}.tcl.tfit .tpill{white-space:normal}}
@media (max-width:760px){.layout{padding-top:calc(var(--so-space-md) * 2 + 44px)}.layout{display:block}.side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--so-line);padding:var(--so-space-md) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.tocbtn{display:block;width:100%;min-height:44px;padding:0 var(--so-space-xl);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);font-size:var(--so-text-body)}.side:not(.open) .sidebody{display:none}.side.open .sidebody{margin-top:var(--so-space-sm)}.page{padding:var(--so-space-lg) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.kpis,.kpis.sum,.grid2{grid-template-columns:repeat(2,minmax(0,1fr))}.scope-fields{grid-template-columns:minmax(0,1fr)}.rec>div{grid-template-columns:minmax(0,1fr);gap:var(--so-space-2xs)}.fhead{display:none}details.frow>summary{grid-template-columns:5.5em minmax(0,1fr)}.fprob{grid-column:1/-1}.fplace,.fask{display:none}.mbody{--mpx:var(--so-space-lg);--mk:3.75rem}.mmeta{display:flex;flex-wrap:wrap}.kv colgroup{display:none}.kv,.kv>tbody,.kv>tbody>tr,.kv>tbody>tr>th,.kv>tbody>tr>td{display:block;width:auto}.kv>tbody>tr>th{border-bottom:0;padding-bottom:var(--so-space-2xs)}}
`;
const STYLE = SO_CSS + '\n' + CSS_BODY;
const CSS_EXTRA = '';
// テストの種類の欄だけが使う見た目。種類を持たない JSON の HTML には入れない
const TYPE_CSS = ':root{--ti-0:#2f5fb8;--ti-1:#8059c0;--ti-2:#a8701f;--ti-3:#2f8a55}'
  + '.ticon{display:inline-flex;align-items:center;justify-content:center;width:1.7em;height:1.7em;border-radius:var(--so-radius-sm);color:#fff;font-size:var(--so-text-caption);font-weight:var(--so-weight-h1);flex:none}.ti-0{background:var(--ti-0)}.ti-1{background:var(--ti-1)}.ti-2{background:var(--ti-2)}.ti-3{background:var(--ti-3)}'
  + '.tcards-sec .cards-head{margin-bottom:var(--so-space-md)}.tcards{display:grid;grid-template-columns:repeat(auto-fit,minmax(13em,1fr));gap:var(--so-space-md)}'
  + '.tcard{font:inherit;text-align:left;display:flex;flex-direction:column;gap:var(--so-space-sm);min-width:0;padding:var(--so-space-md) var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-md);background:var(--so-surface);color:var(--so-fg);cursor:pointer}'
  + '.tcard[aria-pressed="true"]{border:2px solid var(--so-accent);padding:calc(var(--so-space-md) - 1px) calc(var(--so-space-lg) - 1px)}.tcard:focus-visible{outline:2px solid var(--so-accent);outline-offset:2px}'
  + '.tc-head{display:flex;align-items:center;gap:var(--so-space-sm)}.tc-name{font-size:var(--so-text-body);overflow-wrap:anywhere}.tc-sent{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub)}'
  + '.tc-foot{display:flex;align-items:baseline;justify-content:space-between;gap:var(--so-space-sm);margin-top:auto}.tc-n{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:1}.tc-n small{font-size:var(--so-text-caption);font-weight:var(--so-weight-body);color:var(--so-sub)}'
  + '.mpill{font-size:var(--so-text-caption);border:1px solid var(--so-line);border-radius:var(--so-radius-full);padding:0 var(--so-space-md);white-space:nowrap}'
  + '.pbar{display:flex;height:6px;border-radius:var(--so-radius-full);overflow:hidden;background:var(--so-line-row)}.pb{display:block;height:100%}.pb0{background:var(--so-ok)}.pb1{background:var(--so-fix)}.pb2{background:var(--so-warn)}.pb3{background:transparent}.tc-res{font-size:var(--so-text-caption);color:var(--so-sub)}'
  + '.tpills{display:flex;flex-wrap:wrap;align-items:center;gap:var(--so-space-sm);margin:0 0 var(--so-space-md)}.tbtn{font:inherit;font-size:var(--so-text-menu);min-height:36px;padding:0 var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-full);background:var(--so-surface);color:var(--so-fg);cursor:pointer}.tbtn[aria-pressed="true"]{background:var(--so-accent);border-color:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}'
  + '.tpill{white-space:nowrap}.prevsc{color:var(--so-sub);font-size:var(--so-text-caption)}.tcl td.c-type{min-width:9em}.tcl td.c-cond{min-width:9em}.tcl td.c-method{min-width:7em}'
  + '@media (max-width:760px){.tcards{grid-template-columns:minmax(0,1fr)}}';
// 種類の絞り込みの動き。種類を選ぶと、結果のボタンと、業務とシナリオの選択に重ねて、すべてに当たる行だけを出す
const TYPE_JS = `(function(){
var base=filterCases,openBase=openCase;
function curT(view){var b=view.querySelector('.tbtn[aria-pressed="true"]');return b?b.dataset.t:'';}
function setT(view,t){
 view.querySelectorAll('.tbtn').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.t===t));});
 view.querySelectorAll('.tcard').forEach(function(c){c.setAttribute('aria-pressed',String(t!==''&&c.dataset.t===t));});
 var p=view.querySelector('.filters .fbtn[aria-pressed="true"]');filterCases(view,p?p.dataset.f:'すべて');
}
filterCases=function(view,f){
 base(view,f);
 var t=curT(view);if(t==='')return;
 var n=0;view.querySelectorAll('.tc-row').forEach(function(r){if(r.dataset.type!==t)r.hidden=true;if(!r.hidden)n++;});
 view.querySelector('.shown').textContent=n;view.querySelector('.none-row').hidden=n>0;
};
openCase=function(c){var v=document.getElementById('cases-'+c.s),row=v&&v.querySelector('.tc-row[data-case="'+tid(c.s,c.id)+'"]');if(v&&row&&row.hidden&&v.querySelector('.tbtn'))setT(v,'');openBase(c);};
document.addEventListener('click',function(e){
 if(!e.target.closest)return;
 var b=e.target.closest('.tbtn'),c=e.target.closest('.tcard');
 if(b)setT(b.closest('.view'),b.dataset.t);
 else if(c)setT(c.closest('.view'),c.getAttribute('aria-pressed')==='true'?'':c.dataset.t);
});
})();
`;
// シナリオの画面だけが使う見た目。シナリオを持たない JSON の HTML には入れない
const SCN_CSS = '.scn-picks{display:flex;flex-wrap:wrap;gap:var(--so-space-md);margin:0 0 var(--so-space-md)}.scn-pick{display:flex;align-items:center;gap:var(--so-space-sm);max-width:100%;min-width:0;white-space:nowrap;font-size:var(--so-text-menu);color:var(--so-sub)}.scn-select{font:inherit;font-size:var(--so-text-menu);min-height:44px;max-width:100%;min-width:0;flex:1 1 auto;text-overflow:ellipsis;padding:0 var(--so-space-md);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg)}.sb-link.scn-link{text-decoration:underline}.tcl td.c-scn{white-space:nowrap}.tcl .biz-head th{text-align:left;background:var(--so-th);font-weight:var(--so-weight-h3)}.biz-n{font-family:var(--so-font-mono,monospace)}.biz-h{margin:var(--so-space-lg) 0 var(--so-space-sm)}td.num{text-align:right;font-variant-numeric:tabular-nums}tr.total td{font-weight:var(--so-weight-h3)}';
// 業務とシナリオで絞り込む選択の動き。業務を選ぶと、シナリオの選択がその業務のシナリオだけになる。結果のボタンの絞り込みと重ねて、すべてに当たる行だけを出す
const SCN_JS = `(function(){
var base=filterCases,openBase=openCase,ALL={};
function opts(view){var sp=view.querySelector('.sc-select');if(!sp)return[];var k=view.id;if(!ALL[k])ALL[k]=Array.prototype.map.call(sp.options,function(o){return{v:o.value,t:o.textContent,b:o.dataset.biz||''};});return ALL[k];}
function rebuild(view){
 var bp=view.querySelector('.biz-select'),sp=view.querySelector('.sc-select');if(!sp)return;
 var b=bp?bp.value:'',cur=sp.value;
 var all=opts(view);sp.textContent='';all.forEach(function(o){if(o.v===''||b===''||o.b===b){var e=document.createElement('option');e.value=o.v;e.textContent=o.t;if(o.b)e.dataset.biz=o.b;sp.appendChild(e);}});
 sp.value=cur;if(sp.value!==cur)sp.value='';
}
filterCases=function(view,f){
 base(view,f);
 var bp=view.querySelector('.biz-select'),sp=view.querySelector('.sc-select'),b=bp?bp.value:'',sc=sp?sp.value:'',n=0;
 view.querySelectorAll('.tc-row').forEach(function(r){if((b!==''&&r.dataset.biz!==b)||(sc!==''&&r.dataset.scn!==sc))r.hidden=true;if(!r.hidden)n++;});
 view.querySelectorAll('.biz-group').forEach(function(g){var m=g.querySelectorAll('.tc-row:not([hidden])').length;g.hidden=m===0;g.querySelector('.biz-n').textContent=m;});
 view.querySelector('.shown').textContent=n;view.querySelector('.none-row').hidden=n>0;
};
openCase=function(c){
 var v=document.getElementById('cases-'+c.s),row=v&&v.querySelector('.tc-row[data-case="'+tid(c.s,c.id)+'"]');
 if(v&&row&&row.hidden){var bp=v.querySelector('.biz-select'),sp=v.querySelector('.sc-select');if(bp)bp.value='';rebuild(v);if(sp)sp.value='';}
 openBase(c);
};
document.addEventListener('change',function(e){
 var s=e.target.closest?e.target.closest('.scn-select'):null;if(!s)return;
 var v=s.closest('.view');if(s.classList.contains('biz-select'))rebuild(v);
 var p=v.querySelector('.filters .fbtn[aria-pressed="true"]');filterCases(v,p?p.dataset.f:'すべて');
});
})();
`;
function renderPage(docs, store, J) {
  const stagesWithMd = docs.map(d => d.stage);
  const bases = [...new Set([...docs.flatMap(d => splitBases(d.base)), ...store.bases])];
  const askList = [...new Set(store.findings.slice().sort((a, b) => a.n - b.n).map(x => x.ask))];
  const parts = docs.map(d => renderStage(d, bases, store));
  // 工程ごとのサイドバー。件数は、その工程のテストケースの JSON から数える
  // data-mode は、サイドバーの切り替え(テスト実施、テスト設計)で出す項目。both はどちらでも出す。初めは「テスト実施」を選んだ状態で、設計の項目に hidden を付ける
  const md = m => ' data-mode="' + m + '"' + (m === 'design' ? ' hidden' : '');
  const item = (S, v, label, n, m, cls) => '<a class="item' + (cls ? ' ' + cls : '') + '" href="#' + v + '-' + esc(S) + '" data-v="' + v + '" data-n="' + n + '"' + md(m) + '><span>' + label + '</span><span class="cnt">' + n + '</span></a>';
  const sides = docs.map((d, i) => {
    const S = d.stage, c = parts[i].counts;
    const kai = ((d.state || []).find(r => r[0] === '回') || [])[1] || '';
    const modeSw = '<div class="swrow mode" role="group" aria-label="サイドバーに出す項目"><button type="button" class="mw on" data-m="run" aria-pressed="true">テスト実施</button><button type="button" class="mw" data-m="design" aria-pressed="false">テスト設計</button></div>';
    return '<nav class="side" data-side="' + esc(S) + '" aria-label="目次" hidden><button type="button" class="tocbtn" aria-expanded="false">目次</button><div class="sidebody">'
      + '<div class="stitle">テスト仕様書</div><div class="sname" title="' + esc(specName(d.bases)) + '">' + esc(specName(d.bases)).replace(/([_-])/g, '$1<wbr>') + '</div><div class="ssub"><span class="pill stage-pill">' + esc(S) + '</span>' + (kai ? '<span class="pill">' + esc(kai) + '</span>' : '') + '</div>' + modeSw
      + '<a class="item top" href="#state-' + esc(S) + '" data-v="state"' + md('both') + '><span>今回の状態</span></a>'
      + '<div class="grp"' + md('design') + '>テストケースの補足</div>' + item(S, 'cases', 'テストケース', c.cases, 'run') + item(S, 'tmp', '仮に決めた点', c.tmp, 'design') + item(S, 'gaps', '足りない箇所', c.gaps, 'design') + item(S, 'out', 'テストしない範囲', c.out, 'run')
      + '<div class="grp"' + md('design') + '>網羅表</div>' + (parts[i].hasMoves ? item(S, 'moves', '業務の流れと移るところ', c.moves, 'design') : '') + item(S, 'trace', '仕様のトレーサビリティ', c.trace, 'design') + (parts[i].hasHeads ? item(S, 'heads', '見出しの分け方', c.heads, 'design') : '') + item(S, 'matrix', 'テスト観点表', c.matrix, 'design') + item(S, 'tech', 'テスト技法の選定', c.tech, 'design')
      + '<div class="grp"' + md('design') + '>テストベースへの指摘</div><a class="item" href="#findings-' + esc(S) + '" data-v="findings-' + esc(S) + '" data-n="' + c.findings + '"' + md('design') + '><span>この工程の指摘</span><span class="cnt' + (c.findings > 0 ? ' warn' : '') + '">' + c.findings + '</span></a>'
      + Object.entries(parts[i].asks).map(([a, n]) => '<a class="item sub2" href="#who-' + esc(S) + '-' + askList.indexOf(a) + '" data-v="who-' + esc(S) + '-' + askList.indexOf(a) + '"' + md('design') + '><span class="ask">' + esc(a) + '</span><span class="cnt">' + n + '</span></a>').join('')
      + '<a class="item" href="#findings" data-v="findings"' + md('design') + '><span>全工程の指摘</span><span class="cnt">' + store.findings.length + '</span></a>'
      + '<div class="sfoot"><a class="item quiet" href="#record-' + esc(S) + '" data-v="record"' + md('design') + '><span>記録</span></a><a class="item quiet" href="#guide" data-v="guide"' + md('both') + '><span>読み方</span></a></div></div></nav>';
  }).join('\n');
  const d0 = docs[0], cnt = {};
  const typed = d0.stage !== '単体' && d0.cases.some(c => c.type);
  d0.cases.forEach(c => { cnt[resultKind(c)[0]] = (cnt[resultKind(c)[0]] || 0) + 1; });
  const extra = { stage: d0.stage, total: d0.cases.length, counts: Object.fromEntries(['合格', '不合格', '保留', '実行前'].map(k => [k, cnt[k] || 0])), sections: { 網羅: J.節.網羅.length, トレーサビリティ: J.節.トレーサビリティ.length, テスト技法の選定: J.節.テスト技法の選定.length, 仮に決めた点: J.節.仮に決めた点.length, 足りない箇所: J.節.足りない箇所.length, テストしない範囲: J.節.テストしない範囲.length, '読んだ範囲-ファイル': J.節.読んだ範囲.ファイル.length, '読んだ範囲-候補': J.節.読んだ範囲.候補.length, 見出しの分け方: J.節.見出しの分け方.length, 指摘: J.節.テストベースへの指摘.length } };
  const summary = { stages: Object.fromEntries(docs.map((d, i) => [d.stage, { file: d.file, open: [...new Set([d.cases[0], d.cases.find(c => resultKind(c)[0] === '保留')].filter(Boolean).map(c => tcId(d.stage, c.id)))], cases: d.cases.length, coverage: d.coverage.length, moves: d.coverage.filter(r => r[1] === MOVE_KIND).length, ids: d.cases.map(c => c.id), pages: parts[i].ids }])), findings: store.findings.length, bases: bases.length };
  const data = JSON.stringify(J).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>テスト仕様書</title>
<style>
${STYLE}${CSS_EXTRA}${d0.scn ? SCN_CSS : ''}${typed ? TYPE_CSS : ''}
</style>
<script>
${SO_JS}
</script></head><body>
<div class="layout">
${sides || '<nav class="side" aria-label="目次"><button type="button" class="tocbtn" aria-expanded="false">目次</button><div class="sidebody"><div class="stitle">テスト仕様書</div><div class="ssub">テストケースがまだない</div><a class="item" href="#findings" data-v="findings"><span>全工程の指摘</span><span class="cnt">' + store.findings.length + ' 件</span></a><a class="item" href="#guide" data-v="guide"><span>読み方</span></a></div></nav>'}
<main class="page">
${parts.map(p => p.pages).join('\n')}
${stagesWithMd.length ? '' : '<section class="view box empty" id="none" hidden><p>テストケースが、まだ 1 つもない。</p></section>'}
${renderFindings(store, stagesWithMd, Object.fromEntries(docs.map(d => [d.stage, new Set(d.cases.map(c => c.id))])), askList)}
${renderGuide()}
</main></div>
<dialog class="tcdlg" id="tcdlg" aria-label="テストケースの詳しい中身"><div class="mbody" id="mbody"></div><div class="mtool-inner" id="mtools" hidden><button type="button" class="fbtn" id="mprev">前へ</button><button type="button" class="fbtn" id="mnext">次へ</button><span class="pos" id="mpos"></span><button type="button" class="fbtn" id="mclose">閉じる</button></div></dialog>
<script id="summary" type="application/json">${JSON.stringify(Object.assign(summary, extra)).replace(/</g, '\\u003c')}</script>
<script id="data" type="application/json">${data}</script>
<script>
var IDS=${JSON.stringify(Object.fromEntries(docs.map(d => [d.stage, d.cases.map(c => c.id)]))).replace(/</g, '\\u003c')};
var STAGES=${JSON.stringify(stagesWithMd)};var ASKS=${JSON.stringify(askList).replace(/</g, '\\u003c')};var cur={stage:STAGES[0]||null,v:'state'};
var PAGE=/^(state|cases|tmp|gaps|moves|trace|heads|matrix|tech|out|record)-(.+)$/;
function has(s){return STAGES.indexOf(s)>=0;}
var DLG=document.getElementById('tcdlg'),opened=null;
function tid(s,id){return s+'-'+id.toLowerCase();}
function findCase(h){
 var list=(has(cur.stage)?[cur.stage]:[]).concat(STAGES),i,j,s,id;
 for(i=0;i<list.length;i++){s=list[i];if(IDS[s].indexOf(h)>=0)return{s:s,id:h};}
 for(i=0;i<STAGES.length;i++){s=STAGES[i];for(j=0;j<IDS[s].length;j++){id=IDS[s][j];if(h===s+'-'+id||h===tid(s,id))return{s:s,id:id};}}
 return null;
}
function caseHash(c){return STAGES.filter(function(s){return IDS[s].indexOf(c.id)>=0;}).length>1?c.s+'-'+c.id:c.id;}
function setHash(h){try{history.replaceState(null,'','#'+h);}catch(e){}}
function rowsOf(s){return Array.prototype.slice.call(document.querySelectorAll('[id="cases-'+s+'"] .tc-row'));}
function filterCases(view,f){
 var n=0;
 view.querySelectorAll('.tc-row').forEach(function(r){r.hidden=f!=='すべて'&&r.dataset.kind!==f;if(!r.hidden)n++;});
 view.querySelectorAll('.filters .fbtn').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.f===f));});
 view.querySelector('.shown').textContent=n;
 view.querySelector('.none-row').hidden=n>0;
}
function openCase(c){
 var key=tid(c.s,c.id),t=document.getElementById(key);if(!t)return;
 var rows=rowsOf(c.s),row=rows.filter(function(r){return r.dataset.case===key;})[0];
 if(row&&row.hidden)filterCases(document.getElementById('cases-'+c.s),'すべて');
 var shown=rows.filter(function(r){return!r.hidden;}),at=shown.indexOf(row);
 opened={c:c,shown:shown,at:at};
 var body=document.getElementById('mbody'),tl=document.getElementById('mtools');tl.hidden=true;DLG.appendChild(tl);body.textContent='';body.appendChild(t.content.cloneNode(true));var slot=body.querySelector('.mtools');if(slot){tl.hidden=false;slot.appendChild(tl);}
 document.getElementById('mpos').textContent=(at+1)+' / '+shown.length+' 件';
 document.getElementById('mprev').disabled=at<=0;document.getElementById('mnext').disabled=at>=shown.length-1;
 setHash(caseHash(c));
 if(!DLG.open)DLG.showModal();
 body.scrollTop=0;
}
function step(d){
 var r=opened&&opened.shown[opened.at+d];if(!r)return;
 var s=opened.c.s,id=IDS[s].filter(function(x){return tid(s,x)===r.dataset.case;})[0];
 openCase({s:s,id:id});
}
document.getElementById('mprev').addEventListener('click',function(){step(-1);});
document.getElementById('mnext').addEventListener('click',function(){step(1);});
document.getElementById('mclose').addEventListener('click',function(){DLG.close();});
DLG.addEventListener('click',function(e){if(e.target===DLG)DLG.close();});
DLG.addEventListener('close',function(){var c=findCase(decodeURIComponent(location.hash.slice(1)));if(!DLG.open&&c)setHash('cases-'+c.s);});
document.addEventListener('click',function(e){
 if(!e.target.closest)return;
 var f=e.target.closest('.filters .fbtn');if(f){filterCases(f.closest('.view'),f.dataset.f);return;}
 var r=e.target.closest('.tc-row');if(r&&!e.target.closest('a'))location.hash=r.dataset.case;
});
${typed ? TYPE_JS : ''}${d0.scn ? SCN_JS : ''}var MODE_OF={state:'both',guide:'both',cases:'run',out:'run',tmp:'design',gaps:'design',moves:'design',trace:'design',heads:'design',matrix:'design',tech:'design',findings:'design',record:'design'},mode='run';
function applyMode(){
 document.querySelectorAll('.side [data-mode]').forEach(function(e){e.hidden=e.dataset.mode!=='both'&&e.dataset.mode!==mode;});
 document.querySelectorAll('.side .mw').forEach(function(b){var on=b.dataset.m===mode;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});
}
function show(){
 var h=decodeURIComponent(location.hash.slice(1)),target=null,filt=null,m,cs=findCase(h);
 if(cs){cur.v='cases';cur.stage=cs.s;}
 else if((m=h.match(PAGE))&&has(m[2])){cur.v=m[1];cur.stage=m[2];}
 else if((m=h.match(/^(spec|coverage)-(.+)$/))&&has(m[2])){cur.v=m[1]==='spec'?'cases':'trace';cur.stage=m[2];}
 else if(h==='spec'||h==='coverage'){cur.v=h==='spec'?'cases':'trace';}
 else if((m=h.match(/^(findings|fs)-(.+)$/))&&has(m[2])){cur.v='findings';cur.stage=m[2];filt={st:m[2],key:'findings-'+m[2]};}
 else if((m=h.match(/^who-(.+)-(\\d+)$/))&&has(m[1])){cur.v='findings';cur.stage=m[1];filt={st:m[1],ask:m[2],key:h};}
 else if(h==='findings'||h==='flist'){cur.v='findings';filt={key:'findings'};}
 else if(/^指摘-\\d+$/.test(h)){cur.v='findings';filt={key:'findings'};target=h;}
 else if((m=h.match(/^tr-(.+)-\\d+$/))&&has(m[1])){cur.v='trace';cur.stage=m[1];target=h;}
 else if(h==='bases'){cur.v='record';}
 else if(h==='guide'){cur.v='guide';}
 if(cur.v==='findings'&&!filt)filt={key:'findings'};
 var id=cur.v==='findings'?'findings':cur.v==='guide'?'guide':(cur.stage?cur.v+'-'+cur.stage:'none');
 if(!document.getElementById(id)){cur.v='state';id=cur.stage?'state-'+cur.stage:'none';}
 var pm=MODE_OF[cur.v];if(pm&&pm!=='both')mode=pm;applyMode();
 var el=document.getElementById(id);
 document.querySelectorAll('.view').forEach(function(v){v.hidden=v!==el;});
 document.querySelectorAll('.side[data-side]').forEach(function(n){n.hidden=n.dataset.side!==cur.stage;n.classList.remove('open');var b=n.querySelector('.tocbtn');if(b)b.setAttribute('aria-expanded','false');});
 var key=cur.v==='findings'?filt.key:cur.v;
 document.querySelectorAll('.side .item').forEach(function(a){var on=a.dataset.v===key;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(cur.v==='findings')filterFindings(filt,target);
 if(target){var t2=document.getElementById(target);if(t2){for(var p=t2;p;p=p.parentElement){if(p.tagName==='DETAILS')p.open=true;if(p.classList&&p.classList.contains('tclip')&&p.previousElementSibling)p.previousElementSibling.open=true;}t2.scrollIntoView();}}else if(!cs){window.scrollTo(0,0);}
 if(cs)openCase(cs);else if(DLG.open)DLG.close();
}
function filterFindings(f,target){
 var any=0;
 document.querySelectorAll('details.frow').forEach(function(r){var ok=(!f.st||(' '+r.dataset.st+' ').indexOf(' '+f.st+' ')>=0)&&(f.ask==null||r.dataset.ask===f.ask);r.hidden=!ok;if(ok)any++;});
 var first=true;
 document.querySelectorAll('details.fgroup').forEach(function(g){var vis=g.querySelectorAll('details.frow:not([hidden])').length;g.hidden=!vis;if(!target){g.open=vis>0&&first;if(vis)first=false;}});
 document.getElementById('fnone').hidden=any>0||!document.querySelector('details.frow');
 document.getElementById('fall').hidden=!!(f.st||f.ask!=null);
 document.getElementById('fcrumb').textContent=f.st?f.st+' ・ テストベースへの指摘':'テストベースへの指摘';
 document.getElementById('ftitle').textContent=f.ask!=null?ASKS[+f.ask]+'に確かめる指摘':f.st?f.st+'に影響のある指摘':'全工程の指摘';
 document.getElementById('flead').textContent=(f.st?'この工程に影響のある指摘 ':'工程をまたいだ指摘の全件 ')+any+' 件。1 行を押すと、直し方の案と工程ごとの影響が開く。';
}
document.addEventListener('click',function(e){if(!e.target.closest)return;var b=e.target.closest('.tocbtn');if(b){var n=b.closest('.side');n.classList.toggle('open');b.setAttribute('aria-expanded',n.classList.contains('open')?'true':'false');return;}
 var mw=e.target.closest('.mw');if(mw){mode=mw.dataset.m;var cm=MODE_OF[cur.v];applyMode();if(cm&&cm!=='both'&&cm!==mode&&cur.stage)location.hash='state-'+cur.stage;return;}
 var a=e.target.closest('.side a');if(!a)return;
 var sd=a.closest('.side');sd.classList.remove('open');var tb=sd.querySelector('.tocbtn');if(tb)tb.setAttribute('aria-expanded','false');});
window.addEventListener('hashchange',show);show();
</script></body></html>

`;
}

const argv = process.argv.slice(2);
const yes = argv.includes('--yes');
const args = argv.filter((a) => a !== '--yes');
if (args.length !== 2 || !args[0] || !args[1]) {
  process.stderr.write('理由: 引数が、node render-html.js <テストケースの JSON のパス> <出力する HTML のパス> [--yes] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
  process.exit(2);
}
const [jsonPath, outPath] = args;
let J;
try { J = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を読めない(' + (e.code || e.message) + ')', 'テストケースの JSON のパスと中身の書き方を確かめてから、もう一度実行する'); }
const errors = validateFile(jsonPath);
if (errors.length) fail(jsonPath + ' が、テストケースの JSON の形から外れている。\n' + errors.join('\n'), 'node check-test-cases-json.js で外れた箇所を確かめて直してから、もう一度実行する');
loadViewTable();
loadTypes();
const { doc: DOC, store: STORE } = toDoc(J, path.basename(jsonPath), path.dirname(path.resolve(jsonPath)));
const html = codeSpans(renderPage([DOC], STORE, J));
// 書く前に、今ある HTML と書く中身を比べる。同じ中身なら書かず、違う中身は --yes があるときだけ上書きする
let current = null;
try { current = fs.readFileSync(outPath, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') fail(outPath + ' を読めない(' + e.code + ')', '出力する HTML のパスの権限を確かめてから、もう一度実行する'); }
if (current === html) { process.stdout.write('変更なし: ' + outPath + '\n'); process.exit(0); }
if (current !== null && !yes) { process.stdout.write('上書き: ' + outPath + '\n'); process.exit(3); }
try { fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true }); fs.writeFileSync(outPath, html); } catch (e) { fail(outPath + ' を書けない(' + e.code + ')', '出力する HTML のフォルダに書けるかを確かめてから、もう一度実行する'); }
process.stdout.write('書いた: ' + outPath + '(テストケース ' + J.テストケース.length + ' 件)\n');
