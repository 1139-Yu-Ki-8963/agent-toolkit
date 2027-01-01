#!/usr/bin/env node
// 目的: 崩れのレポート(HTMLを作る.mjs と assets/崩れのレポート.json)のテスト。左の目次と右の 1 つの画面、まとめの画面の並び、観点ごとの結果の語、直すところ 1 件の並びと送り、写真をまとめの 1 組と直すところの 1 組だけ埋め込むこと、値によらない崩れの名前、決めた色(skill-output.css の値)、文字の参照、外の URL を読まないこと、形の誤りでの失敗を確かめ、ツールのフォルダがあるときは、Chromium で幅 320px のはみ出しとページのエラーと送りを確かめる。
// 引数: [<ツールのフォルダ>](node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node render-report.test.js [<ツールのフォルダ>](終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const スキル = require('../../../共通/scripts/スキル.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const M = require('../measure-breaks.js');

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const DEF = path.join(__dirname, '..', '..', 'assets', '崩れのレポート.json');
// playwright と Chromium の置き場を、呼び出す側が変えられるようにするため。
const TOOLS = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '.tools'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const IMG = 'data:image/png;base64,' + PNG.toString('base64');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'render-report-test-'));
let failed = 0;
async function t(name, fn) { try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const run = ([r, p, out], cwd = tmp, def = DEF) => spawnSync(process.execPath, [SCRIPT, def, r, out, 'photos=' + p, '--yes'], { cwd, encoding: 'utf8' });
// レポートの中身と写真の一覧を置いて流し、書いた HTML を返す。失敗は、標準エラーを誤りの文にする。
const render = (d, p) => { fs.writeFileSync(path.join(tmp, 'x.json'), JSON.stringify(d)); fs.writeFileSync(path.join(tmp, 'xp.json'), JSON.stringify(p)); const r = run(['x.json', 'xp.json', 'x.html']); if (r.status !== 0) throw new Error(r.stderr); return fs.readFileSync(path.join(tmp, 'x.html'), 'utf8'); };
const fix = (no, weight, viewpoint, title) => ({ no, weight, kind: '切れる', viewpoint, viewpointLabel: viewpoint === '画面の条件' ? '値によらない崩れ' : viewpoint, place: 'div.a', conditions: ['ふだんの幅', '暗い配色'], states: ['点検用のデータ'], values: viewpoint === '画面の条件' ? [] : [{ item: 'name', label: '<長い名前>' }], photo: { condition: 'normal', state: 'worst', conditionLabel: 'ふだんの幅', stateLabel: '点検用のデータ', frames: [[0]] }, title, expected: '全文が出る。', actual: '後ろが切れる。', frameLabel: '会社名', fix: '直すところ 1 と同じ。', where: [{ file: '一覧.html', line: 12, text: '会社名の span' }] });
// 5 つの結果の語と、数を付けない対象外をすべて試すため。
const results = { 日付と金額: { kind: '対象外', n: 0 }, 長い文字: { kind: '直す', n: 2 }, 短い文字: { kind: '問題なし', n: 0 }, 値がない: { kind: '決める', n: 1 }, 大きな数: { kind: '対象外', n: 1 }, '1 件': { kind: '別の観点に記載', n: 1 }, 画面の条件: { kind: '直す', n: 1 } };
const report = () => ({
  name: '会員の一覧', target: '見本/一覧.html', targetLabel: 'ページのパス', scope: 'main', conclusion: '直すところが 3 件見つかりました。入れた値で起きる崩れが 2 件、値によらず画面の作りで起きる崩れが 1 件です。決めてほしいことは 1 件、問題がなかった値は 4 件です。',
  // 標準出力とまとめの画面の数を試すため。
  counts: { fixes: 3, byValue: 2, byLayout: 1, decisions: 1, okValues: 4 }, data: { worstRows: 7, stopRows: 3 },
  conditions: M.CONDITIONS.map((c, i) => ({ id: c.id, label: c.label, fixes: i })),
  viewpoints: M.VIEWPOINTS.map(v => ({ id: v.id, label: v.label, question: v.question, result: results[v.id] || { kind: '問題なし', n: 0 }, answer: v.ok, values: v.id === '大きな数' ? [] : [{ item: 'name', label: '乙' }], rejected: v.id === '大きな数' ? [{ item: 'price', label: '99999999999999', reason: 'DB に入らない値(範囲の外)' }] : [], fixes: [], decisions: [] })),
  // 重さの順の並べ替えと、値によらない崩れを試すため。
  fixes: [fix(1, '読みにくい', '長い文字', '名前が行の外に出て読みにくい'), fix(2, '使う人が困る', '長い文字', '名前が切れて見分けられない'), fix(3, '気になる', '画面の条件', '一覧の下に線が残る')],
  decisions: [{ no: 1, weight: '決める', kind: '値がないときの文字', viewpoint: '値がない', viewpointLabel: '値がない', conditions: ['ふだんの幅'], values: [], title: '「null」と出て迷う', expected: '出さない。', actual: '「null」と出る。', candidates: '省く、「—」', recommend: '省く。目立たせないため。' }],
});
// テストごとに新しい写真の一覧を作るため。
const photos = () => ({ overview: { sample: 's.png', worst: 'w.png' }, fixes: Object.fromEntries([1, 2, 3].map(n => [n, { sample: { full: 'sf.png', crop: 's.png' }, worst: { full: 'wf.png', crop: 'w.png' } }])) });
for (const f of ['s.png', 'w.png', 'sf.png', 'wf.png']) fs.writeFileSync(path.join(tmp, f), PNG);
fs.writeFileSync(path.join(tmp, 'r.json'), JSON.stringify(report()));
fs.writeFileSync(path.join(tmp, 'p.json'), JSON.stringify(photos()));
const section = (html, id) => { const a = html.indexOf('<section class="view" id="' + id + '"'); return html.slice(a, html.indexOf('</section>', a)); };
// HTML の中の並びの順を確かめるため。
const order = (s, parts) => { const at = parts.map(p => s.indexOf(p)); assert.ok(at.every(n => n >= 0), parts[at.indexOf(-1)]); assert.deepStrictEqual([...at].sort((a, b) => a - b), at); };

(async () => {
  try {
    const r = run(['r.json', 'p.json', 'out.html']);
    const html = fs.existsSync(path.join(tmp, 'out.html')) ? fs.readFileSync(path.join(tmp, 'out.html'), 'utf8') : '';
    await t('終了コード 0 で、書いた HTML のパスと 3 つの数を標準出力に出す', () => { assert.strictEqual(r.status, 0, r.stderr); assert.strictEqual(r.stdout, '書いた: out.html(直すところ 3 件、決めてほしいこと 1 件、問題がなかった値 4 件)\n'); });
    await t('目次は、まとめ、観点ごとの 12 の観点と結果、そのほかの条件ごとの数を、この順に持ち、右にはまとめの画面だけを出す', () => {
      const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
      order(nav, ['>まとめ<', '<p>観点ごと</p>', ...M.VIEWPOINTS.map(v => '<span>' + v.label + '</span>'), '<p>そのほか</p>', '>条件ごとの数<']);
      // 開いたときに、まとめの画面だけを出すことを確かめるため。
      assert.strictEqual((html.match(/<section class="view" id="[^"]+">/g) || []).length, 1);
      // ほかの画面を隠して持つことを確かめるため。
      assert.strictEqual((html.match(/<section class="view" id="[^"]+" hidden>/g) || []).length, 13);
    });
    await t('目次と表の結果は、観点ごとに「直す N」「決める N」「問題なし」「対象外 N」「別の観点に記載 N」の 1 つだけ', () => {
      const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
      for (const s of ['r-out">対象外</span>', 'r-fix">直す 2', 'r-ok">問題なし', 'r-decide">決める 1', 'r-out">対象外 1', 'r-out">別の観点に記載 1']) assert.ok(nav.includes(s), s);
      assert.strictEqual((nav.match(/class="r r-/g) || []).length, 12);
    });
    await t('まとめの画面は、3 つの数を持つ結論の文、点検した画面、直すところの一覧、点検の観点と結果、この点検でしたことを、この順に持つ', () => {
      const s = section(html, 'summary');
      order(s, ['<p class="lead">直すところが 3 件', '<h3>点検した画面', '<h3>直すところの一覧', '<h3>点検の観点と結果', '<h3>この点検でしたこと']);
      assert.ok(!s.includes('class="stat'), '同じ件数を箱でくり返さない');
    });
    await t('目次の見出しは「<画面の名前> の崩れのレポート」とし、点検した画面は、画面の名前と、URL かページのパスの 2 行を持つ', () => {
      assert.ok(html.includes('<nav aria-label="目次"><h1>会員の一覧 の崩れのレポート</h1>'));
      const s = section(html, 'summary');
      assert.ok(s.includes('<dt>画面の名前</dt><dd>会員の一覧</dd><dt>条件</dt>'));
      assert.ok(/<details class="more"><summary>詳しい記録<\/summary><dl><dt>ページのパス<\/dt><dd class="mono">見本\/一覧.html<\/dd><dt>点検した範囲<\/dt>/.test(s), 'ページのパスと点検した範囲は、詳しい記録の中');
      const d = report(); d.target = 'http://localhost:8001/master/fields'; d.targetLabel = 'URL';
      assert.ok(render(d, photos()).includes('<dt>URL</dt><dd class="mono">http://localhost:8001/master/fields</dd>'));
      const old = report(); delete old.name; delete old.targetLabel;
      const h = render(old, photos());
      assert.ok(h.includes('<h1>見本/一覧.html の崩れのレポート</h1>') && !h.includes('<dt>場所</dt>'));
    });
    await t('点検した画面は、adjusted が空でない配列のときだけ「合わせたところ」と 1 行ずつを出し、ないときと空のときは出さない', () => {
      const a = report(); a.adjusted = ['絞り込みを 3 回やり直した', '子の表の name に <印> を入れた'];
      const s = section(render(a, photos()), 'summary');
      assert.ok(s.includes('<dt>条件</dt><dd>' + M.CONDITIONS.map(c => c.label).join('、') + '</dd><dt>合わせたところ</dt><dd><ul style="margin:0;padding-left:var(--so-space-lg)"><li>絞り込みを 3 回やり直した</li><li>子の表の name に &lt;印&gt; を入れた</li></ul></dd></dl>'));
      assert.ok(!section(html, 'summary').includes('合わせたところ'));
      const e = report(); e.adjusted = [];
      assert.ok(!render(e, photos()).includes('合わせたところ'));
    });
    await t('直すところの一覧は、番号、困り方、起きることと困ること、出る条件、観点を持ち、重さの順に並び、行を押すと開く', () => {
      const s = section(html, 'summary');
      order(s, ['<th>番号</th><th>困り方</th><th>起きることと困ること</th><th>出る条件</th><th>観点</th>', 'data-fix="2"', 'data-fix="1"', 'data-fix="3"']);
      assert.ok(s.includes('<td>ふだんの幅、暗い配色</td><td>長い文字</td>'));
    });
    await t('点検の観点と結果は、観点、問い、答え、結果を持つ', () => assert.ok(section(html, 'summary').includes('<th>観点</th><th>問い</th><th>答え</th><th>結果</th>')));
    await t('観点の画面は、上に問い、答え、入れた値を出し、DB に入らない値を添え、観点「画面の条件」を「値によらない崩れ」と出す', () => {
      const s = section(html, 'vp1');
      order(s, ['<h2>長い文字</h2>', '<dt>問い</dt><dd>長い値で', '<dt>答え</dt>', '<dt>入れた値</dt>', '乙(name)']);
      assert.ok(section(html, 'vp7').includes('99999999999999(price)、DB に入らない値(範囲の外)'));
      assert.ok(section(html, 'vp12').includes('<h2>値によらない崩れ</h2>') && section(html, 'vp12').includes('<p>なし(値によらない)</p>'));
    });
    await t('直すところは、「前へ」「次へ」と通し番号のボタンで 1 件ずつ送る', () => order(section(html, 'vp1'), ['<button class="prev" type="button">前へ</button>', 'data-no="1">1</button>', 'data-no="2">2</button>', '<button class="next" type="button">次へ</button>']));
    await t('直すところ 1 件は、番号と重さの印、題、本来の表示と実際の表示、入れた値(項目)、写真(左がふだんのデータ、右が点検用のデータ)、全体を見るボタン、赤い枠が囲んでいるところ、直し方、直す場所の順に並ぶ', () => {
      const s = section(html, 'vp1'), card = s.slice(s.indexOf('data-no="2"><div'));
      order(card, ['直すところ 2</h4>', 'tag w1">使う人が困る', '<h3>名前が切れて', '本来の表示', '実際の表示', '入れた値(項目)</dt><dd>&lt;長い名前&gt;(name)', 'd-sample">ふだんのデータ', 'd-worst">点検用のデータ', '画面の全体を見る', '赤い枠が囲んでいるところ', '<dt>直し方</dt>', '<dt>直す場所</dt>']);
      assert.ok(card.includes('<button class="ref" data-fix="1">直すところ 1</button>'));
    });
    await t('ページ送りは、2 件以上の観点だけに出し、上に件数と通し番号、ボタンは観点の中の順番で aria-label に通し番号、横に「i / N 件目」を出し、1 件の観点にはボタンを出さない', () => {
      const s = section(html, 'vp1');
      order(s, ['この観点の直すところは 2 件です(まとめの一覧の 1、2 番)。1 件ずつ出します。', 'class="prev"', 'aria-label="直すところ 1" data-no="1">1</button>', 'aria-label="直すところ 2" data-no="2">2</button>', 'class="next"', '<span class="pos">1 / 2 件目</span>']);
      const one = section(html, 'vp12');
      assert.ok(!one.includes('class="pager"') && !one.includes('この観点の直すところは') && !one.includes('class="prev"') && one.includes('data-no="3"'));
      // 通し番号が、観点の中の順番と別になる場合を作るため。
      const a = report(); a.fixes[0].no = 5; a.fixes[0].photo.frames = [[0]]; const p = photos(); p.fixes[5] = p.fixes[1]; delete p.fixes[1];
      fs.writeFileSync(path.join(tmp, 'n.json'), JSON.stringify(a)); fs.writeFileSync(path.join(tmp, 'np.json'), JSON.stringify(p));
      assert.strictEqual(run(['n.json', 'np.json', 'n.html']).status, 0);
      const n = section(fs.readFileSync(path.join(tmp, 'n.html'), 'utf8'), 'vp1');
      assert.ok(n.includes('(まとめの一覧の 5、2 番)') && n.includes('aria-label="直すところ 5" data-no="5">1</button>') && n.includes('aria-label="直すところ 2" data-no="2">2</button>'));
    });
    await t('点検用のデータの写真の札は状態の名前、写真の説明は条件だけにする', () => {
      const a = report(); a.fixes[1].photo.stateLabel = '0 件'; fs.writeFileSync(path.join(tmp, 'st.json'), JSON.stringify(a));
      assert.strictEqual(run(['st.json', 'p.json', 'st.html']).status, 0);
      const h = fs.readFileSync(path.join(tmp, 'st.html'), 'utf8');
      assert.ok(h.includes('<span class="tag so-tag d-worst">0 件</span>ふだんの幅</figcaption>') && h.includes('<span class="tag so-tag d-worst">点検用のデータ</span>ふだんの幅</figcaption>') && !h.includes('ふだんの幅、点検用のデータ'));
    });
    await t('赤い枠がないときは、frameLabel が空でも、画面の全体のときは「赤い枠なし(画面の全体)」、描けなかったときは「赤い枠なし(隠れて写らない部分)」と出し、描いた枠の数が 1 以上なら frameLabel を出す', () => {
      const a = report(); a.fixes[0].photo.frames = []; a.fixes[0].frameLabel = ''; a.fixes[1].frameLabel = ''; a.fixes[2].frameLabel = '一覧の下';
      // 描けなかった場合と、描いた場合を作るため。
      const p = photos(); p.fixes[2].frames = 0; p.fixes[3].frames = 1;
      fs.writeFileSync(path.join(tmp, 'f.json'), JSON.stringify(a)); fs.writeFileSync(path.join(tmp, 'fp.json'), JSON.stringify(p));
      assert.strictEqual(run(['f.json', 'fp.json', 'f.html']).status, 0);
      const h = fs.readFileSync(path.join(tmp, 'f.html'), 'utf8');
      assert.ok(h.includes('<dt>赤い枠が囲んでいるところ</dt><dd>赤い枠なし(画面の全体)</dd>'));
      assert.ok(h.includes('<dt>赤い枠が囲んでいるところ</dt><dd>赤い枠なし(隠れて写らない部分)</dd>'));
      assert.ok(h.includes('<dt>赤い枠が囲んでいるところ</dt><dd>一覧の下</dd>'));
      const b = report(); b.fixes[1].frameLabel = ''; assert.throws(() => render(b, photos()), /直すところ 2 の文の欄/);
    });
    await t('画面写真は、まとめの 1 組と、直すところの 1 組ずつだけを埋め込み、直すところのない観点には貼らない', () => {
      assert.strictEqual(section(html, 'summary').split('src="' + IMG + '"').length - 1, 2);
      // ほかの場所に写真を貼っていないことを確かめるため。
      assert.strictEqual(html.split('<img ').length - 1, 2 + 3 * 2);
      for (const id of ['vp2', 'vp6', 'vp7', 'conds']) assert.ok(!section(html, id).includes('<img'), id);
      assert.ok(html.includes('data-full="' + IMG + '"'));
    });
    await t('入れた値が付かない直すところで、同じ行に入れた値を「同じ行に入れた値:」として出す', () => {
      const a = report(); a.fixes[0].values = [{ item: '名前', label: '乙', sameRow: true }]; fs.writeFileSync(path.join(tmp, 's.json'), JSON.stringify(a));
      assert.strictEqual(run(['s.json', 'p.json', 's.html']).status, 0);
      assert.ok(fs.readFileSync(path.join(tmp, 's.html'), 'utf8').includes('<dt>入れた値(項目)</dt><dd>同じ行に入れた値: 乙(名前)</dd>'));
    });
    await t('この点検でしたことは、観点ごとに決まった値と書き、止まる項目がないときは処理が止まる値の組を書かない', () => {
      assert.ok(section(html, 'summary').includes('観点ごとに決まった値を入れた 7 行のデータです。このほかに、0 件、1 件、1,000 件と、値がない行 3 行の処理が止まる値の組'));
      const a = report(); a.data.stopRows = 0; fs.writeFileSync(path.join(tmp, 'z.json'), JSON.stringify(a));
      assert.strictEqual(run(['z.json', 'p.json', 'z.html']).status, 0);
      const z = fs.readFileSync(path.join(tmp, 'z.html'), 'utf8'); assert.ok(z.includes('0 件、1 件、1,000 件の組を入れ') && !z.includes('処理が止まる値の組'));
    });
    await t('この点検でしたことは、作れなかった状態を組から外して「作れないので測っていません」と書き、1,000 件の状態の上限を、画面に出た件数を書かずに書く。目次と表の「一部だけ点検」は数を付けない', () => {
      // 入れた 1000 件のすべては画面に出ない、一部だけ点検の場合を作るため。
      const a = report(); Object.assign(a.data, { made: ['1,000 件'], unmade: ['0 件', '1 件'], limit: { state: '1,000 件', reason: M.LIMIT_REASON, inserted: 1000 } });
      // 入れた 1000 件のすべては画面に出ない、一部だけ点検の場合を作るため。
      a.viewpoints.find(v => v.id === '1,000 件').result = { kind: '一部だけ点検', n: 0 };
      fs.writeFileSync(path.join(tmp, 'u.json'), JSON.stringify(a));
      assert.strictEqual(run(['u.json', 'p.json', 'u.html']).status, 0);
      const s = section(fs.readFileSync(path.join(tmp, 'u.html'), 'utf8'), 'summary');
      assert.ok(s.includes('このほかに、1,000 件と、値がない行 3 行の処理が止まる値の組を入れ、5 つの条件で、画面の要素ごとの位置と大きさを測りました。0 件と 1 件の状態は、作れないので測っていません(理由は、その観点の答えに書きました)。1,000 件の組は、画面が一度に出す数に上限がある(ページ分けか API の上限)ため、画面に出た行を測りました。'), s);
      assert.ok(s.includes('<td class="r-out">一部だけ点検</td>'));
    });
    await t('ふだんの状態からある見た目は、下書きの baseline が空でないときだけ、直すところの一覧の次に、起きること、出たところ(画面の文字と場所)、出る条件の表で出す', () => {
      assert.ok(!html.includes('ふだんの状態からある見た目'));
      const a = report(); a.baseline = [{ kind: '重なる', place: 'body > button.fab', conditions: ['ふだんの幅', '暗い配色'], texts: ['DEV'] }, { kind: '枠の外に出る', place: 'div.sheet', conditions: ['ふだんの幅'], texts: [] }];
      fs.writeFileSync(path.join(tmp, 'b.json'), JSON.stringify(a));
      assert.strictEqual(run(['b.json', 'p.json', 'b.html']).status, 0);
      const s = section(fs.readFileSync(path.join(tmp, 'b.html'), 'utf8'), 'summary');
      order(s, ['<h3>直すところの一覧</h3>', '<h3>ふだんの状態からある見た目</h3>', '<h3>点検の観点と結果</h3>']);
      assert.ok(s.includes('<tr><td>重なる</td><td>「DEV」(body &gt; button.fab)</td><td>ふだんの幅、暗い配色</td></tr><tr><td>枠の外に出る</td><td>div.sheet</td><td>ふだんの幅</td></tr>'), s);
    });
    await t('条件ごとの数の画面は、5 つの条件の言葉と直すところの数を持ち、ブラウザの拡大の条件を持たない', () => { assert.strictEqual(M.CONDITIONS.length, 5); order(section(html, 'conds'), M.CONDITIONS.map(c => c.label)); assert.ok(!section(html, 'conds').includes('ブラウザの拡大')); });
    await t('直す場所は「ファイル:行(文)」を読点で並べ、文が空なら「ファイル:行」だけを出す', () => {
      assert.ok(html.includes('<dd class="mono">一覧.html:12(会社名の span)</dd>'));
      const a = report(); a.fixes[0].where = [{ file: 'a.html', line: 3, text: '' }, { file: 'b.css', line: 8, text: 'x' }];
      assert.ok(render(a, photos()).includes('<dd class="mono">a.html:3、b.css:8(x)</dd>'));
    });
    await t('この点検でしたことの条件の数は、レポートの条件の数と同じにする', () => assert.ok(section(html, 'summary').includes('の組を入れ、5 つの条件で、')));
    await t('置き換え前の出力と 1 字も違わない(見本の入力 2 通りを、置き換え前の render-report.js の出力の保存と比べる)', () => {
      const D = path.join(__dirname, '.fixtures', 'render-report-sample');
      for (const [r, p, g] of [['report.json', 'photos.json', 'golden.html'], ['report-edge.json', 'photos-edge.json', 'golden-edge.html']]) {
        const out = path.join(tmp, g);
        const x = run([r, p, out], D);
        assert.strictEqual(x.status, 0, x.stderr);
        assert.ok(fs.readFileSync(out, 'utf8') === fs.readFileSync(path.join(D, g), 'utf8'), g);
      }
    });
    await t('雛形のファイルがないと終了コード 2 で止まり、決まりは HTML の文字列を持たない', () => {
      const bad = path.join(tmp, 'bad'); fs.mkdirSync(bad); fs.copyFileSync(DEF, path.join(bad, 'def.json'));
      // 定義の SQL の道は定義の場所からなので、置き場を 1 段そろえる。
      const d = JSON.parse(fs.readFileSync(DEF, 'utf8')); d.SQL = path.join(path.dirname(DEF), d.SQL); fs.writeFileSync(path.join(bad, 'def.json'), JSON.stringify(d));
      const x = run(['r.json', 'p.json', 'bad.html'], tmp, path.join(bad, 'def.json'));
      assert.strictEqual(x.status, 2); assert.match(x.stderr, /^失敗: .*report\.html を読めない/); assert.ok(!fs.existsSync(path.join(tmp, 'bad.html')));
      // 文の中の「直すところ N」は押せる参照にし、「決めてほしいこと N」は参照にしない。
      const a = report(); a.viewpoints[0].answer = 'a直すところ 2とb決めてほしいこと 3';
      assert.ok(render(a, photos()).includes('a<button class="ref" data-fix="2">直すところ 2</button>とb決めてほしいこと 3'));
      // HTML を雛形に置き、決まりの文字列にタグを書かせないため。
      assert.ok(!/['"`]<\/?[a-z!]/i.test(スキル.readSql(path.join(__dirname, '..', '決まり/まとめ.sql/render-report.sql')).split('\n').filter(l => !l.startsWith('--')).join('\n')));
    });
    await t('決めた色(skill-output.css の値)を使う', () => {
      for (const c of ['#eef0f3', '#1f2328', '#9aa1ab', '#1f4e8c', '#e8eef7', '#b42318', '#fdecea', '#8a5300', '#fff4e0', '#166c2f', '#e6f4ea', '#5b6470', '#f0f2f5', '#ffffff']) assert.ok(html.includes(c), c);
    });
    // 読む人が明るい表示と暗い表示を選べるように、切り替えの JS(skill-output-theme.js の写し)が <head> の中にあることを確かめるため。
    await t('明るい表示と暗い表示の切り替えの JS を、<head> の中に持つ', () => {
      const head = html.slice(0, html.indexOf('</head>'));
      assert.ok(/<script>\/\* skill-output-theme\.js ここから \*\/\n[\s\S]*so-theme-toggle[\s\S]*\/\* skill-output-theme\.js ここまで \*\/<\/script>/.test(head));
    });
    // 値をタグとして読ませず、外のファイルと書体を読まない 1 ファイルの HTML であることを確かめるため。
    await t('値の中の < と > を文字の参照にし、外の URL と外の書体を読まない', () => { assert.ok(html.includes('&lt;長い名前&gt;') && !html.includes('<長い名前>')); assert.ok(!/(src|href)="https?:/.test(html) && !/@import|@font-face|url\(/.test(html)); });
    await t('文の欄が空の直すところ、写真のない直すところ、12 でない観点は、形の誤りとする', () => {
      const a = report(); a.fixes[0].where = []; assert.throws(() => render(a, photos()), /直すところ 1 の文の欄/);
      const w = report(); w.fixes[0].where = '一覧.html:12'; assert.throws(() => render(w, photos()), /直すところ 1 の文の欄/);
      // 写真のない直すところを受け付けないことを確かめるため。
      const p = photos(); delete p.fixes[2]; assert.throws(() => render(report(), p), /直すところ 2 の写真/);
      const b = report(); b.viewpoints.pop(); assert.throws(() => render(b, photos()), /12 の観点/);
    });
    await t('読めない画面写真と引数の数の誤りは、終了コード 2 で止まる', () => {
      const p = photos(); p.overview.sample = 'ない.png'; fs.writeFileSync(path.join(tmp, 'lost.json'), JSON.stringify(p));
      // 読めない写真のパスを、誤りの理由に出すことを確かめるため。
      const a = run(['r.json', 'lost.json', 'x.html']); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^失敗: .*ない\.png/);
      // 引数の数の誤りを、終了コード 2 で伝えることを確かめるため。
      const b = spawnSync(process.execPath, [SCRIPT, DEF, 'r.json'], { cwd: tmp, encoding: 'utf8' }); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^理由: 引数が/);
    });

    if (!M.hasTool(TOOLS, 'chromium')) { process.stdout.write('不合格: 実際の Chromium での確かめ(' + TOOLS + ' に playwright と chromium がない)\n'); failed++; process.exitCode = 1; return; }
    const { chromium } = require(path.join(TOOLS, 'node_modules', 'playwright'));
    const browser = await chromium.launch();
    try {
      await t('幅 320px でも横にはみ出さず、壊れた画像とページのエラーがなく、目次と前へ次へと全体を見るボタンが動く', async () => {
        // スマホの狭い幅で確かめるため。
        const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto('file://' + path.join(tmp, 'out.html'));
        for (const id of ['summary', ...M.VIEWPOINTS.map((v, i) => 'vp' + (i + 1)), 'conds']) {
          await page.click('nav button[data-view="' + id + '"]');
          assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, id);
          assert.strictEqual(await page.evaluate(() => document.querySelector('.view:not([hidden])').id), id);
          assert.strictEqual(await page.evaluate(() => [...document.querySelectorAll('.view:not([hidden]) img')].filter(i => !i.complete || i.naturalWidth === 0).length), 0, id);
        }
        await page.click('nav button[data-view="summary"]');
        await page.click('tr[data-fix="2"]');
        assert.strictEqual(await page.evaluate(() => document.querySelector('.view:not([hidden]) .fix:not([hidden])').dataset.no), '2');
        await page.click('.view:not([hidden]) .prev');
        assert.strictEqual(await page.evaluate(() => document.querySelector('.view:not([hidden]) .fix:not([hidden])').dataset.no), '1');
        await page.click('.view:not([hidden]) .fix:not([hidden]) .whole');
        assert.ok(await page.evaluate(() => { const i = document.querySelector('.view:not([hidden]) .fix:not([hidden]) img'); return i.src === i.dataset.full; }));
        assert.deepStrictEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  process.exit(failed ? 1 : 0);
})();
