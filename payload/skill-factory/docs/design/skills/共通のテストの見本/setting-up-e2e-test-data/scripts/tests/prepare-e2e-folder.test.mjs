#!/usr/bin/env node
// 目的: prepare-e2e-workspace.mjs の prepareFolder が、work/.e2e/ を作り、git の除外にない行だけを追加し、前の突き合わせの写しを 1 回だけ作り、--only で書く先を 1 つに絞ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-e2e-workspace.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import { casesFromTable } from './fixtures-json.mjs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(here, '..', '決まり/e2eを動かす.json');
const checker = [path.join(here, '..', '../../共通/scripts/shared/e2eを動かす.mjs'), path.join(here, '..', '決まり/e2eを動かす.json'), 'check'];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'prepare-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (...a) => spawnSync(process.execPath, [script, table, 'prepare-e2e-folder', ...a], { encoding: 'utf8' });
// 突き合わせがないときの前の写しは、行と提案が 0 件の突き合わせの JSON とする
const head = (stage) => `${JSON.stringify({ 工程: stage, 行: [], テストケースの修正の提案: [] }, null, 2)}\n`;
try {
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  const ex = path.join(app, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(ex), { recursive: true });
  fs.writeFileSync(ex, '# 元の行\ne2e/work/');
  let r = run(app, '結合');
  const text = fs.readFileSync(ex, 'utf8');
  check('1 回目は終了コード 0', r.status === 0);
  check('元の行を残す', text.startsWith('# 元の行\ne2e/work/\n'));
  // ない 4 行だけを追加し、git の除外の e2e/ の行が、並びの順によらずに 5 行になることを確かめるため
  check('ない 4 行を追加し、git の除外の行が 5 行になる', /追加した行の数: 4/.test(r.stdout) && text.split('\n').filter((l) => l.startsWith('e2e/')).sort().join(',') === ['e2e/.config/', 'e2e/.npm-cache/', 'e2e/node_modules', 'e2e/secrets/', 'e2e/work/'].join(','));
  check('e2e/work/.e2e/ を作り、写しのフォルダ e2e/テストケース/ を作らない', fs.existsSync(path.join(app, 'e2e', 'work', '.e2e')) && !fs.existsSync(path.join(app, 'e2e', 'テストケース')));
  check('secrets/ と work/ の下のファイルが git の除外に入る', ['e2e/secrets/users.env', 'e2e/work/results/x/report.json'].every((p) => spawnSync('git', ['-C', app, 'check-ignore', '-q', p]).status === 0));
  const prev = path.join(app, 'e2e', 'work', '.e2e', '突き合わせ-結合.前.json');
  // 突き合わせがないときの前の写しの作り方を、出力の字で確かめるため
  check('突き合わせがないときは、行と提案が 0 件の JSON の前の写しを作る', fs.readFileSync(prev, 'utf8') === head('結合') && /行と提案が 0 件の JSON で作った/.test(r.stdout));
  // 環境に既に入っている e2e を使うときは、e2e/node_modules を環境の node_modules へのリンクにする。末尾に / のない行 e2e/node_modules は、フォルダもリンクも git の除外に入れる。
  fs.mkdirSync(path.join(app, 'e2e', 'node_modules', 'e2e'), { recursive: true });
  check('フォルダの e2e/node_modules が git の除外に入る', spawnSync('git', ['-C', app, 'check-ignore', '-q', 'e2e/node_modules/e2e']).status === 0);
  fs.rmSync(path.join(app, 'e2e', 'node_modules'), { recursive: true });
  fs.symlinkSync(tmp, path.join(app, 'e2e', 'node_modules'));
  check('e2e/node_modules がリンクのときも、git の除外に入る', spawnSync('git', ['-C', app, 'check-ignore', '-q', 'e2e/node_modules']).status === 0);
  fs.unlinkSync(path.join(app, 'e2e', 'node_modules'));
  r = run(app, '結合');
  // 2 回目の呼び出しが、行を追加しないことを確かめるため
  check('2 回目は追加しない', r.status === 0 && /追加した行の数: 0/.test(r.stdout) && fs.readFileSync(ex, 'utf8') === text);
  // 実行の前後でフォルダの中身を比べるために、名前を並べ替えて 1 つの字にする
  const prevBefore = fs.readdirSync(path.join(app, 'e2e', 'work', '.e2e')).sort().join('\n');
  r = run(app);
  // 工程を渡さない呼び出しで写しを作らないことを、出力の字と、work/.e2e/ のファイルの一覧で確かめるため
  check('工程を渡さないときは、前の突き合わせの写しを作らない', r.status === 0 && /作らない\(工程がない\)/.test(r.stdout) && fs.readdirSync(path.join(app, 'e2e', 'work', '.e2e')).sort().join('\n') === prevBefore, r.stdout + r.stderr);
  // アプリのリポジトリが git のルートの下のフォルダのとき、git の除外の行は git のルートからのパスで読まれるので、秘密の値のファイルが git に載らないことを、git の答えで確かめるため
  // (フォルダの名前の [、*、空白と、先頭の # と ! は、git が記号として読む字を、字のまま読ませることを確かめるため)
  for (const [i, sub] of ['apps/shop', '#店舗 [1]*/web', '!app'].entries()) {
    const root = path.join(tmp, `nested${i}`);
    const nested = path.join(root, sub);
    fs.mkdirSync(path.join(nested, 'e2e', 'secrets'), { recursive: true });
    spawnSync('git', ['init', '-q', root]);
    for (const f of ['users.env', 'generated.env', 'メモ.txt']) fs.writeFileSync(path.join(nested, 'e2e', 'secrets', f), 'x\n');
    const w = run(nested);
    const nestedEx = path.join(root, '.git', 'info', 'exclude');
    // 下のフォルダから実行しても、追加した行の数が 5 と出ることを確かめるため
    check(`git のルートの下の ${sub} でも、行を 5 つ追加する`, w.status === 0 && /追加した行の数: 5/.test(w.stdout), w.stdout + w.stderr);
    fs.writeFileSync(path.join(nested, 'e2e', 'work', '結果.txt'), 'x\n');
    const others = spawnSync('git', ['-C', root, '-c', 'core.quotePath=false', 'ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' });
    check(`git のルートの下の ${sub} でも、e2e/secrets/ と e2e/work/ の下のファイルが git に載らない`, others.status === 0 && others.stdout === '', others.stdout + others.stderr);
    const once = fs.readFileSync(nestedEx, 'utf8');
    const again = run(nested);
    // 2 回目は、追加した行の数が 0 と出ることを確かめるため
    check(`git のルートの下の ${sub} でも、2 回目は追加しない`, /追加した行の数: 0/.test(again.stdout) && fs.readFileSync(nestedEx, 'utf8') === once, again.stdout + again.stderr);
  }
  // --compare が、何も書かずに、書く先ごとに比べた結果の 1 行を出すことを確かめるため
  const app2 = path.join(tmp, 'app2');
  fs.mkdirSync(app2);
  spawnSync('git', ['init', '-q', app2]);
  const ex2 = path.join(app2, '.git', 'info', 'exclude');
  const exBefore = fs.existsSync(ex2) ? fs.readFileSync(ex2, 'utf8') : null;
  r = run('--compare', app2, '結合');
  const prev2 = path.join(app2, 'e2e', 'work', '.e2e', '突き合わせ-結合.前.json');
  // 書く前の --compare が、e2e の置き場と前の写しを「ない」と出すことを確かめるため
  check('--compare は、書く前に「ない」と「違う」を出し、何も書かない', r.status === 0 && new RegExp(`ない: .*work.\\.e2e`).test(r.stdout) && /ない: .*突き合わせ-結合\.前\.json/.test(r.stdout) && !fs.existsSync(path.join(app2, 'e2e')) && (fs.existsSync(ex2) ? fs.readFileSync(ex2, 'utf8') : null) === exBefore, r.stdout + r.stderr);
  // --compare の出力に、追加する除外の行が出ることを確かめるため
  check('--compare は、git の除外のファイルにない行を「追加する行: 」で出す', /追加する行: e2e\/secrets\//.test(r.stdout), r.stdout);
  // 書いたあとは、「違う」「ない」の行がなく、「同じ」が 3 行であることを確かめるため
  check('書いたあとの --compare は、すべて「同じ」', run(app2, '結合').status === 0 && (() => { const c = run('--compare', app2, '結合'); return c.status === 0 && !/^(違う|ない): /m.test(c.stdout) && (c.stdout.match(/^同じ: /gm) || []).length === 3; })());
  fs.writeFileSync(prev2, '手で変えた\n');
  r = run('--compare', app2, '結合');
  // 手で変えた前の写しが「違う」と出ることを確かめるため
  check('前の写しの中身が違うときは「違う」を出し、書き換えない', /違う: .*突き合わせ-結合\.前\.json/.test(r.stdout) && fs.readFileSync(prev2, 'utf8') === '手で変えた\n', r.stdout);
  r = run('--compare', app2);
  // 前の写しの行が出ず、結果の行が 2 行であることを確かめるため
  check('--compare で工程を渡さないときは、前の写しの行を出さない', r.status === 0 && !/突き合わせ-/.test(r.stdout) && (r.stdout.match(/^(同じ|違う|ない): /gm) || []).length === 2, r.stdout);
  // --only が、書く先を 1 つだけ書き、ほかの書く先を書かないことを確かめるため(作業のフォルダを書く step の prepare-e2e-workspace.mjs は、書く先ごとに 1 件ずつ回す)
  const app3 = path.join(tmp, 'app3');
  fs.mkdirSync(app3);
  spawnSync('git', ['init', '-q', app3]);
  const ex3 = path.join(app3, '.git', 'info', 'exclude');
  const ex3Before = fs.existsSync(ex3) ? fs.readFileSync(ex3, 'utf8') : null;
  const prev3 = path.join(app3, 'e2e', 'work', '.e2e', '突き合わせ-結合.前.json');
  r = run('--only', 'work', app3, '結合');
  check('--only work は、work/.e2e/ だけを作り、git の除外のファイルと前の写しを書かない', r.status === 0 && fs.existsSync(path.join(app3, 'e2e', 'work', '.e2e')) && !fs.existsSync(prev3) && (fs.existsSync(ex3) ? fs.readFileSync(ex3, 'utf8') : null) === ex3Before, r.stdout + r.stderr);
  r = run('--only', 'exclude', app3, '結合');
  // 出力の追加した行の数が 5 で、前の写しができないことを確かめるため
  check('--only exclude は、git の除外のファイルに行を追加し、前の写しを書かない', r.status === 0 && /追加した行の数: 5/.test(r.stdout) && !fs.existsSync(prev3), r.stdout + r.stderr);
  r = run('--only', 'prev', app3, '結合');
  // --only prev の出力に、除外の行の追加の知らせが出ないことを確かめるため
  check('--only prev は、前の写しだけを書き、git の除外のファイルに行を追加しない', r.status === 0 && fs.readFileSync(prev3, 'utf8') === head('結合') && !/追加した行/.test(r.stdout), r.stdout + r.stderr);
  const c3 = run('--compare', app3, '結合');
  // 3 つを書いたあとの出力で、「同じ」が 3 行であることを確かめるため
  check('--only で 3 つを書いたあとの --compare は、すべて「同じ」', c3.status === 0 && (c3.stdout.match(/^同じ: /gm) || []).length === 3, c3.stdout);
  r = run('--only', 'prev', app3);
  // 工程がないときに、呼び出しの誤りと直し方が出ることを確かめるため
  check('工程を渡さない --only prev は終了コード 2', r.status === 2 && /呼び出しの誤り: .+。直し方: /.test(r.stderr), r.stdout + r.stderr);
  r = run('--only', 'record', app3, '結合');
  // --only の値の誤りに、呼び出しの誤りと直し方が出ることを確かめるため
  check('--only の値が work、exclude、prev のどれでもないと終了コード 2', r.status === 2 && /呼び出しの誤り: .+。直し方: /.test(r.stderr), r.stdout + r.stderr);
  r = run(app, '');
  check('工程が空の字だと終了コード 2', r.status === 2);
  r = run(app, '結合', 'x');
  check('引数が多いと終了コード 2', r.status === 2);
  r = run();
  check('引数がないと終了コード 2', r.status === 2);

  // 確認の方法(レビュー 1): 前の写しを作業のフォルダを書く step で 1 回だけ取ると、skill が「する」を書いた突き合わせは、phase 8 に戻って同じ「する」のまま書き直しても、準備の検査 6 の proposals で 2 回とも落ちる。
  // 例 1(注文の一覧と詳細。前の突き合わせの承認は空)と、例 2(図書の貸し出しと返却。人が前の突き合わせに「しない」を書いた行がある)。
  const cases = [
    { stage: '結合', md: '| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: なし。 |\n', before: [{ ID: 'TC-001', 元の文: 'なし', 直す案: '注文が 1 件ある', 根拠: 'docs/設計.md:3', 承認: '未承認' }], wrong: [{ ID: 'TC-001', 元の文: 'なし', 直す案: '注文が 1 件ある', 根拠: 'docs/設計.md:3', 承認: 'する' }] },
    { stage: '単体', md: '| ID | 前提条件 |\n|---|---|\n| BK-01 | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 1 冊ある。 |\n| BK-02 | だれ: 司書。画面: 返却(/returns)。データ: なし。 |\n', before: [{ ID: 'BK-01', 元の文: '本が 1 冊ある', 直す案: '棚にある本が 1 冊ある', 根拠: 'docs/x.md:1', 承認: 'しない' }, { ID: 'BK-02', 元の文: '司書', 直す案: '分館の司書', 根拠: 'docs/x.md:2', 承認: '未承認' }], wrong: [{ ID: 'BK-01', 元の文: '本が 1 冊ある', 直す案: '棚にある本が 1 冊ある', 根拠: 'docs/x.md:1', 承認: 'しない' }, { ID: 'BK-02', 元の文: '司書', 直す案: '分館の司書', 根拠: 'docs/x.md:2', 承認: 'する' }] },
  ];
  // 突き合わせの JSON を、工程と提案の配列から作るため
  const matchJson = (stage, proposals) => `${JSON.stringify({ 工程: stage, 行: [], テストケースの修正の提案: proposals }, null, 2)}\n`;
  for (const c of cases) {
    const e2e = path.join(app, 'e2e');
    const casesPath = path.join(tmp, `元-${c.stage}.json`);
    fs.writeFileSync(casesPath, JSON.stringify(casesFromTable(`# ${c.stage}のテストケース\n\n${c.md}`)));
    const matchPath = path.join(e2e, 'cases', c.stage, '突き合わせ.json');
    fs.mkdirSync(path.dirname(matchPath), { recursive: true });
    fs.writeFileSync(matchPath, matchJson(c.stage, c.before));
    check(`${c.stage}: 前の写しは、既にある突き合わせ(cases/<工程>/突き合わせ.json)を写す`, run(app, c.stage).status === 0 && fs.readFileSync(path.join(e2e, 'work', '.e2e', `突き合わせ-${c.stage}.前.json`), 'utf8') === matchJson(c.stage, c.before));
    // 失敗の文は標準エラーに出るので、標準出力と標準エラーをつなげて見る
    const gate = () => { const g = spawnSync(process.execPath, [...checker, e2e, 'proposals', `cases/${c.stage}/突き合わせ.json`, `work/.e2e/突き合わせ-${c.stage}.前.json`, casesPath], { encoding: 'utf8' }); return { ...g, stdout: g.stdout + g.stderr }; };
    fs.writeFileSync(matchPath, matchJson(c.stage, c.wrong));
    const g1 = gate();
    fs.writeFileSync(matchPath, matchJson(c.stage, c.wrong));
    const g2 = gate();
    // 準備の検査 6 の出力が、承認の違反を持つことを確かめるため
    check(`${c.stage}: skill が「する」を書いた突き合わせは、phase 8 に戻って同じ「する」のまま書き直しても、準備の検査 6 が 2 回とも落ちる`, g1.status === 1 && g2.status === 1 && /承認が「する」で/.test(g2.stdout), g2.stdout);
  }
  // 失敗の文が、標準エラーに、何が起きたかと直し方を持つことを確かめるため
  for (const args of [[], [path.join(tmp, 'ない'), '結合']]) {
    const bad = run(...args);
    // 引数の誤りが、標準エラーに直し方を添えて出ることを確かめるため
    check(`呼び出しの誤りは標準エラーに直し方を出す(${args.length} 引数)`, bad.status === 2 && bad.stdout === '' && /呼び出しの誤り: .+。直し方: /.test(bad.stderr), bad.stdout + bad.stderr);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
