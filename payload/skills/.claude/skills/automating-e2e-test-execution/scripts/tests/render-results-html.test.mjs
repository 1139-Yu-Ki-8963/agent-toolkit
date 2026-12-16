#!/usr/bin/env node
// 目的: render-results-html.mjs が、report-fixtures.mjs の見本から、件数と伏せ字の合うレポートを書くかと、上書きしないかを確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の render-results-html.mjs と、見本のフォルダ report-sample/ の report-fixtures.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { write, LONG_ID } from './report-sample/report-fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'render-results-html.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'render-results-html-test-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);
// レポートの id summary の JSON の塊を読み、件数を見本と比べるため。
const summaryOf = (html) => JSON.parse(html.match(/<script id="summary" type="application\/json">([\s\S]*?)<\/script>/)?.[1] ?? '{}');
// 2 つの文字列の定数を、ファイルの文の中から取り出して値にする。
// STYLE と CSS_EXTRA を、エスケープを戻した文字の値で比べるため、1 行の定数の文字列を取り出して評価する。
const consts = (src, names) => names.map((n) => { const m = src.match(new RegExp(`^(?:const SO_CSS = [^\\n]*; )?const ${n} = (?:SO_CSS \\+ )?([\`"][\\s\\S]*?[\`"]);$`, 'm')); return m ? vm.runInNewContext(m[1]) : null; });

try {
  // CSS の写し: 1 本目のスキルが隣のフォルダにあるときだけ、STYLE と CSS_EXTRA が同じかを比べる。
  const first = path.join(here, '..', '..', '..', 'designing-black-box-test-cases', 'scripts', 'render-html.js');
  if (fs.existsSync(first)) {
    const [a1, b1] = consts(fs.readFileSync(first, 'utf8'), ['STYLE', 'CSS_EXTRA']);
    const [a2, b2] = consts(fs.readFileSync(script, 'utf8'), ['STYLE', 'CSS_EXTRA']);
    check('STYLE が 1 本目の render-html.js の STYLE と同じ', a1 !== null && a1 === a2, `1 本目 ${a1?.length} 文字、写し ${a2?.length} 文字`);
    check('CSS_EXTRA が 1 本目の render-html.js の CSS_EXTRA と同じ', b1 !== null && b1 === b2, `1 本目 ${b1?.length} 文字、写し ${b2?.length} 文字`);
  } else console.log('比べない: 1 本目の render-html.js が隣のフォルダにない');

  const sets = write(tmp);
  const roleCheck = [];
  const html = {};
  for (const [name, s] of Object.entries(sets)) {
    const r = run(s.e2e, s.stage, s.md);
    const out = s.report;
    check(`${name}: 終了コード 0 で、1 行目に書いたパスを出す`, r.status === 0 && r.stdout.split('\n')[0] === out, `終了コード ${r.status}: ${r.stdout}`);
    html[name] = fs.existsSync(path.join(s.e2e, out)) ? fs.readFileSync(path.join(s.e2e, out), 'utf8') : '';
    const sum = summaryOf(html[name]);
    check(`${name}: 件数が見本と同じ`, Object.entries(s.counts).every(([k, v]) => sum[k] === v), JSON.stringify(sum));
    check(`${name}: 7 つの画面を持ち、元の md に反映が要る変更の画面を持たない`, ['now', 'cases', 'fail', 'hold', 'prop', 'sort', 'log'].every((v) => html[name].includes(`<section class="view" id="${v}"`)) && !html[name].includes('id="back"') && !html[name].includes('反映'), '画面が違う');
    if (name === '貸し出し') roleCheck.push(html[name]);
    // CSS の決まりの .pill.r-none を数えないよう、style の後ろだけを見て、結果の値を 3 つだけにすることを確かめるため。
    check(`${name}: 結果の値は 3 つだけを出す`, !/実行前|pill r-none/.test(html[name].split('</style>')[1] ?? ''), '3 つのほかの値がある');
    const again = run(s.e2e, s.stage, s.md);
    check(`${name}: 同じ名前のファイルがあると、上書きせずに終了コード 1`, again.status === 1 && /^既にある: /.test(again.stdout) && fs.readFileSync(path.join(s.e2e, out), 'utf8') === html[name], `終了コード ${again.status}: ${again.stdout}`);
    check(`${name}: 終了コード 1 の中止は、標準エラーに、既にあるレポートのパスを持つ理由と、ユーザーが次にすることの 2 行を出す`, aborts(again) && again.stderr.includes(`理由: ${path.join(fs.realpathSync(s.e2e), out)} が既にあり、上書きしない。`) && /^ユーザーが次にすること: 前のレポートを別の場所に写して消してから/m.test(again.stderr), again.stderr);
  }

  // 見本 1(図書の貸し出し): 記録の最後の節だけを読み、提案、判定、trace.md のリンクを出す。確かめることと期待結果は、元の md から引く。
  const a = html['貸し出し'];
  check('記録の前の節を読まない', !a.includes('TC-999') && !a.includes('09:00'), '前の節の値がある');
  check('提案の表は突き合わせの列のままで、空の承認は(空)', a.includes('<th>ID</th><th>元の文</th><th>直す案</th><th>根拠</th><th>承認</th></tr>') && a.includes('<span class="faint">(空)</span>'), '提案の表が違う');
  check('確かめることと期待結果を、元の md から引いてカードに出す', a.includes('図書の貸し出しを登録すると、貸し出しの一覧に 1 行増える') && a.includes('返却のあとの図書の状態の名前'), 'カードに元の md の文がない');
  check('不合格のカードに、判定の数を出す', a.includes('判定 2 対 0') && a.includes('判定 2 対 1'), '判定の数がない');
  check('証跡のリンクを、reports/ から見た相対パスで作る', a.includes('href="../work/results/all-1/report.json"') && a.includes(`href="../work/results/all-1/results/${encodeURIComponent('結合-TC-104-chromium')}/trace.md"`), '証跡のリンクが違う');
  check('保留の表の ID から、テストケースのカードへ移る', /<a class="mono" href="#case-\d+">TC-109<\/a>/.test(a), '保留の ID のリンクがない');
  check('外した項目の文を、カードに出す', a.includes('返却のあとの図書の状態の名前(設計書の矛盾。指摘-3)'), '外した項目がない');
  // 保留の画面: 次にすることを、提案の行の状態(承認が空、しない、行がない)で分け、アプリの不具合の候補を出す。
  // 保留の画面の表を行ごとに分け、ID のリンクを持つ行を取り出すため。
  const holdRow = (id) => (a.match(/<section class="view" id="hold"[\s\S]*?<\/section>/)?.[0] ?? '').split('<tr class="r">').find((x) => x.includes(`>${id}</a>`)) ?? '';
  check('承認が空の提案の行は、承認を書く文', holdRow('TC-109').includes('列「承認」に「する」か「しない」を書く'), holdRow('TC-109'));
  check('承認が「しない」の提案の行は、アプリの担当者に確かめる文で、アプリの不具合の候補が「はい」', holdRow('TC-111').includes('提案を採らないと決めた。テストケースの期待結果を正とし') && holdRow('TC-111').includes('はい(判定 2 対 1)'), holdRow('TC-111'));
  check('提案の行がない行は、提案の行を追加する文', holdRow('TC-112').includes('この ID の承認を待つ行がない') && holdRow('TC-112').includes('<td class="w">いいえ</td>'), holdRow('TC-112'));
  check('承認が空の提案の行(例 2)も、承認を書く文', holdRow('TC-113').includes('列「承認」に「する」か「しない」を書く'), holdRow('TC-113'));
  // リンクの先のパスは URL の形でエスケープされるので、突き合わせ.md をエスケープした字で探すため。
  check('実行しない行は保留の画面に出て、カードの証跡が突き合わせへのリンクになる', holdRow('TC-114') !== '' && /TC-114[\s\S]*?実行していない[\s\S]*?<a href="[^"]*%E7%AA%81%E3%81%8D%E5%90%88%E3%82%8F%E3%81%9B\.md">/.test(a.match(/<section class="view" id="cases"[\s\S]*?<\/section>/)?.[0] ?? ''), holdRow('TC-114'));
  check('設計書への質問の行は、指摘の番号を確かめる文', holdRow('TC-107').includes('指摘-3 を設計書の作成者に確かめる'), holdRow('TC-107'));
  check('保留のカードに、アプリの不具合の候補の判定と根拠を出す', /TC-111[\s\S]*?<dt>アプリの不具合の候補<\/dt><dd>判定 2 対 1。根拠: docs\/設計\.md:95<\/dd>/.test(a.match(/<section class="view" id="cases"[\s\S]*?<\/section>/)?.[0] ?? ''), 'カードにない');
  check('今回の結果の文に、アプリの不具合の候補でもある保留の数を出す', a.includes('1 件は、アプリの不具合の候補でもある'), '今回の結果の文にない');
  check('仕分けの表に、変える前と後の確かめる文の列を出す', a.includes('<th>変える前の確かめる文</th>') && a.includes("getByText(&#39;登録しました&#39;)"), '列がない');

  // 見本 2(予約の受付): reports/ から work/results/ へのリンクがたどれる。0 行の表は「行がない」を出す。
  const b = html['予約'];
  check('reports/ から見た相対パスのリンクを作る(見本 2)', b.includes('href="../work/results/all-2/report.json"'), 'リンクが違う');
  check('0 行の 3 つの表(保留、提案、仕分け)は、表の代わりに「行がない」を出す', (b.match(/<p class="box empty">行がない。<\/p>/g) || []).length === 3, '0 行の表の扱いが違う');

  // 見本 3(長い文字列): 文字をエスケープし、1,000 件のカードを 50 枚ごとの組にし、40 行を超える表は開くと出る形にする。
  const c = html['長い文字列'];
  check('文字をすべてエスケープする', !c.includes('<script>alert(1)</script>') && c.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && c.includes('&amp;amp;'), 'エスケープされていない');
  // 1,000 件と 300 件を 50 枚ごとに分けると 20 と 6 の組になるため。
  check('1,000 件と 300 件のカードを、50 枚ごとの 20 と 6 の組にする', (c.match(/<details class="tgroup"/g) || []).length === 20 + 6, `組の数 ${(c.match(/<details class="tgroup"/g) || []).length}`);
  check('40 行を超える 4 つの表(保留、提案、仕分け、実行したコマンド)は、41 行目から先を開くと出る形にする', (c.match(/<details class="tmore">/g) || []).length === 4, '開くと出る形の表の数が違う');
  check('長い ID のカードを持つ', c.includes(`<span class="mono">${LONG_ID}</span>`), '長い ID がない');

  // 呼び出しの誤りと、形が違う入力は、終了コード 2 で書かない。
  const s = sets['貸し出し'];
  check('引数がないと終了コード 2', run(s.e2e).status === 2, '終了コードが 2 でない');
  check('引数の誤りの中止は、標準エラーに理由とユーザーが次にすることの 2 行を出す', aborts(run(s.e2e)), '2 行がない');
  check('結果のファイルの名前が 結果-<番号>.md の形でないと終了コード 2', run(s.e2e, '結合', 'cases/結合/テストケース-結合-2.md').status === 2, '終了コードが 2 でない');
  check('レポートの出力先の 3 つ目の引数を受けず、終了コード 2', run(s.e2e, '結合', s.md, 'レポート').status === 2, '終了コードが 2 でない');
  // 形が違う入力の確かめの前に、ループで書いたレポートを消す(書かないことを確かめるため)。
  fs.rmSync(path.join(s.e2e, s.report));
  const bad = (file, edit) => { const p = path.join(s.e2e, file); const before = fs.readFileSync(p, 'utf8'); fs.writeFileSync(p, edit(before)); const r = run(s.e2e, '結合', s.md); fs.writeFileSync(p, before); return r; };
  // 合格の行の値を、3 つの形のどれでもない「未実施」に置き換えるため。
  let r = bad(s.md, (t) => t.replace('| 合格 | 期待結果のとおり |', '| 未実施 | 期待結果のとおり |'));
  check('結果の値が 3 つのどれでもないと終了コード 2', r.status === 2 && /結果「未実施」/.test(r.stderr), r.stderr);
  r = bad('cases/結合/仕分け.md', (t) => t.replace('| 判定(はいの数/人数) ', ''));
  check('仕分けに列「判定(はいの数/人数)」がないと終了コード 2', r.status === 2 && /列「判定\(はいの数\/人数\)」がない/.test(r.stderr), r.stderr);
  r = bad('cases/結合/テストケースの場所.txt', () => '/ない/テストケース-結合.md\n');
  check('場所のファイルが指す元の md を読めないと終了コード 2', r.status === 2 && /読めない: \/ない\/テストケース-結合\.md/.test(r.stderr), r.stderr);
  // 結果のファイルから TC-114 の行を消し、行の ID の食い違いを起こすため。
  r = bad(s.md, (t) => t.replace(/\| TC-114 \|[^\n]*\n/, ''));
  check('結果のファイルの行の ID が元の md と違うと終了コード 2', r.status === 2 && /行の ID が/.test(r.stderr), r.stderr);
  r = bad('cases/結合/記録.md', (t) => t.replaceAll('## E2E テストの作成と実行', '## 別の節'));
  check('記録に見出し「E2E テストの作成と実行」の節がないと終了コード 2', r.status === 2 && /節がない/.test(r.stderr), r.stderr);
  check('形が違う入力の中止は、理由に誤りの中身を持ち、ユーザーが次にすることに工程の場所のファイルのパスを持つ', aborts(r) && /^理由: テスト結果のレポートの HTML を書けないか、読むファイルの形が違う\(.*節がない/m.test(r.stderr) && r.stderr.includes(path.join(fs.realpathSync(s.e2e), 'cases', '結合', 'テストケースの場所.txt')), r.stderr);
  check('終了コード 2 のときは書かない', !fs.existsSync(path.join(s.e2e, s.report)), '書いた');
  // 元の md が字のまま書いたパスワード(secrets/users.env の利用者のパスワード)と利用者の ID は、確かめること、期待結果、実際の結果、提案の元の文の
  // どこにあっても、レポートに書かず「<パスワードの字>」に伏せる。secrets/ のファイルを読めないときは終了コード 2 で書かない。
  const PW = 'Sentinel-PW-9f3a';
  const UID = 'librarian-login-7';
  fs.mkdirSync(path.join(s.e2e, 'secrets'), { recursive: true });
  fs.writeFileSync(path.join(s.e2e, 'secrets/users.env'), `# テストケースが字のまま書いたパスワード\nE2E_USER_LIBRARIAN_ID=${UID}\nE2E_USER_LIBRARIAN_ROLE=司書\nE2E_USER_LIBRARIAN_PASSWORD="${PW}"\n`);
  const srcMd = fs.readFileSync(path.join(s.e2e, 'cases/結合/テストケースの場所.txt'), 'utf8').split('\n')[0].trim();
  const keep = [srcMd, path.join(s.e2e, s.md), path.join(s.e2e, 'cases/結合/突き合わせ.md')].map((p) => [p, fs.readFileSync(p, 'utf8')]);
  const inject = (p, f) => fs.writeFileSync(p, f(fs.readFileSync(p, 'utf8')));
  // TC-104 の行の期待結果の頭「1. 」に、パスワードを書いた文を入れるため。
  inject(srcMd, (t) => t.replace(/(\| TC-104 \|[^\n]*?)\| 1\. /, `$1| 1. パスワード「${PW}」で入る。 `));
  inject(path.join(s.e2e, s.md), (t) => t.replace('行に何も出ない。', `行に何も出ない(${PW}、${UID})。`));
  inject(path.join(s.e2e, 'cases/結合/突き合わせ.md'), (t) => t.replace('データ: 借りている図書が 4 冊。', `データ: 借りている図書が 4 冊。合言葉 ${PW}。`));
  r = run(s.e2e, '結合', s.md);
  const pwHtml = path.join(s.e2e, s.report);
  const body = fs.existsSync(pwHtml) ? fs.readFileSync(pwHtml, 'utf8') : '';
  check('secrets/ のパスワードと ID は、レポートのどこにも書かず「<パスワードの字>」に伏せる', r.status === 0 && body.includes('&lt;パスワードの字&gt;') && !body.includes(PW) && !body.includes(UID) && !r.stdout.includes(PW), `終了コード ${r.status}: ${r.stdout.replaceAll(PW, '<見張りの値>')}`);
  fs.rmSync(pwHtml, { force: true });
  fs.rmSync(path.join(s.e2e, 'secrets/users.env'));
  // 同じ名前のフォルダを作り、ファイルとして読めない形を起こすため。
  fs.mkdirSync(path.join(s.e2e, 'secrets/users.env'));
  r = run(s.e2e, '結合', s.md);
  check('secrets/users.env を読めないときは終了コード 2 で書かない', r.status === 2 && r.stderr.includes('secrets/users.env を読めない(EISDIR)') && !fs.existsSync(pwHtml), r.stderr);
  fs.rmSync(path.join(s.e2e, 'secrets'), { recursive: true });
  for (const [p, t] of keep) fs.writeFileSync(p, t);
  // 「A か B」の行の落ちた役割(結果のファイルの実際の結果の頭)を、レポートの不合格の行のアプリの動作に出す。例 1 は 1 つの役割、例 2 は 2 つの役割。
  check('貸し出し: 落ちた役割を、レポートのアプリの動作に出す', (roleCheck[0] ?? '').includes('落ちた役割: 司書。行に何も出ない。') && (roleCheck[0] ?? '').includes('落ちた役割: 利用者、館長。一覧に残る。'), '落ちた役割がない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
