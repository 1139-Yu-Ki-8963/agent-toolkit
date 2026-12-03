#!/usr/bin/env node
// test-case-md.js を、一時フォルダに置いた見本の md で流し、終了コードと書いた中身を確かめる。
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'test-case-md.js');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-case-md-'));
let failed = 0;

function check(name, ok) {
  process.stdout.write((ok ? '成功: ' : '失敗: ') + name + '\n');
  if (!ok) failed += 1;
}

const run = args => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

const HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |';
const SEP = '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const ROW1 = '| TC-001 | 送る | 観点 | 送ると受け付ける | 同値分割法 | 画面(仮-1)が開いている | なし | 1. 「名前」に「a\\|b」を入れる。 | 2. 出る。 | | | | | |';
const ROW2 = '|  TC-002  | 会員 | 観点 | 会員として受け付ける | 同値分割法 | 会員が 1 人いる | 会員を用意する(仮-3)。 | 1. 送る。 | 1. 出る。 | | | | | |';
const TAIL = [
  '',
  '## 網羅',
  '',
  '| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |',
  '|---|---|---|---|---|',
  '| 送る | 仕様の決まり | TC-001 | ○ | |',
  '',
  '## 仮に決めた点',
  '',
  '| 番号 | テストベースのどこが読めなかったか | 仮に決めた中身 | 確かめる相手 | 指摘の番号 |',
  '|---|---|---|---|---|',
  '| 仮-3 | 節 2 | 役割で呼ぶ | テストを行う人 | なし |',
  '',
  '## テストしない範囲',
  '',
  '| 範囲の外と決めたもの | 理由 |',
  '|---|---|',
  '| 受け入れテスト | 範囲の外 |',
  '',
];
const TOP = ['# 総合のテストケース', '', '- テストベース: docs/仕様.md', '- テスト環境:', '', HEAD, SEP];
const SAMPLE = [...TOP, ROW1, ROW2, ...TAIL].join('\n');

let n = 0;
// md を書く。dir を渡さないときは、毎回新しいフォルダを作り、その中に置く。名前の既定は テストケース-総合.md
function sample(text, name, dir) {
  const d = dir || path.join(base, 'dir-' + (++n));
  fs.mkdirSync(d, { recursive: true });
  const file = path.join(d, name || 'テストケース-総合.md');
  fs.writeFileSync(file, text === undefined ? SAMPLE : text);
  // 指摘のデータの欄を持つ テスト仕様書.html(designing-black-box-test-cases が md と同じフォルダに書くもの)
  const store = path.join(d, 'テスト仕様書.html');
  if (!fs.existsSync(store)) fs.writeFileSync(store, STORE_HTML);
  return file;
}
const STORE_HTML = '<!doctype html>\n<script id="data" type="application/json">{"next":1,"bases":[],"updated":{},"findings":[]}</script>\n';
const newDir = () => path.join(base, 'dir-' + (++n));
const work = () => path.join(base, 'work-' + (++n));

function result(ids, values) {
  const file = path.join(base, 'result-' + (++n) + '.json');
  const r = {};
  ids.forEach(id => { r[id] = values || ['未実施', 'テストデータがない', '2026-12-01', 'AI(Playwright)', 'なし']; });
  fs.writeFileSync(file, JSON.stringify({ 'テスト環境': 'http://localhost:3000/、chromium', '結果': r }));
  return file;
}

// 差し替えた範囲(結果の 5 列のセルと「- テスト環境:」の行の値)の外が、1 バイトも変わらないか
function onlyResultsChanged(before, after) {
  const strip = t => t
    .replace(/^- テスト環境:.*$/m, '- テスト環境:')
    .split(/(\r?\n)/)
    .map(l => /^\s*\|\s*TC-/.test(l) ? l.replace(/^((?:[^|\\]|\\.)*\|(?:(?:[^|\\]|\\.)*\|){9})(?:.*)\|(\s*)$/, '$1<結果>|$2').replace(/^((?:[^|\\]|\\.)*\|(?:(?:[^|\\]|\\.)*\|){9})(?:[^|].*)$/, '$1<結果>') : l)
    .join('');
  return strip(before) === strip(after);
}

try {
  check('引数がないときは終了コードが 2', run([]).status === 2);

  // extract
  const md = sample();
  const w = work();
  const ex = run(['extract', md, w]);
  const jsonl = fs.readFileSync(path.join(w, '仕分けの材料.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  check('extract は終了コード 0 で、行の数を出す', ex.status === 0 && ex.stdout.includes('行の数: 2'));
  check('extract は、行ごとに ID と 4 列を書き、`\\|` を縦棒に戻す', jsonl.length === 2 && jsonl[0].ID === 'TC-001' && jsonl[0]['手順'] === '1. 「名前」に「a|b」を入れる。' && jsonl[1].ID === 'TC-002' && jsonl[1]['準備'] === '会員を用意する(仮-3)。');
  const tentative = fs.readFileSync(path.join(w, '仮に決めた点.md'), 'utf8');
  check('extract は、節「仮に決めた点」だけを書く', tentative.startsWith('## 仮に決めた点') && tentative.includes('仮-3') && !tentative.includes('テストしない範囲'));
  check('extract は、md の SHA-256 を書く', /^[0-9a-f]{64}\n$/.test(fs.readFileSync(path.join(w, '元の md の SHA-256.txt'), 'utf8')));

  // excerpt
  const idFile = path.join(base, 'ids.txt');
  fs.writeFileSync(idFile, 'TC-002\n');
  const exFile = path.join(w, '抜粋.md');
  const exr = run(['excerpt', md, exFile, idFile]);
  const exText = fs.readFileSync(exFile, 'utf8');
  check('excerpt は、ID のファイルの行と節「仮に決めた点」だけを書く', exr.status === 0 && exText.includes('TC-002') && !exText.includes('TC-001') && exText.includes('## 仮に決めた点') && exText.startsWith(HEAD));
  fs.writeFileSync(idFile, 'TC-009\n');
  check('excerpt は、md にない ID で終了コード 1', run(['excerpt', md, exFile, idFile]).status === 1);

  // check
  check('check は、変わっていない md で終了コード 0', run(['check', md, w]).status === 0);

  // write
  const res = result(['TC-001', 'TC-002']);
  fs.writeFileSync(res, JSON.stringify({ 'テスト環境': 'http://localhost:3000/、chromium', '結果': {
    'TC-001': ['合格', '期待結果のとおり。ボタンは「送る|送信」', '2026-12-01', 'AI(Playwright)', 'e2e-results/x/report/index.html'],
    'TC-002': ['未実施', 'テストデータがない', '2026-12-01', 'AI(Playwright)', 'なし'],
  } }));
  const before = fs.readFileSync(md, 'utf8');
  const wr = run(['write', md, res, w]);
  const after = fs.readFileSync(md, 'utf8');
  check('write は終了コード 0 で、件数を出す', wr.status === 0 && wr.stdout.includes('件数: 合格 1 件、不合格 0 件、未実施 1 件'));
  check('write は「- テスト環境:」の行を差し替える', after.split('\n')[3] === '- テスト環境: http://localhost:3000/、chromium');
  check('write は、値の中の縦棒を `\\|` にする', after.includes('「送る\\|送信」'));
  check('write は、結果の 5 列と「- テスト環境:」の行の値のほかを 1 バイトも変えない', onlyResultsChanged(before, after) && after.split('\n')[8].startsWith('|  TC-002  | 会員 |'));
  check('write のあとの check は、書いた md を変わっていないとする', run(['check', md, w]).status === 0);

  // extract のあとで md が変わったとき
  fs.appendFileSync(md, '追記\n');
  check('check は、extract のあとで変わった md で終了コード 1', run(['check', md, w]).status === 1);
  const changed = fs.readFileSync(md, 'utf8');
  check('write は、extract のあとで変わった md で終了コード 1 にし、md を変えない', run(['write', md, res, w]).status === 1 && fs.readFileSync(md, 'utf8') === changed);

  // 改行の混ざり、行の末尾の空白、末尾の縦棒がない行、表が md の末尾で終わる場合
  const odd = TOP.join('\r\n') + '\r\n'
    + ROW1 + '   \n'
    + ROW2.replace(/ \| \| \| \| \| \|$/, ' | | | | | x') + '\r\n'
    + TAIL.join('\n').replace(/\n$/, '') ;
  const oddMd = sample(odd);
  const ow = work();
  check('extract は、改行の混ざった md と末尾の縦棒がない行を読む', run(['extract', oddMd, ow]).status === 0);
  const owr = run(['write', oddMd, result(['TC-001', 'TC-002']), ow]);
  const oddAfter = fs.readFileSync(oddMd, 'utf8');
  check('write は、改行の種類を行ごとに残す', owr.status === 0 && oddAfter.split('\r\n').length === odd.split('\r\n').length && oddAfter.split('\n').length === odd.split('\n').length);
  check('write は、行の末尾の空白を残す', oddAfter.includes('\n| TC-001 |') && /\|   \n/.test(oddAfter));
  check('write は、末尾の縦棒がない行の最後のセルも差し替える', /TC-002 .*\| なし \r\n/.test(oddAfter) && !oddAfter.includes('| x\r\n'));
  const endMd = sample([...TOP, ROW1].join('\n'));
  check('extract は、節「網羅」がなく表が md の末尾で終わる md で終了コード 1', run(['extract', endMd, work()]).status === 1);

  // 誤った結果の JSON
  const md2 = sample();
  const w2 = work();
  run(['extract', md2, w2]);
  check('write は、ID が欠けた結果で終了コード 1 にし、md を変えない', run(['write', md2, result(['TC-001']), w2]).status === 1 && fs.readFileSync(md2, 'utf8') === SAMPLE);
  check('write は、文字列でない値で終了コード 1', run(['write', md2, result(['TC-001', 'TC-002'], ['合格', null, '2026-12-01', 'AI(Playwright)', 'なし']), w2]).status === 1);
  check('write は、合格、不合格、未実施のどれでもない結果で終了コード 1', run(['write', md2, result(['TC-001', 'TC-002'], ['OK', 'a', 'b', 'c', 'd']), w2]).status === 1);

  // 形が違う md
  check('extract は、14 列の見出しの行がない md で終了コード 1', run(['extract', sample(SAMPLE.replace('| 期待結果 |', '| 期待 |')), work()]).status === 1);
  check('extract は、節「網羅」の表がない md で終了コード 1', run(['extract', sample(SAMPLE.replace('## 網羅', '## 網羅しない')), work()]).status === 1);
  check('extract は、ID が 2 行ある md で終了コード 1', run(['extract', sample(SAMPLE.replace('|  TC-002  |', '| TC-001 |')), work()]).status === 1);

  // md の名前と 1 行目の見出し
  const badName = work();
  check('extract は、名前が md-1.md の md で終了コード 1 にし、一時フォルダに 仕分けの材料.jsonl を書かない', run(['extract', sample(undefined, 'md-1.md'), badName]).status === 1 && !fs.existsSync(path.join(badName, '仕分けの材料.jsonl')));
  const noStore = sample();
  fs.rmSync(path.join(path.dirname(noStore), 'テスト仕様書.html'));
  const noStoreWork = work();
  const noStoreRun = run(['extract', noStore, noStoreWork]);
  check('extract は、同じフォルダに テスト仕様書.html がない md で終了コード 1 にし、置く場所と名前を挙げ、仕分けの材料を書かない', noStoreRun.status === 1 && noStoreRun.stderr.includes('指摘のデータがない') && noStoreRun.stderr.includes(path.dirname(noStore)) && noStoreRun.stderr.includes('テスト仕様書.html') && !fs.existsSync(path.join(noStoreWork, '仕分けの材料.jsonl')));
  const noData = sample();
  fs.writeFileSync(path.join(path.dirname(noData), 'テスト仕様書.html'), '<!doctype html>\n<p>指摘のデータの欄がない</p>\n');
  const noDataRun = run(['extract', noData, work()]);
  check('extract は、テスト仕様書.html が指摘のデータの欄を持たない md で終了コード 1', noDataRun.status === 1 && noDataRun.stderr.includes('指摘のデータの欄'));
  const expNoStore = sample(SAMPLE, 'テストケース-総合-経験ベース.md');
  fs.rmSync(path.join(path.dirname(expNoStore), 'テスト仕様書.html'));
  check('extract は、経験ベースの md では、テスト仕様書.html がなくても指摘のデータで止めない', !run(['extract', expNoStore, work()]).stderr.includes('指摘のデータがない'));
  check('extract は、名前が テストケース-総合-2.md の md で終了コード 0', run(['extract', sample(undefined, 'テストケース-総合-2.md'), work()]).status === 0);
  const d1 = newDir();
  const no2 = sample(undefined, 'テストケース-総合-2.md', d1);
  const no3 = sample(undefined, 'テストケース-総合-3.md', d1);
  const no2Run = run(['extract', no2, work()]);
  check('extract は、同じフォルダに テストケース-総合-3.md があるとき、テストケース-総合-2.md で終了コード 1', no2Run.status === 1 && no2Run.stderr.includes('テストケース-総合-3.md が同じフォルダにあり'));
  check('extract は、同じフォルダの番号の最も大きい テストケース-総合-3.md で終了コード 0', run(['extract', no3, work()]).status === 0);
  const d2 = newDir();
  const noNum = sample(undefined, 'テストケース-総合.md', d2);
  sample(undefined, 'テストケース-総合-2.md', d2);
  check('extract は、同じフォルダに テストケース-総合-2.md があるとき、番号のない テストケース-総合.md で終了コード 1', run(['extract', noNum, work()]).status === 1);
  const d3 = newDir();
  const expMd = sample(undefined, 'テストケース-総合-経験ベース.md', d3);
  sample(undefined, 'テストケース-総合-経験ベース-2.md', d3);
  check('extract は、同じフォルダに テストケース-総合-経験ベース-2.md があっても、テストケース-総合-経験ベース.md で終了コード 0', run(['extract', expMd, work()]).status === 0);
  check('extract は、1 行目が「# 総合テストのテストケース」の md で終了コード 1', run(['extract', sample(SAMPLE.replace('# 総合のテストケース', '# 総合テストのテストケース')), work()]).status === 1);
  check('extract は、1 行目が空で 2 行目が見出しの md で終了コード 1', run(['extract', sample('\n' + SAMPLE), work()]).status === 1);
  const stageRun = run(['extract', sample(undefined, 'テストケース-結合.md'), work()]);
  check('extract は、名前が テストケース-結合.md で 1 行目が「# 総合のテストケース」の md で終了コード 1', stageRun.status === 1 && stageRun.stderr.includes('名前の工程「結合」と違う'));
  const bomRun = run(['extract', sample('﻿' + SAMPLE), work()]);
  check('extract は、1 行目に BOM が付いた md で終了コード 1', bomRun.status === 1 && bomRun.stderr.includes('BOM'));

  // 写した正規表現が、写し元と同じか
  const { NAME_RE, EXP_NAME_RE } = require(script);
  const ownRender = fs.readFileSync(path.join(__dirname, '..', 'render-html.js'), 'utf8');
  const expRenderPath = path.join(__dirname, '..', '..', '..', 'designing-experience-based-test-cases', 'scripts', 'render-html.js');
  const expRender = fs.existsSync(expRenderPath) ? fs.readFileSync(expRenderPath, 'utf8') : null;
  check('NAME_RE の正規表現は、このスキルの scripts/render-html.js にある', ownRender.includes('/' + NAME_RE.source + '/'));
  if (expRender === null) console.log('飛ばした: ' + expRenderPath + ' がないので、designing-experience-based-test-cases の scripts/render-html.js と比べるケース');
  else check('EXP_NAME_RE の正規表現は、designing-experience-based-test-cases の scripts/render-html.js にある', expRender.includes('/' + EXP_NAME_RE.source + '/'));
  const { RENDER_ROW_RE, RENDER_SEP_RE, REQUIRED, TENTATIVE_HEADER } = require(script);
  for (const [label, text] of [['このスキルの', ownRender], ['designing-experience-based-test-cases の', expRender]].filter(([, text]) => text !== null)) {
    check('表の行と区切りの行の正規表現は、' + label + ' scripts/render-html.js にある', text.includes('/' + RENDER_ROW_RE.source + '/.test(') && text.includes('/' + RENDER_SEP_RE.source + '/.test('));
    check('REQUIRED は、' + label + ' scripts/render-html.js と同じ', text.includes('const REQUIRED = [' + REQUIRED.map(x => "'" + x + "'").join(', ') + '];'));
    check('節「仮に決めた点」の見出しは、' + label + ' scripts/render-html.js と同じ', text.includes("'仮に決めた点': [" + TENTATIVE_HEADER.map(x => "'" + x + "'").join(', ') + ']'));
  }

  // HTML を作るスクリプトが読めない形の md
  const failsWith = (text, words, name) => { const r = run(['extract', sample(text, name), work()]); return r.status === 1 && words.every(w => r.stderr.includes(w)); };
  check('extract は、表の行の頭に空白がある md で終了コード 1 にし、行の番号を挙げる', failsWith(SAMPLE.replace(ROW2, '  ' + ROW2), ['9 行目', '行の頭の「|」から始まらない']));
  check('extract は、網羅の表の行の頭に空白がある md でも終了コード 1', failsWith(SAMPLE.replace('| 送る | 仕様の決まり |', ' | 送る | 仕様の決まり |'), ['行の頭の「|」から始まらない']));
  check('extract は、コードのブロックの中の、行の頭に空白がある縦棒の行を表の行に数えない', run(['extract', sample(SAMPLE.replace('## テストしない範囲', '## メモ\n\n```text\n  | 例 |\n```\n\n## テストしない範囲')), work()]).status === 0);
  check('extract は、テストケースの表の区切りの行が「|:---」の md で終了コード 1', failsWith(SAMPLE.replace(SEP, '|:---|---|---|---|---|---|---|---|---|---|---|---|---|---|'), ['7 行目', '区切りの行']));
  check('extract は、テストケースの表の前に別の表がある md で終了コード 1', failsWith(SAMPLE.replace('- テスト環境:\n', '- テスト環境:\n\n| 項目 | 値 |\n|---|---|\n| a | b |\n'), ['最初の表でない']));
  check('extract は、節「網羅」の最初の表が網羅の 5 列の表でない md で終了コード 1', failsWith(SAMPLE.replace('## 網羅\n', '## 網羅\n\n| 項目 | 値 |\n|---|---|\n| a | b |\n'), ['節「網羅」の最初の表の見出しの行']));
  check('extract は、節「網羅」の表の行のセルが 5 個でない md で終了コード 1 にし、行の番号を挙げる', failsWith(SAMPLE.replace('| 送る | 仕様の決まり | TC-001 | ○ | |', '| 送る | 仕様の決まり | TC-001 | ○ |'), ['15 行目', '5 個でない']));
  check('extract は、節「仮に決めた点」がない md で終了コード 1', failsWith(SAMPLE.replace('## 仮に決めた点', '## 仮に決めたこと'), ['節「## 仮に決めた点」を持たない']));
  check('extract は、節「仮に決めた点」が表を持たない md で終了コード 1', failsWith(SAMPLE.replace(/## 仮に決めた点\n\n[\s\S]*?\n\n## テストしない範囲/, '## 仮に決めた点\n\nなし\n\n## テストしない範囲'), ['表がない']));
  check('extract は、節「仮に決めた点」の表の見出しが 5 列の決まった形でない md で終了コード 1', failsWith(SAMPLE.replace('| 番号 | テストベースのどこが読めなかったか | 仮に決めた中身 | 確かめる相手 | 指摘の番号 |', '| 番号 | 仮に決めた中身 | 確かめる相手 | 指摘の番号 |'), ['節「仮に決めた点」の最初の表の見出しの行']));
  check('extract は、節「仮に決めた点」の表の行のセルが 5 個でない md で終了コード 1', failsWith(SAMPLE.replace('| 仮-3 | 節 2 | 役割で呼ぶ | テストを行う人 | なし |', '| 仮-3 | 節 2 | 役割で呼ぶ | テストを行う人 |'), ['21 行目', '5 個でない']));
  check('extract は、節「仮に決めた点」の表が見出しの行だけの md で終了コード 0', run(['extract', sample(SAMPLE.replace('| 仮-3 | 節 2 | 役割で呼ぶ | テストを行う人 | なし |\n', '')), work()]).status === 0);

  // 正規表現の確かめでは見つからず、HTML を作るスクリプトを流して見つけるもの
  const badState = SAMPLE.replace('## 網羅', '## 今回の状態\n\n| 項目 | 値 | 備考 |\n|---|---|---|\n| a | b | c |\n\n## 網羅');
  check('extract は、無くてもよい節「今回の状態」の表の見出しが違う md で終了コード 1 にし、render-html.js の「失敗:」の中身を写す', failsWith(badState, ['HTML を作れない', '節「今回の状態」の表の見出し']));
  const d4 = newDir();
  const good = sample(undefined, 'テストケース-総合.md', d4);
  sample(SAMPLE.replace('# 総合のテストケース', '# 結合のテストケース').replace('| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |', '| 確かめるべきもの | 種類 | テストケース | 網羅 |'), 'テストケース-結合.md', d4);
  const otherRun = run(['extract', good, work()]);
  check('extract は、同じフォルダのほかの工程の md を HTML にできないとき終了コード 1 にし、一時フォルダでなく元のフォルダのパスを挙げる', otherRun.status === 1 && otherRun.stderr.includes(path.join(d4, 'テストケース-結合.md')) && !otherRun.stderr.includes('e2e-html-check-'));
  const d5 = newDir();
  const withStore = sample(undefined, 'テストケース-総合.md', d5);
  fs.writeFileSync(path.join(d5, 'テスト仕様書.html'), '<html>データの欄がない</html>');
  const storeRun = run(['extract', withStore, work()]);
  check('extract は、同じフォルダのテスト仕様書.html の指摘のデータを読めないとき終了コード 1', storeRun.status === 1 && storeRun.stderr.includes('テスト仕様書.html'));
  const tmpRoot = path.join(base, 'tmp-root');
  fs.mkdirSync(tmpRoot);
  const envRun = spawnSync(process.execPath, [script, 'extract', sample(), work()], { encoding: 'utf8', env: Object.assign({}, process.env, { TMPDIR: tmpRoot }) });
  check('extract は、HTML を確かめた一時フォルダを消す', envRun.status === 0 && fs.readdirSync(tmpRoot).length === 0);
  const renderOk = newDir();
  sample(undefined, 'テストケース-総合.md', renderOk);
  check('extract を通る見本の md で、scripts/render-html.js は終了コード 0', spawnSync(process.execPath, [path.join(__dirname, '..', 'render-html.js'), renderOk], { encoding: 'utf8' }).status === 0);

  // 経験ベースの md は、同じ skills のフォルダの designing-experience-based-test-cases の render-html.js で確かめる。ないときは飛ばす
  const layout = (name, withExp) => {
    const skills = path.join(base, name, 'skills');
    const own = path.join(skills, 'running-e2e-tests-from-test-case-md', 'scripts');
    fs.mkdirSync(own, { recursive: true });
    for (const f of ['test-case-md.js', 'render-html.js']) fs.copyFileSync(path.join(__dirname, '..', f), path.join(own, f));
    if (withExp) {
      fs.mkdirSync(path.join(skills, 'designing-experience-based-test-cases', 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(skills, 'designing-experience-based-test-cases', 'scripts', 'render-html.js'), expRender);
    }
    return path.join(own, 'test-case-md.js');
  };
  if (expRender === null) console.log('飛ばした: ' + expRenderPath + ' がないので、経験ベースの md を経験ベースの render-html.js で確かめるケース');
  else {
    const withExp = layout('layout-exp', true);
    const noExp = layout('layout-no-exp', false);
    const runWith = (s, md) => spawnSync(process.execPath, [s, 'extract', md, work()], { encoding: 'utf8' });
    const expName = 'テストケース-総合-経験ベース.md';
    check('extract は、経験ベースの md を、経験ベースの render-html.js で確かめて終了コード 0', (r => r.status === 0 && !r.stdout.includes('飛ばした'))(runWith(withExp, sample(undefined, expName))));
    const noGaps = SAMPLE.replace('## テストしない範囲', '## 足りない箇所\n\nなし\n\n## テストしない範囲');
    const expBad = runWith(withExp, sample(noGaps, expName));
    check('extract は、経験ベースの render-html.js が読めない経験ベースの md(節「足りない箇所」が表を持たない)で終了コード 1', expBad.status === 1 && expBad.stderr.includes('節「足りない箇所」'));
    check('経験ベースでない md は、節「足りない箇所」が表を持たなくても終了コード 0', runWith(withExp, sample(noGaps)).status === 0);
    const skipped = runWith(noExp, sample(noGaps, expName));
    check('extract は、経験ベースの render-html.js がないとき、HTML の確かめを飛ばしたと標準出力に書いて終了コード 0', skipped.status === 0 && skipped.stdout.includes('HTML の確かめを飛ばした'));
  }

  // 正規表現の確かめが、HTML を作るスクリプトより厳しくないか(render-html.js のテストの md を通すか)。
  // テストケースの表の行が 0 件の md は、流す行がないので、HTML の確かめの前に止める(この確かめの外)
  const fixtures = require('./worst-case-fixtures');
  const sets = fixtures.write(path.join(base, 'fixtures'));
  // 指摘のデータの欄を持つ HTML がないフォルダには、空の指摘のデータの HTML を置く(extract が指摘のデータで止めないように)
  Object.values(sets).filter(s => s.stages.length && !fs.existsSync(path.join(s.dir, 'テスト仕様書.html')) && !fs.existsSync(path.join(s.dir, 'テストベースへの指摘.html'))).forEach(s => fs.writeFileSync(path.join(s.dir, 'テスト仕様書.html'), STORE_HTML));
  const fixtureMds = Object.values(sets).filter(s => s.stages.length).flatMap(s => fs.readdirSync(s.dir).filter(n => NAME_RE.test(n)).map(n => path.join(s.dir, n)));
  const fixtureBad = fixtureMds.map(f => [f, run(['extract', f, work()])]).filter(([, r]) => r.status !== 0 && !r.stderr.includes('テストケースの表の行が 0 件'));
  check('extract は、render-html.js のテストの md(' + fixtureMds.length + ' 本)をすべて通す', fixtureMds.length > 0 && fixtureBad.length === 0);
  fixtureBad.forEach(([f, r]) => process.stdout.write('  ' + f + ': ' + r.stderr));

  // 大きい md: 2 万行の表を扱える
  const big = [TOP.join('\n')];
  for (let i = 1; i <= 20000; i++) big.push('| TC-' + i + ' | 対象 | 観点 | 確かめる | 技法 | 前提 | なし | 1. 押す。' + 'あ'.repeat(20) + ' | 1. 出る。 | | | | | |');
  const bigMd = sample(big.join('\n') + '\n' + TAIL.join('\n'));
  const bw = work();
  const t0 = Date.now();
  const bigRun = run(['extract', bigMd, bw]);
  const ids = Array.from({ length: 20000 }, (_, i) => 'TC-' + (i + 1));
  const bigWrite = run(['write', bigMd, result(ids), bw]);
  check('extract と write は、2 万行の md を 20 秒以内に扱う', bigRun.status === 0 && bigRun.stdout.includes('行の数: 20000') && bigWrite.status === 0 && bigWrite.stdout.includes('未実施 20000 件') && Date.now() - t0 < 20000);
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

process.exit(failed === 0 ? 0 : 1);
