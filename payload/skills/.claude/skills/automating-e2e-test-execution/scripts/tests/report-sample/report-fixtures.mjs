#!/usr/bin/env node
// 目的: render-results-html.mjs と check-results-html.mjs のテストと、見本を作るコマンドに渡す、架空の e2e のフォルダの見本を作る(図書の貸し出し、予約の受付、長い文字列の 3 つ)
// 引数: <書くフォルダ>
// 読むもの: なし
// 書くもの: <書くフォルダ>/<見本の名前>/e2e/ と <書くフォルダ>/<見本の名前>/docs/。標準出力に、見本ごとの工程と結果のファイルのパスの JSON を出す
// 終了コード: 0 は書けた。0 でないときは書けなかった
// 見本は 3 つ: 図書の貸し出し(結合。不合格、保留、提案、仕分けを持つ)、予約の受付(単体。すべて合格で、提案と仕分けが 0 行)、
// 長い文字列(結合。1,000 件。値は designing-black-box-test-cases の scripts/tests/worst-case-fixtures.js と同じ長い文字列)。
// 元のテストケースの md は <書くフォルダ>/<見本の名前>/docs/ に置き(結果の 5 列は空)、場所のファイル cases/<工程>/テストケースの場所.txt にその絶対パスを書く。結果は結果のファイル cases/<工程>/結果-<番号>.md に置き、レポートは reports/結果-<工程>-<番号>.html に書く。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// worst-case-fixtures.js と同じ長い文字列。
export const LONG_PATH = (i) => `docs/specifications/northwind-industries-holdings/member-registration/${String(i).padStart(2, '0')}_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final.md`;
export const LONG_JA = '会員登録の入力画面の項目「メールアドレス」に、' + 'bartholomew.fitzgerald' + '@northwind-industries-holdings.example.com を入れて登録のボタンを押す';
export const LONG_ID = 'TC-002_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final';
export const LONG_URL = 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved';
export const LONG_MARK = '🦊 Fox の <script>alert(1)</script> と &amp; の扱い';

// 元のテストケースの md を、スキルの表の 15 列の形で作るため。
const HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|' + '---|'.repeat(15);
// 仕分け.md を、スキルの表の 11 列の形で作るため。
const SORT_HEAD = '| ID | 落ちた実行 | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか | 変える前の確かめる文 | 変えた後の確かめる文 |\n|---|---|---|---|---|---|---|---|---|---|---|';
const PASS4 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
// 結果を持つ件だけ実施日と実施者を埋め、前提条件と結果の 5 列を件ごとに変えられるようにするため。
const row = (c) => `| ${c.id} | 画面：一覧 | 観点 | ${c.check} | 技法 | ${c.pre ?? 'だれ: 係。画面: 一覧(/list)。データ: なし。'} | なし | 値 | 1. 押す。 | ${c.expected} | ${c.result ?? ''} | ${c.actual ?? ''} | ${c.result ? '2026-12-05' : ''} | ${c.result ? 'AI(e2e 1.2.3)' : ''} | ${c.evidence ?? ''} |`;
const mdText = (stage, cs) => `# ${stage}のテストケース\n\n- テストベース: docs/設計.md\n\n${HEAD}\n${cs.map(row).join('\n')}\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n`;
const proposalMd = (stage, ps) => `# ${stage}の突き合わせ\n\n| ID | 種類 | 扱い | 根拠 |\n|---|---|---|---|\n| TC-1 | 一致 | 期待結果のまま書く | a.ts:1 |\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n${ps.map((p) => `| ${p.join(' | ')} |`).join('\n')}${ps.length ? '\n' : ''}`;
// 仕分けの行は、列 ID から直したかまでの 9 つの値か、変える前と後の確かめる文を追加した 11 の値。9 つのときは、2 つの列を「なし」にする。
const sortMd = (stage, rows) => `# ${stage}の失敗の仕分け\n\n${SORT_HEAD}\n${rows.map((r) => `| ${[...r, ...['なし', 'なし'].slice(r.length - 9)].join(' | ')} |`).join('\n')}${rows.length ? '\n' : ''}`;
const RHEAD = '| ID | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|';
// 結果のファイル(ID と結果の 5 列)の中身。
const resultText = (stage, cs, src) => `# ${stage}の結果\n\n- テストケース: ${src}\n\n${RHEAD}\n${cs.map((c) => `| ${c.id} | ${c.result} | ${c.actual} | 2026-12-05 | AI(e2e 1.2.3) | ${c.evidence} |`).join('\n')}\n`;
// 元の md を e2e のフォルダの隣の docs/ に書き、場所のファイル cases/<工程>/テストケースの場所.txt に、その絶対パスを書く。結果の 5 列は空にする。
function putSource(e2e, stage, cs) {
  const src = path.resolve(e2e, '..', 'docs', `テストケース-${stage}.md`);
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fs.writeFileSync(src, mdText(stage, cs.map((c) => ({ ...c, result: '', actual: '', evidence: '' }))));
  fs.mkdirSync(path.join(e2e, 'cases', stage), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'cases', stage, 'テストケースの場所.txt'), `${src}\n`);
  return src;
}
const section = (cmds) => `## E2E テストの作成と実行\n\n### 手順ごとの時刻\n\n| 段 | 始めた時刻 | 終えた時刻 |\n|---|---|---|\n| step 4-1 | 10:02 | 10:15 |\n\n### 実行したコマンド\n\n| 時刻 | コマンド | サンドボックスの中か外か | 終了コード |\n|---|---|---|---|\n${cmds.map((c) => `| ${c.join(' | ')} |`).join('\n')}\n\n### 判定\n\nなし\n\n### 手順書で進められなかった点\n\nなし\n`;
const report = '{"run":{"status":"passed"}}\n';

function put(dir, files) {
  for (const [p, s] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), s);
  }
}

// 見本 1: 図書の貸し出し(結合)。前の回の節を持つ記録で、最後の節だけを読むことを確かめる。
function loans(e2e) {
  // 証跡の列のリンクを、バッククォートで囲んだ report.json のパスとして件ごとに作るため。
  const ev = (r) => `\`work/results/${r}/report.json\``;
  const cs = [
    { id: 'TC-101', check: '図書の貸し出しを登録すると、貸し出しの一覧に 1 行増える', expected: '1. 一覧に 1 行増える。', result: '合格', actual: '期待結果のとおり', evidence: ev('all-2') },
    { id: 'TC-103', check: '図書の一覧から貸し出しを始められる', pre: 'だれ: 図書の係。画面: 図書の一覧。データ: 図書が 1 冊ある。', expected: '1. 貸し出しの画面が開く。', result: '合格', actual: '期待結果のとおり', evidence: ev('all-2') },
    { id: 'TC-104', check: '返却の期限を過ぎた貸し出しに、延滞の表示が出る', expected: '1. 貸し出しの一覧の行に「延滞」が出る。', result: '不合格(アプリの不具合の候補)', actual: '落ちた役割: 司書。行に何も出ない。', evidence: `アプリの不具合の候補(cases/結合/仕分け.md)。${ev('all-1')}` },
    { id: 'TC-105', check: '登録のボタンを押すと、登録が終わる', expected: '1. 「登録しました」と出る。', result: '合格', actual: '期待結果のとおり', evidence: ev('all-2') },
    { id: 'TC-107', check: '返却を登録すると、図書の状態が貸し出しできる状態に戻る', expected: '1. 図書の状態が戻る 外した項目: 返却のあとの図書の状態の名前(設計書の矛盾。指摘-3)', result: '保留(設計書への質問がある)', actual: '期待結果のとおり', evidence: `設計書への質問(指摘-3)。${ev('all-2')}` },
    { id: 'TC-109', check: '1 人が借りられる冊数の上限を超えると、登録できない', pre: 'だれ: 図書の係。画面: 一覧。データ: 借りている図書が 4 冊。', expected: '1. 登録できない。', result: '保留(テストケースの修正の提案がある)', actual: '登録できる。', evidence: `テストケースの修正の提案(cases/結合/突き合わせ.md の表「テストケースの修正の提案」)。${ev('all-1')}` },
    { id: 'TC-110', check: '予約を取り消すと、予約の一覧から消える', expected: '1. 一覧から消える。', result: '不合格(アプリの不具合の候補)', actual: '落ちた役割: 利用者、館長。一覧に残る。', evidence: `アプリの不具合の候補(cases/結合/仕分け.md)。${ev('all-1')}` },
    { id: 'TC-111', check: '延滞の図書を返すと、延滞の表示が消える', expected: '1. 延滞の表示が消える。', result: '保留(テストケースの修正の提案がある)', actual: '延滞の表示が残る。', evidence: `テストケースの修正の提案(cases/結合/突き合わせ.md の表「テストケースの修正の提案」)。アプリの不具合の候補(cases/結合/仕分け.md)。${ev('all-1')}` },
    { id: 'TC-112', check: '貸し出しの期限を延ばすと、期限が 7 日のびる', expected: '1. 期限が 7 日のびる。', result: '保留(テストケースの修正の提案がある)', actual: '期限が 14 日のびる。', evidence: `テストケースの修正の提案(cases/結合/突き合わせ.md の表「テストケースの修正の提案」)。${ev('all-1')}` },
    { id: 'TC-113', check: '予約の図書が返ると、予約した人に知らせが出る', pre: 'だれ: 図書の係。画面: 一覧。データ: 予約が 1 件ある。', expected: '1. 知らせが出る。', result: '保留(テストケースの修正の提案がある)', actual: '期待結果のとおり', evidence: `テストケースの修正の提案(cases/結合/突き合わせ.md の表「テストケースの修正の提案」)。${ev('all-2')}` },
    // 実行しない行: 2 つのブラウザで同時に返却する手順を、この e2e の道具でそのまま行えないので、テストのファイルを書かず、実行していない。
    { id: 'TC-114', check: '2 人が同時に同じ図書を返すと、片方だけが返却になる', expected: '1. 片方に「返却しました」と出る。', result: '保留(テストケースの修正の提案がある)', actual: '実行していない(テストケースの手順を、この e2e の道具ではそのまま行えない)', evidence: 'テストケースの修正の提案(cases/結合/突き合わせ.md の表「テストケースの修正の提案」)。`cases/結合/突き合わせ.md`' },
  ];
  const src = putSource(e2e, '結合', cs);
  // 前の回の節を先に置き、記録の最後の節だけを読むことを確かめるため。
  const old = section([['09:00', 'node <skill>/scripts/run-e2e-tests.mjs 結合 TC-999', '外', '1']]);
  put(e2e, {
    'cases/結合/結果-2.md': resultText('結合', cs, src),
    'cases/結合/突き合わせ.md': proposalMd('結合', [
      ['TC-109', 'データ: 借りている図書が 4 冊。', 'データ: 借りている図書が 5 冊。', 'docs/設計.md:142', ''],
      ['TC-106', 'だれ: 図書の係。', 'だれ: 図書の係か館長。', 'docs/権限.md:7', 'しない'],
      ['TC-111', '1. 延滞の表示が消える。', '1. 延滞の表示が翌日に消える。', 'docs/設計.md:95', 'しない'],
      ['TC-113', 'データ: 予約が 1 件ある。', 'データ: 予約が 3 件ある。', 'docs/設計.md:150', ''],
      ['TC-114', '1. 2 人が同時に返却を押す。', '<決める値: 1 つのブラウザで行える手順>', 'テストケースの手順を、この e2e の道具ではそのまま行えない(別のブラウザを 2 つ持つ機能がない)', ''],
    ]),
    'cases/結合/仕分け.md': sortMd('結合', [
      ['TC-105', 'work/results/all-1', 'コードの誤り', '登録のボタンが見つからない', '操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 外れた', 'なし', 'tests/結合-TC-105.e2e.ts:12', 'tests/結合-TC-105.e2e.ts', 'はい', "期待結果 1: await expect(screen.getByText('登録')).toBeVisible()", "期待結果 1: await expect(screen.getByText('登録しました')).toBeVisible()"],
      ['TC-104', 'work/results/all-1', 'アプリの不具合', '行に何も出ない。', PASS4, '2/2', 'docs/設計.md:88', 'なし', '不要'],
      ['TC-110', 'work/results/all-1', 'アプリの不具合', '一覧に残る。', PASS4, '2/3', 'docs/設計.md:120', 'なし', '不要'],
      ['TC-109', 'work/results/all-1', '保留(テストケースの修正の提案)', '登録できる。', PASS4, '0/2', 'docs/設計.md:142', 'なし', '不要'],
      ['TC-111', 'work/results/all-1', 'アプリの不具合', '延滞の表示が残る。', PASS4, '2/3', 'docs/設計.md:95', 'なし', '不要'],
      ['TC-112', 'work/results/all-1', '保留(テストケースの修正の提案)', '期限が 14 日のびる。', PASS4, '0/2', 'docs/設計.md:101', 'なし', '不要'],
    ]),
    'cases/結合/記録.md': `${old}\n${section([['10:02', 'node <skill>/scripts/run-e2e-tests.mjs 結合', '外', '1'], ['10:31', 'node <skill>/scripts/rerun-fixed-tests.mjs 結合 --outputs work/results/all-1', '外', '0'], ['10:44', 'node <skill>/scripts/check-end-conditions.mjs 結合', '外', '0']])}`,
    'work/results/all-1/report.json': report,
    'work/results/all-2/report.json': report,
    'work/results/all-1/results/結合-TC-104-chromium/trace.md': '# trace\n',
  });
  // 期待する件数は、上の件、提案、仕分け、記録の最後の節の行の数と同じにし、テストがレポートの件数と比べるため。
  return { stage: '結合', md: 'cases/結合/結果-2.md', report: 'reports/結果-結合-2.html', counts: { cases: 11, pass: 3, fail: 2, hold: 6, prop: 5, sort: 6, log: 3 } };
}

// 見本 2: 予約の受付(単体)。すべて合格で、提案と仕分けが 0 行。
function reservations(e2e) {
  const cs = ['RS-01', 'RS-02', 'RS-03'].map((id, i) => ({ id, check: `受付係が予約 ${i + 1} を確定する`, expected: '1. 「確定」と出る。', result: '合格', actual: '期待結果のとおり', evidence: '`work/results/all-2/report.json`' }));
  const src = putSource(e2e, '単体', cs);
  put(e2e, {
    'cases/単体/結果-4.md': resultText('単体', cs, src),
    'cases/単体/突き合わせ.md': proposalMd('単体', []),
    'cases/単体/仕分け.md': sortMd('単体', []),
    'cases/単体/記録.md': section([['14:20', 'node <skill>/scripts/run-e2e-tests.mjs 単体', '中', '0']]),
    'work/results/all-2/report.json': report,
  });
  return { stage: '単体', md: 'cases/単体/結果-4.md', report: 'reports/結果-単体-4.html', counts: { cases: 3, pass: 3, fail: 0, hold: 0, prop: 0, sort: 0, log: 1 } };
}

// 見本 3: 長い文字列(結合)。1,000 件のうち合格 550、不合格 300、保留 150。提案 120 行、仕分け 330 行、実行したコマンド 60 行。
function long(e2e) {
  const cs = [];
  for (let i = 1; i <= 1000; i++) {
    // 2 件目だけを長い ID にし、長い ID と 4 桁の番号の多くの ID を両方持つため。
    const id = i === 2 ? LONG_ID : `TC-${String(i).padStart(4, '0')}`;
    // 3 件に 1 件を長い文字列の件にし、長い文字列の件と短い件を混ぜるため。
    const w = i % 3 === 1;
    // 合格 550、不合格 300、保留 150 の件数にするため。
    const result = i <= 550 ? '合格' : i <= 850 ? '不合格(アプリの不具合の候補)' : '保留(テストケースの修正の提案がある、設計書への質問がある)';
    cs.push({ id, check: w ? `${LONG_MARK}を、${LONG_JA}と、Aleksandra Wiśniewska-Kowalczyk の名前で登録が終わる` : `年齢 ${i} を確かめる`,
      pre: w ? `だれ: 管理者。画面: 申請の画面(${LONG_URL}、仮-1)。データ: 申請が 1 件ある。` : undefined,
      expected: w ? `2. 「Paramètres de confidentialité et de sécurité」が出る。画面の外: 会員の状態が仮登録である${result.startsWith('保留') ? ' 外した項目: Benachrichtigungseinstellungen_und_Datenschutzrichtlinien の状態の名前(設計書の矛盾。指摘-1)' : ''}` : '2. 出る',
      result, actual: result === '合格' ? '期待結果のとおり' : `${LONG_URL} に移る`,
      evidence: result === '合格' ? '`work/results/all-2/report.json`' : `アプリの不具合の候補(cases/結合/仕分け.md)。\`work/results/all-1/report.json\`` });
  }
  const sorts = cs.filter((c) => c.result.startsWith('不合格')).map((c, k) => [c.id, 'work/results/all-1', 'アプリの不具合', `${LONG_URL} に移る`, PASS4, '2/2', `${LONG_PATH(k % 10)}:120`, 'なし', '不要']);
  // 保留のうち 30 件は、仕分けの最後の行がアプリの不具合で、アプリの不具合の候補でもある。
  sorts.push(...cs.filter((c) => c.result.startsWith('保留')).slice(0, 30).map((c, k) => [c.id, 'work/results/all-1', 'アプリの不具合', `${LONG_JA}`, PASS4, '2/3', `${LONG_PATH(k % 10)}:120`, 'なし', '不要', `期待結果 2: await expect(screen.getByText('${LONG_JA}')).toBeVisible()`, `期待結果 2: await expect(screen.getByRole('alert', '${LONG_URL}')).toBeVisible()`]));
  // 提案の表の行数と、セルの中の \| の扱いを確かめるため、120 行に長い文字列と表の区切りの字を入れる。
  const props = cs.filter((c) => c.result.startsWith('保留')).slice(0, 120).map((c, k) => [c.id, `だれ: 管理者。画面: 申請の画面(${LONG_URL}、仮-1)。データ: 申請が 1 件ある。`, `${LONG_JA}。「年齢 \\| 生年月日」は 🦊 の会員だけが入れる。`, `${LONG_PATH(k % 10)}:120`, '']);
  // 提案の表の長い ID を確かめるため。
  props[0][0] = LONG_ID;
  // 記録の表「実行したコマンド」の行数と折り返しを、長い ID を持つ 60 行で確かめるため。
  const cmds = Array.from({ length: 60 }, (_, k) => [`${String(10 + Math.floor(k / 60)).padStart(2, '0')}:${String(k).padStart(2, '0')}`, `node <skill>/scripts/rerun-fixed-tests.mjs 結合 --outputs work/results/single/結合-${LONG_ID},work/results/all-1`, '外', '0']);
  const src = putSource(e2e, '結合', cs);
  put(e2e, {
    'cases/結合/結果-12.md': resultText('結合', cs, src),
    'cases/結合/突き合わせ.md': proposalMd('結合', props),
    'cases/結合/仕分け.md': sortMd('結合', sorts),
    'cases/結合/記録.md': section(cmds),
    'work/results/all-1/report.json': report,
    'work/results/all-2/report.json': report,
    [`work/results/all-1/results/結合-${LONG_ID}-chromium/trace.md`]: '# trace\n',
  });
  return { stage: '結合', md: 'cases/結合/結果-12.md', report: 'reports/結果-結合-12.html', counts: { cases: 1000, pass: 550, fail: 300, hold: 150, prop: 120, sort: 330, log: 60 } };
}

export const SETS = { 貸し出し: loans, 予約: reservations, 長い文字列: long };
export function write(root) {
  const out = {};
  for (const [name, make] of Object.entries(SETS)) {
    const e2e = path.join(root, name, 'e2e');
    // 前の回のファイルを残さないため。
    fs.rmSync(path.join(root, name), { recursive: true, force: true });
    out[name] = { e2e, ...make(e2e) };
  }
  return out;
}
// コマンドとして呼ばれたときだけ動かし、テストが関数と値だけを読み込めるようにするため。
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) { console.log('使い方: node report-fixtures.mjs <書くフォルダ>'); process.exit(2); }
  console.log(JSON.stringify(write(process.argv[2]), null, 1));
}
