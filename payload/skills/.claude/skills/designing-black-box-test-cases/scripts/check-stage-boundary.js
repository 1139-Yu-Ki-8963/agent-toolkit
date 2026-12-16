#!/usr/bin/env node
// 目的: テストケースの md が、工程の範囲と書き方の決まりに合うかを確かめる(決まりの中身は下の段落)。
// 引数: <テストケースの md のパス>
// 読むもの: 引数の md と、その行「- テストベース:」のファイルと、同じフォルダの read-masked.mjs
// 書くもの: なし(結果を標準出力に出す)
// 終了コード: 0 は問題なし。1 は違反あり(標準出力に 1 行 1 件)。2 は呼び出しの誤りか、md を読めないか、名前の形が違う
//
// テストケースの md が、references/テストケースの作り方.md の章「工程ごとの責務の境界」の、機械で見分けられる工程の範囲の決まりと、章「テストケースの md の雛形」の、節「仕様のトレーサビリティ」と節「見出しの分け方」を持つ決まり、節「仕様のトレーサビリティ」の扱いと節「網羅」の種類「工程の単位」の × の行の決まり、テストケースの表の 15 列と、列「前提条件」「つながる前の行」「準備」の書き方の決まりに合うかを確かめる。テストケースの ID は欠番を持ってよく、「TC-<番号>〜TC-<番号>」の範囲が欠番をまたがないかを確かめる。ブラックボックスの md が、作業用の矛-番号を持たないかと、テストケースの表の列「前提条件」「準備」「手順」と列「期待結果」の外した項目の文のほかが指摘-番号を持たないかと、列「準備」「手順」と列「期待結果」の外した項目の文のほかが部品を画面の上の位置で指す語句(「1 つ目の入力欄」)を持たないかを確かめる。テストケースの表の列「前提条件」「準備」「手順」「期待結果」が伏せた字「<パスワードの字>」を持たないかと、md のどの行も、行「- テストベース:」のファイルを同じフォルダの read-masked.mjs で伏せたときに伏せる 4 字以上の値(テストベースが書いたパスワードの字)を持たないかを確かめる。
// 使い方: node check-stage-boundary.js <テストケースの md のパス>
// md の名前は テストケース-<工程>.md か テストケース-<工程>-<番号>.md(ブラックボックス)、
// テストケース-<工程>-経験ベース.md か テストケース-<工程>-経験ベース-<番号>.md(経験ベース)。
// 終了コード: 0 は問題なし(標準出力に「問題なし:」で始まる 1 行)。1 は違反あり(標準出力に 1 行 1 件)。
//             2 は呼び出しの誤りか、md を読めないか、名前の形が違う(標準エラーに「失敗:」で始まる理由)。
'use strict';
const fs = require('fs');
const path = require('path');

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(2); }

const args = process.argv.slice(2);
if (args.length !== 1) { process.stderr.write('使い方: node check-stage-boundary.js <テストケースの md のパス>\n'); process.exit(2); }
const mdPath = args[0];
const name = path.basename(mdPath);
const m = name.match(/^テストケース-(単体|結合|総合)(-経験ベース)?(?:-(\d+))?\.md$/);
if (!m) fail(name + ' の名前が、テストケース-<工程>.md か テストケース-<工程>-経験ベース.md の形でない');
const stage = m[1];
const experience = !!m[2];
let text;
try { text = fs.readFileSync(mdPath, 'utf8'); } catch (e) { fail(mdPath + ' を読めない(' + e.code + ')'); }
const lines = text.split(/\r?\n/);

// 表の行を、セルの配列にする(見出しの行と区切りの行を除く)
const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim());
function tableAfter(at) {
  let i = at;
  while (i < lines.length && !(/^\|/.test(lines[i]) && /^\|\s*:?-/.test(lines[i + 1] || ''))) {
    if (i > at && /^## /.test(lines[i])) return null;
    i++;
  }
  if (i >= lines.length) return null;
  const head = cells(lines[i]);
  const rows = [];
  for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
  return { head, rows };
}
const section = title => { const at = lines.findIndex(l => l.trim() === '## ' + title); return at < 0 ? null : tableAfter(at); };

const cases = tableAfter(0);
if (!cases || cases.head[0] !== 'ID' || cases.head[1] !== '対象') fail(name + ' の最初の表が、列「ID」「対象」で始まるテストケースの表でない');
const problems = [];
const where = (id, what) => problems.push(stage + ' の ' + id + ': ' + what);

// どの md にも: 対象の書き方
for (const r of cases.rows) {
  const id = r[0], target = r[1] || '';
  if (stage === '単体' && target.includes('→')) where(id, '単体のテストケースの対象「' + target + '」が「→」を持つ(移るところの受け渡しは結合で確かめる)');
  if (stage === '結合' && !target.includes('→')) where(id, '結合のテストケースの対象「' + target + '」が「→」を持たない(1 つの機能の中のことは単体で確かめる)');
}

if (!experience && cases.rows.length) {
  const tech = section('テスト技法の選定');
  if (!tech) fail(name + ' に節「テスト技法の選定」の表がない');
  const col = t => tech.head.indexOf(t);
  const used = (r, t) => col(t) >= 0 && /^使った/.test(r[col(t)] || '');
  for (const t of ['境界値分析', '同値分割法', 'シナリオテスト']) if (col(t) < 0) fail(name + ' の節「テスト技法の選定」に列「' + t + '」がない');
  const cov = section('網羅');
  const kinds = cov ? cov.rows.map(r => r[1]) : [];
  if (stage === '単体') {
    for (const r of tech.rows) if (used(r, 'シナリオテスト')) where('テスト技法の選定「' + r[0] + '」', 'シナリオテストを「使った」にしている(シナリオテストは結合と総合で使う)');
  }
  if (stage === '結合') {
    for (const r of tech.rows) for (const t of ['境界値分析', '同値分割法']) if (used(r, t)) where('テスト技法の選定「' + r[0] + '」', t + 'を「使った」にしている(値の範囲と端は単体で確かめる)');
    if (!tech.rows.some(r => used(r, 'シナリオテスト'))) where('テスト技法の選定', 'シナリオテストを「使った」のテスト条件がない(流れを通すテスト条件を 1 件作る)');
    const flows = new Set((cov ? cov.rows : []).filter(r => r[1] === '移るところ').map(r => ((r[0] || '').match(/\((業務：[^()]*)\)\s*$/) || [])[1]).filter(Boolean));
    const main = kinds.filter(k => k === '業務の流れ(主要業務)').length;
    if (main < Math.max(1, flows.size)) where('網羅', '種類「業務の流れ(主要業務)」の行が ' + main + ' 行で、業務の流れ ' + Math.max(1, flows.size) + ' 本より少ない');
  }
  if (stage === '総合') {
    for (const r of tech.rows) if (used(r, '境界値分析')) where('テスト技法の選定「' + r[0] + '」', '境界値分析を「使った」にしている(値の範囲と端は単体で確かめる)');
    if (!tech.rows.some(r => used(r, 'シナリオテスト'))) where('テスト技法の選定', 'シナリオテストを「使った」のテスト条件がない');
    if (!kinds.some(k => /^業務の流れ\((主要|例外)業務\)$/.test(k))) where('網羅', '種類「業務の流れ(主要業務)」か「業務の流れ(例外業務)」の行がない');
  }
}

// ブラックボックスの md: 範囲の見出しの行の扱いと、網羅の × の行。節「仕様のトレーサビリティ」か節「見出しの分け方」がないときは、違反とする
const trace = experience ? null : section('仕様のトレーサビリティ');
const heads = experience ? null : section('見出しの分け方');
for (const [t, s] of [['仕様のトレーサビリティ', trace], ['見出しの分け方', heads]]) if (!experience && !s) where(t, '節「' + t + '」の表がない(雛形の節は、行が 0 件のときも表の見出しの行を持つ)');
if (trace && heads) {
  const files = new Map();
  const fileOf = f => { if (!files.has(f)) files.set(f, { pre: null, list: [], n: 0, seen: 0 }); return files.get(f); };
  for (const r of heads.rows) {
    const h = { name: r[1] || '', kind: r[2] || '', out: [] };
    if (h.name === '(見出しの前)') fileOf(r[0]).pre = h; else fileOf(r[0]).list.push(h);
  }
  const at = r => { const x = (r[0] || '').match(/^(.*):(\d+)(?:-(\d+))?$/); return x ? { f: x[1], n: +(x[3] || x[2]) - +x[2] + 1 } : null; };
  const listed = new Set(heads.rows.map(r => r[0]));
  const unlisted = new Set(trace.rows.map(at).filter(p => p && !listed.has(p.f)).map(p => p.f));
  for (const f of unlisted) where('見出しの分け方', f + ' の行が節「仕様のトレーサビリティ」にあるのに、節「見出しの分け方」にこのファイルの行が 1 行もない');
  for (const r of trace.rows) { const p = at(r); if (p && r[2] === '見出し') fileOf(p.f).n += p.n; }
  for (const [f, v] of files) if (!unlisted.has(f) && v.n !== v.list.length) where('見出しの分け方', f + ' の見出しの行が ' + v.list.length + ' 行で、節「仕様のトレーサビリティ」の扱い「見出し」の行 ' + v.n + ' 行と数が合わない');
  for (const r of trace.rows) {
    const p = at(r);
    const v = p && files.get(p.f);
    if (!v || v.n !== v.list.length) continue;
    if (r[2] === '見出し') { v.seen += p.n; continue; }
    const h = v.seen ? v.list[v.seen - 1] : v.pre;
    if (!h || h.kind !== '範囲') continue;
    if (r[2] === '参照の見出しの決まり(候補の外)') where('仕様のトレーサビリティ「' + r[0] + '」', '範囲の見出し「' + h.name + '」の行の扱いが「参照の見出しの決まり(候補の外)」である(この扱いは参照の見出しの行だけに使い、範囲の見出しの行は「候補の外」とする)');
    if (r[2] === '候補の外') h.out.push(r[0]);
  }
  const cov = section('網羅');
  const has = (reason, loc) => (reason || '').replace(/^[^(]*\(/, '').replace(/\)[^)]*$/, '').split('、').map(t => t.trim()).includes(loc);
  for (const v of files.values()) for (const h of [v.pre].concat(v.list)) {
    if (!h || !h.out.length) continue;
    const rows = (cov ? cov.rows : []).filter(r => r[0] === '工程の単位: ' + h.name && r[1] === '工程の単位' && r[3] === '×');
    if (!rows.length) where('網羅', '範囲の見出し「' + h.name + '」が扱い「候補の外」の行(' + h.out.join('、') + ')を持つのに、「工程の単位: ' + h.name + '」の × の行がない');
    else if (!rows.some(r => h.out.every(loc => has(r[4], loc)))) where('網羅「工程の単位: ' + h.name + '」', '確かめていない理由の括弧が、扱い「候補の外」の行(' + h.out.join('、') + ')のすべてを持たない');
  }
}
// ブラックボックスの md のテストケースの表: 15 列の並びと、列「前提条件」「つながる前の行」「準備」の書き方(テストケースが 0 件の md と、経験ベースの md には当てない)
const COLS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', '結果(合格、不合格、保留)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
if (!experience && cases.rows.length && cases.head.join('|') !== COLS.join('|')) where('テストケースの表', '列が「' + COLS.join('、') + '」の 15 列でない(古い 14 列の md は、スキルを流し直して 15 列で書き直す)');
else if (!experience && cases.rows.length) for (const r of cases.rows) {
  const [id, pre, prev, prep] = [r[0], r[5] || '', r[6] || '', r[7] || ''];
  if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/.test(pre)) where(id, '列「前提条件」が「だれ: <アカウントの種類>。画面: <画面の名前>(<URL か 仮-番号>)。データ: <データの状態>。」の形でない');
  if (pre.includes('前の行') || cases.rows.some(x => x[0] && pre.includes(x[0]))) where(id, '列「前提条件」が、表の行の ID か「前の行」の語を持つ(前提条件は、前の行を指さずに、その行だけで分かる状態で書く)');
  if (prev !== 'なし' && !prev.split('、').every(x => x !== id && cases.rows.some(y => y[0] === x))) where(id, '列「つながる前の行」が、「なし」か、この行でない表の行の ID を「、」で並べたものでない(「' + prev + '」)');
  if (!prep.trim()) where(id, '列「準備」が空である(テストで使う値か「なし」を書く)');
}
// どの md にも: 「TC-<番号>〜TC-<番号>」の範囲は、テストケースの表にない ID をまたがない(ID は流し直しても振り直さず、消したテストケースの ID は欠番になるため)
const have = new Set(cases.rows.map(r => r[0]));
for (const span of new Set(text.match(/TC-\d+〜TC-\d+/g) || [])) {
  const [a, b] = span.match(/\d+/g);
  const miss = [];
  for (let k = +a; k <= Math.min(+b, +a + 9999) && miss.length < 5; k++) { const id = 'TC-' + String(k).padStart(a.length, '0'); if (!have.has(id)) miss.push(id); }
  if (miss.length) where('範囲「' + span + '」', 'テストケースの表にない ' + miss.join('、') + ' をまたぐ(欠番をまたぐ範囲は、欠番の前と後に分けて書く)');
}
// ブラックボックスの md: 作業用の矛-番号を持たない(SKILL.md の step 6-4 が、すべての節とテストケースの表の矛-番号を、指摘-番号に書き換えるため)。節「仕様のトレーサビリティ」の列「原文」は、テストベースの文の写しなので見ない
const traceAt = lines.findIndex(l => l.trim() === '## 仕様のトレーサビリティ'), traceEnd = traceAt < 0 ? -1 : lines.findIndex((l, k) => k > traceAt && /^## /.test(l));
if (!experience) lines.forEach((l, k) => { const s = traceAt >= 0 && k > traceAt && (traceEnd < 0 || k < traceEnd) && /^\|/.test(l) ? cells(l).filter((_, j) => j !== 1).join(' | ') : l; for (const x of new Set(s.match(/矛-\d+/g) || [])) where((k + 1) + ' 行', '作業用の番号「' + x + '」が残っている(md に書く矛盾の番号は、step 6-4 で指摘-番号に書き換える)'); });
// ブラックボックスの md のテストケースの表: 矛盾の項目の部品と値は、列「前提条件」「準備」「手順」で、役割の呼び名と仮-番号で指す(指摘-番号と、画面の上の位置で指さない)。指摘-番号は、列「期待結果」の外した項目の文だけに書く。列「準備」「手順」「期待結果」は、部品を画面の上の位置で指さない(列「期待結果」の外した項目の文は見ない)
const POS = /(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)/g;
if (!experience && cases.rows.length && cases.head.join('|') === COLS.join('|')) for (const r of cases.rows) for (const [k, col] of [[5, '前提条件'], [7, '準備'], [8, '手順'], [9, '期待結果']]) {
  const v = k === 9 ? (r[k] || '').replace(/外した項目: [^()]*\(設計書の矛盾。指摘-\d+\)/g, '') : r[k] || '';
  for (const x of new Set(v.match(/指摘-\d+/g) || [])) where(r[0], '列「' + col + '」が' + (k === 9 ? '、外した項目の文のほかに' : '') + '指摘-番号「' + x + '」を持つ(矛盾の項目の部品と値は、役割の呼び名と仮-番号で指し、指摘-番号は列「期待結果」の外した項目の文だけに書く)');
  if (k >= 7) for (const x of new Set(v.match(POS) || [])) where(r[0], '列「' + col + '」が、部品を画面の上の位置「' + x + '」で指す(部品は、役割の呼び名と仮-番号で指す)');
}
// テストケースの表(15 列): 列「前提条件」「準備」「手順」「期待結果」は、read-masked.mjs が伏せた字「<パスワードの字>」を写さない(正しいログインの情報は、アカウントの参照で書く)
const MASK = '<パスワードの字>';
const REF = '(正しいログインの情報は、字を書かず、「<アカウントの種類> のパスワード」のようにアカウントの参照で書く)';
if (cases.head.join('|') === COLS.join('|')) for (const r of cases.rows) for (const [k, col] of [[5, '前提条件'], [7, '準備'], [8, '手順'], [9, '期待結果']]) if ((r[k] || '').includes(MASK)) where(r[0], '列「' + col + '」が、伏せた字「' + MASK + '」を持つ' + REF);
// どの md にも: 行「- テストベース:」のファイルを read-masked.mjs の maskLines で伏せたときに伏せる 4 字以上の値(テストベースが書いたパスワードの字)を、md のどの行も持たない。違反の行には、値を書かず、テストベースの行の番号だけを書く
const baseLine = lines.find(l => /^- テストベース:/.test(l));
const bases = baseLine ? baseLine.replace(/^- テストベース:\s*/, '').split(/、|,\s*/).map(s => s.trim().replace(/^`(.*)`$/, '$1')).filter(Boolean) : [];
// テストベースのパスは、絶対のパスか、今のフォルダか、md のフォルダとその上のフォルダのどれかからの相対のパスとして探す
function findBase(f) {
  const dirs = [process.cwd()];
  for (let d = path.dirname(path.resolve(mdPath)); ; d = path.dirname(d)) { dirs.push(d); if (path.dirname(d) === d) break; }
  for (const p of path.isAbsolute(f) ? [f] : dirs.map(d => path.join(d, f))) { try { if (fs.statSync(p).isFile()) return p; } catch (e) { /* 次の候補を見る */ } }
  return null;
}
const firstHead = lines.findIndex(l => /^## /.test(l));
const caseIds = new Set(cases.rows.map(r => r[0]));
import(require('url').pathToFileURL(path.join(__dirname, 'read-masked.mjs')).href).then(({ maskLines }) => {
  let compared = 0;
  const seen = new Set();
  for (const b of bases) {
    const p = findBase(b);
    let t;
    try { t = p && fs.readFileSync(p, 'utf8'); } catch (e) { t = null; }
    if (t == null) continue;
    compared++;
    for (const [n, vs] of maskLines(t).values) for (const v of vs) {
      if (v.length < 4 || v.includes(MASK)) continue;
      lines.forEach((l, k) => {
        if (!l.includes(v)) return;
        const c = /^\|/.test(l) && (firstHead < 0 || k < firstHead) ? cells(l) : null;
        const ats = c && caseIds.has(c[0]) ? c.map((x, j) => x.includes(v) ? [c[0], '列「' + cases.head[j] + '」が、'] : null).filter(Boolean) : [[(k + 1) + ' 行', '']];
        for (const [id, col] of ats) {
          if (seen.has(id + col + '\n' + v)) continue;
          seen.add(id + col + '\n' + v);
          where(id, col + 'テストベース ' + b + ' の ' + n + ' 行のパスワードの字を持つ' + REF);
        }
      });
    }
  }
  if (problems.length) {
    for (const p of problems) process.stdout.write('違反: ' + p + '\n');
    process.exit(1);
  }
  process.stdout.write('問題なし: ' + mdPath + '(' + stage + (experience ? '、経験ベース' : '') + '、テストケース ' + cases.rows.length + ' 件、パスワードの字を比べたテストベース ' + compared + ' 件(行「- テストベース:」の ' + bases.length + ' 件のうち))\n');
}, e => fail(path.join(__dirname, 'read-masked.mjs') + ' を読み込めない(' + e.message + ')'));
