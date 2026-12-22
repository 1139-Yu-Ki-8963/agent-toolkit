#!/usr/bin/env node
// 目的: テストケースの JSON が、工程の範囲と書き方の決まり(工程ごとの対象と技法と業務の流れ、トレーサビリティと見出しの分け方、前提条件と準備の書き方、作業用の番号と画面の上の位置の語句とパスワードの字を持たないこと)に合うかを確かめる。
// 引数: <テストケースの JSON のパス>(名前は テストケース-<工程>.json か テストケース-<工程>-<番号>.json)
// 読むもの: 引数の JSON と、その欄「テストベース」のファイルと、同じフォルダの read-masked.mjs
// 書くもの: なし(結果を標準出力に出す)
// 終了コード: 0 は問題なし。1 は違反あり(標準出力に 1 行 1 件)。2 は呼び出しの誤りか、JSON を読めないか、名前の形が違う
//
// 決まりの中身は、references/テストケースの作り方.md の章「工程ごとの責務の境界」と、references/テストケースの JSON の形.md が決める。
// 形そのもの(欄の抜け、空の値、決まった値の外)は check-test-cases-json.js が確かめるので、この検査は、形が合った JSON の中身の決まりだけを見る。
// write-test-cases-json.js は、checkBoundary(obj, 名前か工程, 設定) を呼んで、書く前に同じ決まりを確かめる。
'use strict';
const fs = require('fs');
const path = require('path');

const STAGES = ['単体', '結合', '総合'];
const NAME_RE = /^テストケース-(単体|結合|総合)(?:-(\d+))?\.json$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const A = v => (Array.isArray(v) ? v : []);
const O = v => (isObj(v) ? v : {});
const S = v => (typeof v === 'string' ? v : '');
// 部品を画面の上の位置で指す語句(「1 つ目の入力欄」)
const POS = /(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)/g;
const MASK = '<パスワードの字>';
const REF = '(正しいログインの情報は、字を書かず、「<アカウントの種類> のパスワード」のようにアカウントの参照で書く)';

// 名前か工程の語から、工程を返す。形が違うときは null
function stageOf(nameOrStage) {
  if (STAGES.includes(nameOrStage)) return nameOrStage;
  const m = String(nameOrStage).match(NAME_RE);
  return m ? m[1] : null;
}

// JSON の中の文字列を、場所の名前と一緒にすべて集める
function collectStrings(v, p, out) {
  if (typeof v === 'string') out.push({ path: p, value: v });
  else if (Array.isArray(v)) v.forEach((x, i) => collectStrings(x, p + '[' + i + ']', out));
  else if (isObj(v)) for (const k of Object.keys(v)) collectStrings(v[k], p ? p + '.' + k : k, out);
  return out;
}

// 文字列の場所から、テストケースの欄の名前を返す(前提条件、準備、手順、期待結果、ほか)
function caseColumn(rest) {
  if (rest.startsWith('前提条件')) return '前提条件';
  if (rest.startsWith('準備')) return '準備';
  if (/^手順\[\d+\]\.手順$/.test(rest)) return '手順';
  if (/^手順\[\d+\]\.期待結果$/.test(rest)) return '期待結果';
  return rest;
}

// テストベースのファイルを、絶対のパスか、検索するフォルダからの相対のパスとして探す
function findBase(f, dirs) {
  for (const p of path.isAbsolute(f) ? [f] : dirs.map(d => path.join(d, f))) {
    try { if (fs.statSync(p).isFile()) return p; } catch (e) { /* 次の候補を見る */ }
  }
  return null;
}

// 戻り値: Promise<{ problems: 文字列の配列, compared: 比べたテストベースの数, bases: 欄「テストベース」の数 }>
// opts.baseDirs: テストベースを探すフォルダ(省略したときは今のフォルダ)
async function checkBoundary(obj, nameOrStage, opts = {}) {
  const stage = stageOf(nameOrStage);
  if (!stage) throw new Error(nameOrStage + ' の名前が、テストケース-<工程>.json の形でない');
  const problems = [];
  const where = (id, what) => problems.push(stage + ' の ' + id + ': ' + what);
  if (obj['工程'] !== stage) where('工程', '欄「工程」が「' + obj['工程'] + '」で、名前の工程「' + stage + '」と違う');
  const cases = A(obj['テストケース']);
  const sec = O(obj['節']);
  const idOf = tc => S(O(tc)['ID']);
  const caseIds = new Set(cases.map(idOf));

  // 工程ごとの対象の書き方
  for (const tc of cases) {
    const id = idOf(tc), target = S(O(tc)['対象']);
    if (stage === '単体' && target.includes('→')) where(id, '単体のテストケースの対象「' + target + '」が「→」を持つ(移るところの受け渡しは結合で確かめる)');
    if (stage === '結合' && !/^(画面|処理|外部|終わりの状態|失敗の扱い)：/.test(target)) where(id, '結合のテストケースの対象「' + target + '」が、段(<種類>：<段の名前>)、流れ、終わりの状態、失敗の扱いのどの形でもない(1 つの機能の中のことは単体で確かめる)');
  }

  // 工程ごとの技法と、網羅の業務の流れ
  if (cases.length) {
    const tech = A(sec['テスト技法の選定']);
    const cov = A(sec['網羅']).map(O);
    const kinds = cov.map(r => r['種類']);
    const used = (r, t) => O(O(O(r)['技法'])[t])['判定'] === '使った';
    const cond = r => S(O(r)['テスト条件']);
    if (stage === '単体') {
      for (const r of tech) if (used(r, 'シナリオテスト')) where('テスト技法の選定「' + cond(r) + '」', 'シナリオテストを「使った」にしている(シナリオテストは結合と総合で使う)');
    }
    if (stage === '結合') {
      for (const r of tech) for (const t of ['境界値分析', '同値分割法']) if (used(r, t)) where('テスト技法の選定「' + cond(r) + '」', t + 'を「使った」にしている(値の範囲と端は単体で確かめる)');
      if (!tech.some(r => used(r, 'シナリオテスト'))) where('テスト技法の選定', 'シナリオテストを「使った」のテスト条件がない(結合のテスト条件は、テストケースの単位ごとにシナリオテストで作る)');
      const flows = new Set(cov.filter(r => r['種類'] === '移るところ').map(r => (S(r['確かめるべきもの']).match(/\((業務：[^()]*)\)\s*$/) || [])[1]).filter(Boolean));
      const main = kinds.filter(k => k === '業務の流れ(主要業務)').length;
      if (main < Math.max(1, flows.size)) where('網羅', '種類「業務の流れ(主要業務)」の行が ' + main + ' 行で、業務の流れ ' + Math.max(1, flows.size) + ' 本より少ない');
    }
    if (stage === '総合') {
      for (const r of tech) if (used(r, '境界値分析')) where('テスト技法の選定「' + cond(r) + '」', '境界値分析を「使った」にしている(値の範囲と端は単体で確かめる)');
      if (!tech.some(r => used(r, 'シナリオテスト'))) where('テスト技法の選定', 'シナリオテストを「使った」のテスト条件がない');
      if (!kinds.some(k => /^業務の流れ\((主要|例外)業務\)$/.test(k))) where('網羅', '種類「業務の流れ(主要業務)」か「業務の流れ(例外業務)」の行がない');
    }
  }

  // 範囲の見出しの行の扱いと、網羅の × の行
  {
    const trace = A(sec['トレーサビリティ']).map(O);
    const heads = A(sec['見出しの分け方']).map(O);
    const files = new Map();
    const fileOf = f => { if (!files.has(f)) files.set(f, { pre: null, list: [], n: 0, seen: 0 }); return files.get(f); };
    for (const r of heads) {
      const h = { name: S(r['見出し']), kind: S(r['分け方']), out: [] };
      if (h.name === '(見出しの前)') fileOf(S(r['ファイル'])).pre = h; else fileOf(S(r['ファイル'])).list.push(h);
    }
    const loc = r => S(r['ファイル']) + ':' + (r['開始行'] === r['終了行'] ? r['開始行'] : r['開始行'] + '-' + r['終了行']);
    const at = r => (Number.isInteger(r['開始行']) && Number.isInteger(r['終了行']) ? { f: S(r['ファイル']), n: r['終了行'] - r['開始行'] + 1 } : null);
    const listed = new Set(heads.map(r => S(r['ファイル'])));
    const unlisted = new Set(trace.map(at).filter(p => p && !listed.has(p.f)).map(p => p.f));
    for (const f of unlisted) where('見出しの分け方', f + ' の行が節「トレーサビリティ」にあるのに、節「見出しの分け方」にこのファイルの行が 1 行もない');
    for (const r of trace) { const p = at(r); if (p && r['扱い'] === '見出し') fileOf(p.f).n += p.n; }
    for (const [f, v] of files) if (!unlisted.has(f) && v.n !== v.list.length) where('見出しの分け方', f + ' の見出しの行が ' + v.list.length + ' 行で、節「トレーサビリティ」の扱い「見出し」の行 ' + v.n + ' 行と数が合わない');
    for (const r of trace) {
      const p = at(r);
      const v = p && files.get(p.f);
      if (!v || v.n !== v.list.length) continue;
      if (r['扱い'] === '見出し') { v.seen += p.n; continue; }
      const h = v.seen ? v.list[v.seen - 1] : v.pre;
      if (!h || h.kind !== '範囲') continue;
      if (r['扱い'] === '参照の見出しの決まり(候補の外)') where('トレーサビリティ「' + loc(r) + '」', '範囲の見出し「' + h.name + '」の行の扱いが「参照の見出しの決まり(候補の外)」である(この扱いは参照の見出しの行だけに使い、範囲の見出しの行は「候補の外」とする)');
      if (r['扱い'] === '候補の外') h.out.push(loc(r));
    }
    const cov = A(sec['網羅']).map(O);
    const has = (reason, l) => S(reason).replace(/^[^(]*\(/, '').replace(/\)[^)]*$/, '').split('、').map(t => t.trim()).includes(l);
    for (const v of files.values()) for (const h of [v.pre].concat(v.list)) {
      if (!h || !h.out.length) continue;
      const rows = cov.filter(r => r['確かめるべきもの'] === '工程の単位: ' + h.name && r['種類'] === '工程の単位' && r['網羅'] === '×');
      if (!rows.length) where('網羅', '範囲の見出し「' + h.name + '」が扱い「候補の外」の行(' + h.out.join('、') + ')を持つのに、「工程の単位: ' + h.name + '」の × の行がない');
      else if (!rows.some(r => h.out.every(l => has(r['確かめていない理由'], l)))) where('網羅「工程の単位: ' + h.name + '」', '確かめていない理由の括弧が、扱い「候補の外」の行(' + h.out.join('、') + ')のすべてを持たない');
    }
  }

  // 前提条件の書き方(前の行を指さず、その行だけで分かる状態で書く)
  for (const tc of cases) {
    const id = idOf(tc);
    const pre = O(tc['前提条件']);
    for (const part of ['実施する利用者', '開始する画面', '事前のデータ']) {
      const o = O(pre[part]);
      for (const k of ['役割', '名前', 'URL', '内容']) {
        const v = S(o[k]);
        if (v && (v.includes('前の行') || [...caseIds].some(x => x && v.includes(x)))) where(id, '欄「前提条件」の' + part + 'の' + k + 'が、テストケースの ID か「前の行」の語を持つ(前提条件は、前のテストケースを指さずに、そのテストケースだけで分かる状態で書く)');
      }
    }
  }

  const all = collectStrings(obj, '', []);

  // 「TC-<番号>〜TC-<番号>」の範囲は、テストケースにない ID をまたがない(ID は流し直しても振り直さず、消したテストケースの ID は欠番になるため)
  const spans = new Set();
  for (const s of all) for (const m of s.value.match(/TC-\d+〜TC-\d+/g) || []) spans.add(m);
  for (const span of spans) {
    const [a, b] = span.match(/\d+/g);
    const miss = [];
    for (let k = +a; k <= Math.min(+b, +a + 9999) && miss.length < 5; k++) { const id = 'TC-' + String(k).padStart(a.length, '0'); if (!caseIds.has(id)) miss.push(id); }
    if (miss.length) where('範囲「' + span + '」', 'テストケースにない ' + miss.join('、') + ' をまたぐ(欠番をまたぐ範囲は、欠番の前と後に分けて書く)');
  }

  // 作業用の矛-番号を持たない(指摘-番号に書き換えるため)。トレーサビリティの「原文」は、テストベースの文の写しなので見ない
  const seenWork = new Set();
  for (const s of all) {
    if (/(^|\.)原文$/.test(s.path)) continue;
    for (const x of s.value.match(/矛-\d+/g) || []) {
      if (seenWork.has(s.path + x)) continue;
      seenWork.add(s.path + x);
      where(s.path, '作業用の番号「' + x + '」が残っている(矛盾の番号は、指摘-番号に書き換える)');
    }
  }

  // テストケースの欄ごとの決まり: 指摘-番号の置き場、画面の上の位置の語句、伏せた字
  const colOf = new Map();
  cases.forEach((tc, i) => {
    for (const s of all.filter(x => x.path.startsWith('テストケース[' + i + '].'))) colOf.set(s.path, { id: idOf(tc), col: caseColumn(s.path.slice(('テストケース[' + i + '].').length)) });
  });
  for (const s of all) {
    const c = colOf.get(s.path);
    if (!c || !['前提条件', '準備', '手順', '期待結果'].includes(c.col)) continue;
    const v = c.col === '期待結果' ? s.value.replace(/外した項目: [^()]*\(設計書の矛盾。指摘-\d+\)/g, '') : s.value;
    for (const x of new Set(v.match(/指摘-\d+/g) || [])) where(c.id, '欄「' + c.col + '」が' + (c.col === '期待結果' ? '、外した項目の文のほかに' : '') + '指摘-番号「' + x + '」を持つ(矛盾の項目の部品と値は、役割の呼び名と仮-番号で指し、指摘-番号は欄「期待結果」の外した項目の文だけに書く)');
    if (c.col !== '前提条件') for (const x of new Set(v.match(POS) || [])) where(c.id, '欄「' + c.col + '」が、部品を画面の上の位置「' + x + '」で指す(部品は、役割の呼び名と仮-番号で指す)');
    if (s.value.includes(MASK)) where(c.id, '欄「' + c.col + '」が、伏せた字「' + MASK + '」を持つ' + REF);
  }

  // テストベースが書いたパスワードの字(read-masked.mjs が伏せる 4 字以上の値)を、JSON のどの文字列も持たない。違反の行には、値を書かず、テストベースの行の番号だけを書く
  const bases = A(obj['テストベース']).filter(b => typeof b === 'string' && b);
  const dirs = opts.baseDirs && opts.baseDirs.length ? opts.baseDirs : [process.cwd()];
  const { maskLines } = await import(require('url').pathToFileURL(path.join(__dirname, 'read-masked.mjs')).href);
  let compared = 0;
  const seen = new Set();
  for (const b of bases) {
    const p = findBase(b, dirs);
    let t;
    try { t = p && fs.readFileSync(p, 'utf8'); } catch (e) { t = null; }
    if (t == null) continue;
    compared++;
    for (const [n, vs] of maskLines(t).values) for (const v of vs) {
      if (v.length < 4 || v.includes(MASK)) continue;
      for (const s of all) {
        if (!s.value.includes(v)) continue;
        const c = colOf.get(s.path);
        const id = c ? c.id : s.path;
        const col = c ? '欄「' + c.col + '」が、' : '';
        if (seen.has(id + col + '\n' + v)) continue;
        seen.add(id + col + '\n' + v);
        where(id, col + 'テストベース ' + b + ' の ' + n + ' 行のパスワードの字を持つ' + REF);
      }
    }
  }
  return { problems, compared, bases: bases.length };
}

module.exports = { checkBoundary, stageOf };

if (require.main === module) {
  const fail = msg => { process.stderr.write('失敗: ' + msg + '\n'); process.exit(2); };
  const args = process.argv.slice(2);
  if (args.length !== 1) { process.stderr.write('使い方: node check-stage-boundary.js <テストケースの JSON のパス>\n'); process.exit(2); }
  const jsonPath = args[0];
  const name = path.basename(jsonPath);
  if (!NAME_RE.test(name)) fail(name + ' の名前が、テストケース-<工程>.json か テストケース-<工程>-<番号>.json の形でない');
  let obj;
  try { obj = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を JSON として読めない(' + (e.code || e.message) + ')'); }
  if (!isObj(obj)) fail(jsonPath + ' が JSON のオブジェクトでない');
  const dirs = [process.cwd()];
  for (let d = path.dirname(path.resolve(jsonPath)); ; d = path.dirname(d)) { dirs.push(d); if (path.dirname(d) === d) break; }
  checkBoundary(obj, name, { baseDirs: dirs }).then(({ problems, compared, bases }) => {
    if (problems.length) {
      for (const p of problems) process.stdout.write('違反: ' + p + '\n');
      process.exit(1);
    }
    process.stdout.write('問題なし: ' + jsonPath + '(' + stageOf(name) + '、テストケース ' + A(obj['テストケース']).length + ' 件、パスワードの字を比べたテストベース ' + compared + ' 件(欄「テストベース」の ' + bases + ' 件のうち))\n');
  }, e => fail(e.message));
}
