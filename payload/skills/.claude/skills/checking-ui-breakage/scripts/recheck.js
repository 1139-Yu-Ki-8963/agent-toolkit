#!/usr/bin/env node
// 目的: 前の崩れの指摘の一覧が持つ点検の材料で、同じ画面を同じ基準でもう一度測り、前の指摘を「なくなった」「変わらない」「変わった」に、今回だけの指摘を「新しく出た」に分ける。調べ直しの回の一覧を渡されたときも、最初の点検の一覧と、それまでの回で出た指摘の全部と比べる
// 引数: --list <前の崩れの指摘の一覧のパス> [--look]。作業フォルダ(前の点検を行ったフォルダ)で実行する
// 読むもの: <前の崩れの指摘の一覧>、画面のファイル、組み込んだ点検用のデータと切り替え、準備の一式(点検の道が DB のとき)
// 書くもの: <レポートの置き場>/<部品の名前>.調べ直し/<回>/ の 調べ直しの結果.json と 崩れの指摘の一覧.json と 調べ直しの結果.html(残った崩れを選ぶ画面)。写しの HTML で測る画面では、<書く先のパス>/<部品の名前>.worst-case.html を今の元のファイルから作り直す。DB の道では、テスト用の DB に行を入れて消す。--look のときは何も書かず、標準出力に JSON
// 終了コード: 0 は調べ直した(標準出力に JSON({"表示", "調べ直しの結果", "今回の指摘の一覧", "最終出力の見分け方の値"}))か、--look の JSON({"部品の名前", "点検の道", "入れて消す表", "宣言"})を出した。2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const F = require('./findings-list.js');
const { fixRequestOf, pageOf, screenOf } = require('./select-screen.js');
const { decide } = require('./final-output-values.js');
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
  try { list = F.readJson(file); } catch (e) { throw new Stop('前の崩れの指摘の一覧を読めない(' + firstLine(e.message) + ')', '崩れのチェックが書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、もう一度頼む。'); }
  if (list.version !== '2.1.0' || !list.runs || list.runs[0].tool.driver.name !== 'checking-ui-breakage') throw new Stop(file + ' が、崩れの指摘の一覧でない', '崩れのチェックが書いた「<部品の名前>.崩れの指摘の一覧.json」のパスを書いて、もう一度頼む。');
  const why = propsOf(list).点検の材料.できない理由;
  if (why) throw new Stop('この一覧では調べ直せない(' + why + ')', AGAIN);
  return list;
}

// 直しで行がずれても、前と同じ文字の行を根拠にするため。同じ文字の行が 2 つ以上あるときは、前の行に近い行を使う。
function moveEvidence(file, base) {
  if (!fs.existsSync(file)) return;
  const data = F.readJson(file);
  const walk = (e) => {
    if (!e || typeof e !== 'object') return;
    if (typeof e.file === 'string' && typeof e.quote === 'string') {
      const first = e.quote.split('\n')[0];
      const lines = fs.readFileSync(path.resolve(base, e.file), 'utf8').split('\n');
      const hits = lines.flatMap((l, i) => (l.includes(first) ? [i + 1] : []));
      if (!hits.length) throw new Stop(e.file + ' に、前の点検が根拠にした文「' + first + '」がない', AGAIN);
      e.line = hits.sort((a, b) => Math.abs(a - e.line) - Math.abs(b - e.line))[0];
    }
    Object.values(e).forEach(walk);
  };
  walk(data);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

function checkEmbedded(rows, cwd) {
  for (const r of rows) {
    const f = path.resolve(cwd, r.パス);
    const bad = () => new Stop('組み込んだ点検用の物が、前の点検の記録と違う(' + r.パス + ')', AGAIN);
    if (!fs.existsSync(f)) throw bad();
    if (r.種類 === '書き換え') { const text = fs.readFileSync(f, 'utf8'); if (!r.断片.every((d) => text.includes(d.後))) throw bad(); } else if (F.sha(fs.readFileSync(f)) !== r.sha256) throw bad();
  }
}

// クラス名と id を除いた要素の道。直しがクラス名を変えた要素を、前の崩れに結び付けるため。別の要素のこともあるので、これで結び付けた崩れは「変わった」にする。
const loose = (key) => key.replace(/[#.][^ :>]+/g, '');
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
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
  const rows = before.map((b) => {
    const a = pair.get(b);
    if (!a) return row('なくなった', b);
    const still = printOf(a) === printOf(b) && a.properties.重さ === b.properties.重さ && same(a.properties.条件, b.properties.条件) && same(a.properties.状態, b.properties.状態);
    return row(still ? '変わらない' : '変わった', a);
  });
  for (const a of after) if (!used.has(a)) rows.push(row('新しく出た', a));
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
    checkEmbedded(props.組み込み, cwd);
    writeValues(items, 'ブラウザ側', tmp, cwd);
    const copy = props.組み込み.find((r) => r.種類 === '写し');
    const data = fs.readFileSync(path.resolve(cwd, props.組み込み[0].パス), 'utf8');
    // スキルの版が変わって値が変わると、前の指摘と比べられないため。
    if (!data.includes(JSON.stringify(F.readJson(path.join(tmp, 'values.json')).sets))) throw new Stop('点検用の値が、前の点検と違う', AGAIN);
    if (!copy) return props.組み込み;
    const file = path.resolve(cwd, copy.パス);
    const old = fs.readFileSync(file);
    undo.push(() => fs.writeFileSync(file, old));
    moveEvidence(path.join(tmp, 'switch.json'), cwd);
    const out = run('make-switch.js', ['--tmp', tmp], cwd);
    if (/^(外れ|進展なし): /m.test(out)) throw new Stop('写しの HTML を作り直せない(' + firstLine(out) + ')', AGAIN);
    run('write-switch-files.js', ['--tmp', tmp, '--overwrite'], cwd);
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
      if (!/^書いた: /m.test(out)) throw new Stop('点検用の設定とテストを書けない(' + firstLine(out) + ')', AGAIN);
    };
    write();
    run('read-normal-row.js', ['--tmp', tmp], cwd);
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
    if (measured.result !== '測った') throw new Stop('前の点検と同じ方法で画面を測れない(' + (measured.failure || measured.result) + ')', AGAIN);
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
    const values = decide({ toolsDir: F.posix(path.resolve(__dirname, '..', '.tools')), route: props.点検の道, writeTo: input['書く先のパス'], dataFile: input['ふだんのデータのファイルのパス'], project: input['プロジェクトの有無'], reportDir: props.レポートの置き場, component: props.部品の名前, kitDir: input['準備の一式のフォルダ'], round });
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
    const at = argv.indexOf('--list');
    const rest = argv.filter((a, i) => i !== at && i !== at + 1);
    if (at < 0 || !argv[at + 1] || rest.some((a) => a !== '--look')) throw new Stop('引数が「--list <前の崩れの指摘の一覧のパス> [--look]」の形でない', 'SKILL.md の step の引数のとおりに、もう一度実行する。');
    process.stdout.write(rest.length ? look(argv[at + 1]) : recheck(argv[at + 1], process.cwd()));
    return 0;
  } catch (e) {
    process.stderr.write('理由: 崩れを調べ直せない(' + firstLine(e.message) + ')\nユーザーが次にすること: ' + (e.next || NEXT) + '\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { compare };
