#!/usr/bin/env node
// 目的: 前の崩れの指摘の一覧が持つ点検の材料で、同じ画面を同じ基準でもう一度測り、前の指摘を「なくなった」「変わらない」「変わった」に、今回だけの指摘を「新しく出た」に分ける。調べ直しの回の一覧を渡されたときも、最初の点検の一覧と、それまでの回で出た指摘の全部と比べる
// 画面「直す崩れを選ぶ」の中身(HTML、CSS、画面のスクリプト)を作る関数も持つ
// 引数: --list <前の崩れの指摘の一覧のパス> [--look]。作業フォルダ(前の点検を行ったフォルダ)で実行する
// 読むもの: <前の崩れの指摘の一覧>、画面のファイル、組み込んだ点検用のデータと切り替え、準備の一式(点検の道が DB のとき)
// 書くもの: <レポートの置き場>/<部品の名前>.調べ直し/<回>/ の 調べ直しの結果.json と 崩れの指摘の一覧.json と 調べ直しの結果.html(残った崩れを選ぶ画面)。写しの HTML で測る画面では、<書く先のパス>/<部品の名前>.worst-case.html を今の元のファイルから作り直す。DB の道では、テスト用の DB に行を入れて消す。--look のときは何も書かず、標準出力に JSON
// 終了コード: 0 は調べ直した(標準出力に JSON({"表示", "調べ直しの結果", "今回の指摘の一覧", "最終出力の見分け方の値"}))か、--look の JSON({"部品の名前", "点検の道", "入れて消す表", "宣言"})を出した。2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
// 2 つ以上の step が使う理由: 引数の違い
'use strict';
const スキル = require('../../共通/scripts/スキル.js');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const F = require('./findings-list.js');
const { render } = require('../../共通/scripts/selection-screen.js');
const { breakListVersion, parseBreakReply, splitCandidates } = require('../../共通/scripts/parse-reply.js');
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync } = require('../../共通/scripts/shared/確かめる.mjs');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
const { 参照化 } = require('../../共通/scripts/shared/決まった値.mjs');

const SKIP_LIST = path.join('ui-check-results', '直さないと決めた崩れの一覧.json');

// 直さないと決めた崩れの記録。記録がないときは 0 件とする。読めないときの扱いは 決まり/まとめ.sql/check-recheck-list.sql が決める(読めない記録は、直しのスキルが止めて知らせる)
function skippedOf(project, part) {
  try { return JSON.parse(fs.readFileSync(path.join(project, SKIP_LIST), 'utf8')).記録.filter((x) => x.部品の名前 === part); } catch (e) {
    return e.code === 'ENOENT' ? [] : judge({ 直さない記録の誤り: { 文: e.message } }).出す物.直さない記録;
  }
}

// pictures は { 番号: 画像の data URI }。調べ直しは写真がないので、渡さない
function items(run, { skipped = [], pictures = {} } = {}) {
  const reasons = new Map(skipped.map((x) => [x.指紋, x.理由]));
  return run.results.map((r) => {
    const p = r.properties;
    const n = p.number;
    const options = p.decision_needed ? splitCandidates(p.候補).map((label, i) => ({ n: i + 1, label })) : [];
    const recommended = options.find((o) => String(p.勧め || '').startsWith(o.label))?.n ?? null;
    const where = (r.locations || []).map((l) => l.physicalLocation.artifactLocation.uri + ':' + l.physicalLocation.region.startLine).join('、') || p.要素;
    const rows = [['実際の表示', p.実際の表示], ['本来の表示', p.after_look], p.decision_needed ? ['勧めと理由', p.勧め] : ['直し方', p.直し方]].filter(([, v]) => v);
    const print = r.partialFingerprints['uiBreakage/v1'];
    return {
      number: n,
      title: p.呼び名 + ': ' + r.message.text,
      weight: p.重さ,
      where,
      picture: pictures[n] ? '<img alt="' + 参照化(p.呼び名 + 'の点検用のデータの画面写真') + '" src="' + pictures[n] + '">' : '',
      detail: rows.map(([k, v]) => '<p>' + 参照化(k) + ': ' + 参照化(v) + '</p>').join(''),
      options,
      recommended,
      needsValue: false,
      locked: reasons.has(print) ? '直さないと決めた(理由: ' + reasons.get(print) + ')' : '',
      manual: '',
    };
  });
}

// 一覧の版は、直すスキルと同じ breakListVersion で求める。fixCount は、番号が「直すところの件数 + 決めてほしいことの番号」になる一覧だけで渡し、調べ直しの一覧は null にする
function screenOf(listFile, { listPlace, project, fixCount, pictures }) {
  const bytes = fs.readFileSync(listFile);
  const run = JSON.parse(bytes.toString('utf8')).runs[0];
  const list = items(run, { skipped: skippedOf(project, run.properties.部品の名前), pictures });
  const screen = render({ items: list, listPlace, version: breakListVersion(bytes), kind: 'breaks', fixCount });
  return Object.assign(screen, { total: list.length, open: list.filter((x) => !x.locked).length });
}

// 調べ直しの結果の HTML。残った崩れを選ぶ画面だけを持つ 1 ファイルにする。見た目と明るさの切り替えは、レポートの雛形と同じものを使う
function pageOf(screen, heading) {
  const assets = path.join(__dirname, '..', 'assets');
  const css = fs.readFileSync(path.join(assets, 'report.css'), 'utf8');
  const theme = fs.readFileSync(path.join(assets, 'report.html'), 'utf8').match(/<script>\/\* skill-output-theme\.js ここから[\s\S]*?skill-output-theme\.js ここまで \*\/<\/script>/)[0];
  const none = screen.open === 0 ? '<p>直す対象に選べる崩れは 0 件です。</p>' : '';
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + 参照化(heading) + '</title><style>' + css + screen.css + '</style>' + theme + '</head><body><main><section class="view" id="select"><h2>' + 参照化(heading) + '</h2><p>残った崩れのうち直したいものにチェックを入れ、「チャットに貼る文をコピー」を押して、できた文を変えずにチャットに貼ってください。</p>' + none + screen.html + '</section></main><script>' + screen.js + '</script></body></html>\n';
}

// 調べ直しで新しく出た崩れを直す依頼の文。直すスキルと同じ部品で読み返して、同じ番号に読めることを確かめてから返す。番号が 0 件なら空の字にする
function fixRequestOf(listFile, listPlace, numbers) {
  if (numbers.length === 0) return '';
  const version = breakListVersion(fs.readFileSync(listFile));
  const text = listPlace + ' の崩れを直して。\n一覧の版: ' + version.slice(0, 12) + '\n' + numbers.join('、') + ' を直して。';
  const read = parseBreakReply(text, 0, version);
  const bad = judge({ 読み返し: { 古い版: Boolean(read.stale), 読めない数: read.bad.length, 読めた: [...read.fix].join(), 渡した: numbers.join(), 番号: numbers.join('、') } }).問題[0];
  if (bad) throw new Error(bad.理由);
  return text;
}

// レポート(assets/崩れのレポート.json の 後で呼ぶ)の選ぶ画面。一覧を渡さないときは null
function screenFor(a) {
  if (a === null) return null;
  try { return screenOf(a.file, { listPlace: a.place, project: a.project, fixCount: a.fixCount, pictures: a.pictures }); }
  catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); process.exit(2); }
}
const { readFirstRow } = require('./make-items.js');

const NEXT = '標準エラーの理由を確かめてから、もう一度実行する。';
const NEXT_LIST = '崩れの指摘の一覧.json';
const AGAIN = '前の点検の組み込みを元に戻してから、調べ直しでなく、はじめからの点検を頼む。';
class Stop extends Error { constructor(reason, next) { super(reason); this.next = next || NEXT; } }

const propsOf = (list) => list.runs[0].properties;
const firstLine = (s) => { const lines = String(s || '').split('\n').filter((l) => l.trim()); const why = lines.find((l) => l.startsWith('理由: ')); return why ? why.slice(4) : lines[0] || '出力なし'; };

function run(script, args, cwd) {
  const r = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 0) return r.stdout;
  // 呼んだスクリプトの理由と、次にすることを、そのまま中止の表示に使うため。
  const pick = (head) => { const l = ((r.stderr || '') + '\n' + (r.stdout || '')).split('\n').find((x) => x.startsWith(head)); return l && l.slice(head.length); };
  throw new Stop(pick('理由: ') || script + ' が終わらない(' + firstLine(r.stderr || r.stdout) + ')', pick('ユーザーが次にすること: '));
}

function readList(file) {
  let list;
  try { list = F.readJson(file); } catch (e) { checkList({ 読めない一覧: '' }, {}, process.cwd(), firstLine(e.message)); }
  checkList({ 道: file }, { 一覧: [list] }, process.cwd());
  return list;
}

// 直しで行がずれても、前と同じ文字の行を根拠にするため。同じ文字の行が 2 つ以上あるときは、前の行に近い行を使う。
function moveEvidence(file, base) {
  if (!fs.existsSync(file)) return;
  const data = F.readJson(file);
  checkList({}, { 根拠: [data] }, base);
  const walk = (e) => {
    if (!e || typeof e !== 'object') return;
    if (typeof e.file === 'string' && typeof e.quote === 'string') {
      const first = e.quote.split('\n')[0];
      const lines = fs.readFileSync(path.resolve(base, e.file), 'utf8').split('\n');
      const hits = lines.flatMap((l, i) => (l.includes(first) ? [i + 1] : []));
      e.line = hits.sort((a, b) => Math.abs(a - e.line) - Math.abs(b - e.line))[0];
    }
    Object.values(e).forEach(walk);
  };
  walk(data);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

// 合否と、変わったかの判定は、決まり 決まり/まとめ.sql/check-recheck-list.sql が行う
function judge(made, cwd) {
  return judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/check-recheck-list.sql'), base: cwd, made });
}

// word は、理由の {0} に入れる字か、それを作る関数。SQL を通すと変わる字(NUL、片方だけのサロゲート)があるので、決まりに渡さずに、ここで入れる
function checkList(values, made, cwd, word) {
  const bad = judge(Object.assign(made, values), cwd).問題[0];
  if (bad) throw new Stop(word === undefined ? bad.理由 : bad.理由.replace('{0}', () => (typeof word === 'function' ? word() : word)), bad.直し方);
}

// クラス名と id を除いた要素の道。直しがクラス名を変えた要素を、前の崩れに結び付けるため。別の要素のこともあるので、これで結び付けた崩れは「変わった」にする。
const loose = (key) => key.replace(/[#.][^ :>]+/g, '');
// 決まりに渡す字にする。条件と状態は、並びを問わずに比べるので並べ替え、並びにできないときは誤りを持って返す。欄のない値は、null の値と分ける
// 並びにできないときの誤りの文に、前と今のどちらの値かが a と b の名前で出るため、関数を 2 つにする
const sortedA = (a) => { try { return JSON.stringify([...a].sort()); } catch (error) { return { error }; } };
const sortedB = (b) => { try { return JSON.stringify([...b].sort()); } catch (error) { return { error }; } };
const word = (v) => (v === undefined ? 'u' : JSON.stringify(v));
const printOf = (r) => r.partialFingerprints[F.FINGERPRINT];

// 番号は、前の指摘の番号を変えず、新しい崩れに続きの番号を付ける。前の点検で書いた文と直す場所は、同じ崩れに引き継ぐ。
function compare(before, after) {
  const pair = new Map();
  const used = new Set();
  const match = (f) => { for (const b of before) { if (pair.has(b)) continue; const a = after.find((x) => !used.has(x) && f(b, x)); if (a) { pair.set(b, a); used.add(a); } } };
  match((b, a) => printOf(b) === printOf(a));
  match((b, a) => b.ruleId === a.ruleId && loose(b.properties.要素) === loose(a.properties.要素));
  let last = Math.max(0, ...before.map((b) => b.properties.number));
  for (const [b, a] of pair) {
    a.message = b.message; a.locations = b.locations;
    for (const k of ['number', '呼び名', '実際の表示', 'after_look', '直し方', '候補', '勧め']) a.properties[k] = b.properties[k];
  }
  for (const a of after) if (!used.has(a)) { a.properties.number = ++last; a.properties.呼び名 = '新しい指摘 ' + last; }
  const row = (result, r) => ({ 結果: result, number: r.properties.number, 呼び名: r.properties.呼び名, 種類: r.ruleId, 重さ: r.properties.重さ, decision_needed: r.properties.decision_needed, 題: r.message.text, 要素: r.properties.要素, 条件: r.properties.条件, 状態: r.properties.状態 });
  const facts = before.filter((b) => pair.has(b)).map((b) => {
    const a = pair.get(b);
    return [word(printOf(a)), word(printOf(b)), word(a.properties.重さ), word(b.properties.重さ), sortedA(a.properties.条件), sortedB(b.properties.条件), sortedA(a.properties.状態), sortedB(b.properties.状態)];
  });
  let at = 0;
  const 対 = before.map((b) => (pair.has(b) ? at++ : null));
  const judged = judge({ 組: facts.map((f) => f.map((v) => (typeof v === 'string' ? v : null))), 対 }).出す物;
  const rows = before.map((b, i) => {
    const result = judged.結果[i];
    if (result === null) throw facts[対[i]].find((v) => typeof v !== 'string').error;
    return row(result, pair.get(b) || b);
  });
  for (const a of after) if (!used.has(a)) rows.push(row(judged.新, a));
  return rows;
}

function nextRound(base) {
  let n = 1;
  while (fs.existsSync(path.join(base, String(n)))) n++;
  return String(n);
}

// 最初の点検の一覧と、それまでの回で新しく出た指摘を、比べる元にする。
function allBefore(first, base) {
  const out = [...first.runs[0].results];
  for (let n = 1; fs.existsSync(path.join(base, String(n), NEXT_LIST)); n++) {
    for (const r of F.readJson(path.join(base, String(n), NEXT_LIST)).runs[0].results) if (!out.some((x) => x.properties.number === r.properties.number)) out.push(r);
  }
  return out;
}

// 項目の一覧を戻し、点検用の値を作る。API と DB の道では、ふだんの 1 行を今の画面から読んだ行にする。
function writeValues(items, route, tmp, cwd) {
  const { 記入が決めた値: own, ...rest } = items;
  const data = own ? Object.assign(rest, { normal: Object.assign({}, readFirstRow({ route }, tmp), own) }) : items;
  fs.writeFileSync(path.join(tmp, 'items.json'), JSON.stringify(data, null, 2) + '\n');
  run('make-values.js', [path.join(tmp, 'items.json'), path.join(tmp, 'values.json')], cwd);
}

const PREPARE = {
  ブラウザ側({ items, props, tmp, cwd, undo }) {
    checkList({}, { 組み込み: props.組み込み }, cwd);
    writeValues(items, 'ブラウザ側', tmp, cwd);
    const copy = props.組み込み.find((r) => r.種類 === '写し');
    const data = fs.readFileSync(path.resolve(cwd, props.組み込み[0].パス), 'utf8');
    // スキルの版が変わって値が変わると、前の指摘と比べられないため。
    checkList({ データ: data, 値の字: String(JSON.stringify(F.readJson(path.join(tmp, 'values.json')).sets)) }, {}, cwd);
    if (!copy) return props.組み込み;
    const file = path.resolve(cwd, copy.パス);
    const old = fs.readFileSync(file);
    undo.push(() => fs.writeFileSync(file, old));
    moveEvidence(path.join(tmp, 'switch.json'), cwd);
    const out = run('make-switch.js', ['--tmp', tmp], cwd);
    checkList({}, { 作り直しの行: out.split(/[\n\r\u2028\u2029]/) }, cwd, firstLine(out));
    run('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/write-switch-files.sql', 'tmp:=' + tmp, 'compare=' + path.join(tmp, 'compare.json'), 'overwrite:=yes'], cwd);
    return F.embedded(tmp);
  },
  API({ items, tmp, cwd }) {
    run('prepare-items-route.js', ['--tmp', tmp], cwd);
    writeValues(items, 'API', tmp, cwd);
    return [];
  },
  DB({ items, tmp, cwd, kit }) {
    for (const n of ['kit.json', 'kit-db.json']) moveEvidence(path.join(tmp, n), kit);
    run('prepare-items-route.js', ['--tmp', tmp], cwd);
    const write = () => {
      const out = run('make-db-tests.js', ['--tmp', tmp, '--kit', kit], cwd);
      checkList({}, { 書いた行: out.split(/[\n\r\u2028\u2029]/) }, cwd, firstLine(out));
    };
    write();
    run('run-db-test.js', ['--step', 'normal-row', '--tmp', tmp], cwd);
    writeValues(items, 'DB', tmp, cwd);
    write();
    return [];
  },
};

function recheck(file, cwd) {
  let list = readList(file);
  const top = propsOf(list).最初の一覧;
  if (top) list = readList(path.resolve(cwd, top));
  const props = propsOf(list);
  const show = (p) => F.posix(path.relative(cwd, p));
  const base = path.resolve(cwd, props.レポートの置き場, props.部品の名前 + '.調べ直し');
  const before = allBefore(list, base);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'checking-ui-breakage-again-'));
  const undo = [];
  let kit = null;
  try {
    const items = F.restore(props.点検の材料, tmp, cwd);
    const input = F.readJson(path.join(tmp, 'confirmed-input.json'));
    if (props.点検の道 === 'DB') kit = path.resolve(cwd, input['準備の一式のフォルダ']);
    const embedded = PREPARE[props.点検の道]({ items, props, tmp, cwd, undo, kit });
    const measured = JSON.parse(run('measure-screen.js', ['--tmp', tmp, '--from', 'start'], cwd));
    const result = String(JSON.stringify(measured.result));
    checkList({ 測定の結果: result }, {}, cwd, () => '' + (measured.failure || measured.result));
    undo.length = 0;
    const draft = F.readJson(path.join(tmp, 'draft.json'));
    const all = [...draft.fixes.map((x) => [x, 'fixes']), ...draft.decisions.map((x) => [x, 'decisions'])];
    const prints = F.fingerprints(all.map(([x]) => x));
    const after = all.map(([x, part], i) => F.resultOf(Object.assign({}, x, { title: x.kind + ': ' + x.place, where: [] }), prints[i], part, draft.fixes.length, []));
    const rows = compare(before, after);
    const first = top || show(path.resolve(cwd, file));
    const round = nextRound(base);
    const dir = path.join(base, round);
    const nextFile = path.join(dir, NEXT_LIST), resultFile = path.join(dir, '調べ直しの結果.json');
    const counts = Object.fromEntries(['なくなった', '変わらない', '変わった', '新しく出た'].map((k) => [k, rows.filter((r) => r.結果 === k).length]));
    // 写しの HTML を作り直したあとも、次の調べ直しが最初の一覧の記録と比べられるようにするため。
    if (embedded !== props.組み込み) { props.組み込み = embedded; fs.writeFileSync(path.resolve(cwd, first), JSON.stringify(list, null, 2) + '\n'); }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(nextFile, JSON.stringify(F.sarif(after, Object.assign({}, props, { 最初の一覧: first })), null, 2) + '\n');
    fs.writeFileSync(resultFile, JSON.stringify({ 部品の名前: props.部品の名前, 点検の道: props.点検の道, 最初の一覧: first, 今回の指摘の一覧: show(nextFile), 件数: counts, 指摘: rows }, null, 2) + '\n');
    // 残った崩れを続けて選べるように、今回の指摘の一覧から選ぶ画面を書く
    const htmlFile = path.join(dir, '調べ直しの結果.html');
    fs.writeFileSync(htmlFile, pageOf(screenOf(nextFile, { listPlace: show(nextFile), project: cwd, fixCount: null }), props.部品の名前 + ' の残った崩れを選ぶ'));
    const text = ['**調べ直しの結果**', ...Object.entries(counts).map(([k, n]) => '- ' + k + ': ' + n + ' 件'), ...rows.map((r) => '- ' + r.結果 + ': ' + r.呼び名 + '「' + r.題 + '」(' + r.条件.join('、') + ')'), '調べ直しの結果: ' + show(resultFile), '今回の指摘の一覧: ' + show(nextFile), '残った崩れを選ぶ HTML: ' + show(htmlFile)];
    const given = { tools: F.posix(path.resolve(__dirname, '..', '.tools')), route: props.点検の道, writeTo: input['書く先のパス'], dataFile: input['ふだんのデータのファイルのパス'], project: input['プロジェクトの有無'], reportDir: props.レポートの置き場, component: props.部品の名前, kitDir: input['準備の一式のフォルダ'], round };
    const values = run('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/final-output-values.sql', ...Object.entries(given).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => k + ':=' + v)], cwd).replace(/\n$/, '').split('\n');
    return JSON.stringify({ 表示: text.join('\n'), 調べ直しの結果: show(resultFile), 今回の指摘の一覧: show(nextFile), 新しい崩れを直す依頼の文: fixRequestOf(nextFile, show(nextFile), rows.filter((r) => r.結果 === '新しく出た' && !r.decision_needed).map((r) => r.number)), 最終出力の見分け方の値: values }, null, 2) + '\n';
  } finally {
    for (const f of undo) f();
    if (kit) spawnSync(process.execPath, [path.join(__dirname, 'make-db-tests.js'), '--clean', '--kit', kit], { cwd });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function look(file) {
  const list = readList(file);
  const p = propsOf(list);
  const kitDb = p.点検の材料.JSON['kit-db.json'];
  const tables = kitDb ? [kitDb.child.table, ...(kitDb.parent && kitDb.parent.table ? [kitDb.parent.table] : [])] : [];
  return JSON.stringify({ 部品の名前: p.部品の名前, 点検の道: p.点検の道, 入れて消す表: tables, 宣言: ['**次の内容で始めます**', '- 目的: 前の指摘の一覧と同じ点検をくり返し、直した崩れがなくなったかを確かめる。', '- 前の指摘の一覧: ' + file, '- 画面: ' + p.画面, '- 点検の道: ' + p.点検の道, '- 前の指摘: ' + list.runs[0].results.length + ' 件', '- 成果物: 調べ直しの結果のファイルと今回の指摘の一覧(`' + p.レポートの置き場 + '/' + p.部品の名前 + '.調べ直し/<回>/`)', '- 成果物: 調べ直しの結果(チャットに表示)'].join('\n') }) + '\n';
}

function main(argv) {
  try {
    checkList({}, { 引数: argv });
    const at = argv.indexOf('--list');
    process.stdout.write(argv.length > 2 ? look(argv[at + 1]) : recheck(argv[at + 1], process.cwd()));
    return 0;
  } catch (e) {
    process.stderr.write(`${止まる文(`崩れを調べ直せない(${firstLine(e.message)})`, e.next || NEXT)}\n`);
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
// screenFor は、assets/崩れのレポート.json の「後で呼ぶ」が読む
module.exports = { compare, screenFor, fixRequestOf, items, pageOf, screenOf, skippedOf, splitCandidates };
