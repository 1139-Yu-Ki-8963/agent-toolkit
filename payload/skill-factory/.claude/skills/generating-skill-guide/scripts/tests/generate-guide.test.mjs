#!/usr/bin/env node
// 目的: generate-guide.mjs が、同じ入力から 1 字も違わない guide.html を作り、章と終了コードが決まりどおりかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixtureSkill } from '../make-sample.mjs';
import { e2eTree, chatRowsWithoutSample, findSampleCommand, schemaErrors } from '../generate-guide.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'generate-guide.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'generate-guide-test-'));
const run = (args, opts = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', ...opts });
let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log(`OK ${name}`); } catch (e) { failed++; console.log(`NG ${name}: ${e.message}`); }
};

try {
  const skill = writeFixtureSkill(path.join(tmp, 'a', 'summarizing-logs'));

  test('同じ入力から、作業フォルダと TMPDIR を変えても 1 字も違わない', () => {
    const t2 = path.join(tmp, 'other-tmp');
    fs.mkdirSync(t2);
    assert.equal(run([skill, path.join(tmp, 'g1.html')]).status, 0);
    assert.equal(run([skill, path.join(tmp, 'g2.html')], { cwd: tmp, env: { ...process.env, TMPDIR: t2 } }).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8'), fs.readFileSync(path.join(tmp, 'g2.html'), 'utf8'));
  });

  const chapterTitles = (html) => [...html.matchAll(/<section class="chapter"><h2>(.*?)<\/h2>/g)].map((m) => m[1]);
  const chapter = (html, n) => html.split('<section class="chapter">')[n].split('</section>')[0];

  test('7 つの章を番号の順に持ち、中身がない章は「なし」と書き、目次と折りたたみを持たない', () => {
    const html = fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8');
    assert.deepEqual(chapterTitles(html), ['1. 依頼の例', '2. 出力の例', '3. 事前に必要なもの', '4. 実行中に確認されること(最大 2 回)', '5. 読み書きする場所', '6. 処理の流れ', '7. スクリプトの一覧']);
    assert.ok(chapter(html, 1).includes('<div class="ask">このログのエラーをまとめて</div><div class="ask">app.log の警告を数えて</div>'));
    assert.ok(chapter(html, 2).includes('<p>なし</p>'));
    assert.ok(chapter(html, 3).includes('<tr><td>ログファイル</td><td>先に用意しておく</td></tr>'));
    assert.ok(chapter(html, 4).includes('<td>要約を表示するかを決める</td>') && !chapter(html, 4).includes('何を見て決めるか'));
    assert.ok(!chapter(html, 5).includes('e2e フォルダの使用箇所'), 'e2e の定義を持たないスキルには小見出しを出さない');
    assert.ok(chapter(html, 6).includes('3 つの段階、6 個の手順で動きます。'));
    assert.equal(chapter(html, 6).split('class="confirm"').length - 1, 2);
    assert.ok(chapter(html, 7).includes('<code>count-log-levels.mjs</code></td><td>ログファイルから ERROR と WARN を含む行を数える。</td><td>3-2</td>'));
    assert.ok(html.includes('<p class="skillname">skill名: <span class="so-code">summarizing-logs</span></p><h1>ログの要約</h1>'));
    assert.ok(!html.includes('<details') && !html.includes('<nav'), '折りたたみと目次を持たない');
    assert.ok(!html.includes(tmp), '一時フォルダのパスを持たない');
  });

  const fixture = (dir, edit, over) => {
    const s = writeFixtureSkill(path.join(tmp, dir, 'summarizing-logs'), over);
    const file = path.join(s, 'SKILL.md');
    fs.writeFileSync(file, edit(fs.readFileSync(file, 'utf8')));
    const r = run([s, path.join(tmp, dir + '.html')]);
    assert.equal(r.status, 0, r.stderr);
    return fs.readFileSync(path.join(tmp, dir + '.html'), 'utf8');
  };

  test('種別が [固定] でも見出しが「ユーザーに聞く」で終わる step は、章 4 の回数と行と、章 6 の印に数える', () => {
    const html = fixture('q1', () => '---\nname: summarizing-logs\ndescription: 発動する場面は、「まとめて」と頼まれたとき。\n---\n\n# ログの要約\n\n## phase 1 準備\n\n### step 1-1 読めなかった値をユーザーに聞く [固定]\n\n### step 1-2 上書きをユーザーに聞く [ユーザー確認]\n\n### step 1-3 書く [固定]\n');
    assert.ok(html.includes('4. 実行中に確認されること(最大 2 回)'));
    assert.equal(chapter(html, 4).split('<tr><td>').length - 1, 2);
    assert.equal(chapter(html, 6).split('class="confirm"').length - 1, 2);
  });

  test('実行後に残るファイルは、フォルダの行があっても、その中のファイルの行を落とさず、いつ、名前、場所を出す', () => {
    const rows = '### 最終出力\n\n| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |\n|---|---|---|---|\n| 出力先のフォルダ | フォルダ | `<出力先>/` | いいえ |\n| 点検の記録 | ファイル | `<出力先>/記録.json` | はい(指摘があるとき) |\n| 点検の報告 | ファイル | 区分があるときだけ。`<出力先>/報告-<区分>.html` | はい |\n| ツールのフォルダ | フォルダ | `<ツールのフォルダのパス>/` | いいえ |\n';
    const html = fixture('q2', (s) => s.replace(/### 最終出力\n[\s\S]*?(?=\n##)/, rows));
    const five = chapter(html, 5);
    assert.ok(five.includes('<th>いつ</th><th>名前</th><th>場所</th>'));
    for (const want of ['<td>毎回</td><td>出力先のフォルダ</td>', '<td>毎回</td><td>点検の記録</td><td><code>&lt;出力先&gt;/記録.json</code></td>', '<td>区分があるとき</td><td>点検の報告</td>', '<td>初回だけ</td><td>ツールのフォルダ</td><td><code>&lt;ツールのフォルダのパス&gt;/</code></td>']) assert.ok(five.includes(want), want);
  });

  test('出力の例のカードの説明は、パスのファイル名が合う行の名前で、合う行がないチャットでない見本はカードにしない', () => {
    const sample = '#!/usr/bin/env node\n// 目的: 見本を書く。\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/点検の報告-夜間.html", "<p>a</p>");\nfs.writeFileSync(process.argv[2] + "/ほか.html", "<p>b</p>");\n';
    const html = fixture('q3', (s) => s.replace(/### 最終出力\n[\s\S]*?(?=\n##)/, '### 最終出力\n\n| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |\n|---|---|---|---|\n| 夜ごとの報告 | ファイル | `<出力先>/点検の報告-<区分>.html` | いいえ |\n') + '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n', { 'scripts/sample.mjs': sample });
    assert.ok(chapter(html, 2).includes('点検の報告-夜間.html</span><p>夜ごとの報告</p><button'));
    assert.ok(!chapter(html, 2).includes('ほか.html'));
  });

  test('依頼の例は、使い方の例の文を書いてあるとおりに出し、同じ文は 1 回だけ出す', () => {
    const html = fixture('q4', (s) => s + '\n## 使い方の例\n\n依頼の文の例:\n\n```text\ndocs/a.md をまとめて。出力先は docs/b/。\napp.log の警告を数えて\n```\n');
    assert.ok(chapter(html, 1).includes('<div class="ask">docs/a.md をまとめて。出力先は docs/b/。</div><div class="ask">app.log の警告を数えて</div>'));
    assert.ok(!chapter(html, 1).includes('このログのエラーをまとめて'));
    assert.equal(chapter(html, 1).split('app.log の警告を数えて').length - 1, 1);
  });

  test('使い方の例の「<項目>: <値>」の行は、前の依頼と同じ枠に入れる', () => {
    const html = fixture('q6', (s) => s + '\n## 使い方の例\n\n```text\n/work/a を調べ直して。\nプロジェクトのフォルダ: /work/my-app\n```\n');
    assert.ok(chapter(html, 1).includes('<div class="ask">/work/a を調べ直して。\nプロジェクトのフォルダ: /work/my-app</div>'));
  });

  test('事前に必要なものは、必須で入力の種類が既存のファイルの行だけを出す', () => {
    const html = fixture('q5', (s) => s.replace(/### 開始時の入力\n[\s\S]*?(?=\n##)/, '### 開始時の入力\n\n| 項目 | 入力の種類 | 必須か任意か | 受け取り方 | 読み取れないときの動作 |\n|---|---|---|---|---|\n| 資料 | 既存のファイル | 必須 | 長い形の文 | 中止する |\n| 工程 | ユーザーのチャット入力 | 必須 | 長い形の文 | 聞き取る |\n| 版 | コマンドの結果 | 必須 | 長い形の文 | 中止する |\n| 名前 | ユーザーのチャット入力 | 任意 | 長い形の文 | 既定 |\n'));
    const three = chapter(html, 3);
    assert.ok(three.includes('<td>資料</td><td>先に用意しておく</td>'));
    assert.ok(!three.includes('<td>工程</td>') && !three.includes('<td>版</td>') && !three.includes('長い形の文') && !three.includes('<td>名前</td>'));
  });

  const finalsOf = (rows) => (s) => s.replace(/### 最終出力\n[\s\S]*?(?=\n##)/, '### 最終出力\n\n| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |\n|---|---|---|---|\n' + rows);

  test('条件を持つフォルダの下のパスの行は、同じ条件になり、外のパスの行は毎回、自分の条件がある行は自分の条件になる', () => {
    const html = fixture('r1', finalsOf('| 点検の報告のフォルダ | フォルダ | 動作が「点検する」のときだけ。`<出力先>/点検の報告/` | はい |\n| 点検の結果 | ファイル | `<出力先>/点検の報告/結果.json` | はい |\n| 控え | ファイル | 控えを頼んだときだけ。`<出力先>/点検の報告/控え.md` | はい |\n| 一覧 | ファイル | `<出力先>/一覧.md` | いいえ |\n'));
    const five = chapter(html, 5);
    for (const want of ['<td>動作が「点検する」のとき</td><td>点検の結果</td>', '<td>控えを頼んだとき</td><td>控え</td>', '<td>毎回</td><td>一覧</td>']) assert.ok(five.includes(want), want);
  });

  test('数える step が 0 個のときは、章 4 の見出しに回数を付けず、本文は「なし」', () => {
    const html = fixture('r3', () => '---\nname: summarizing-logs\ndescription: 発動する場面は、「まとめて」と頼まれたとき。\n---\n\n# ログの要約\n\n## phase 1 準備\n\n### step 1-1 書く [固定]\n');
    assert.equal(chapterTitles(html)[3], '4. 実行中に確認されること');
    assert.ok(chapter(html, 4).includes('<p>なし</p>') && !chapter(html, 4).includes('最大'));
  });

  test('依頼の例は、使い方の例の文があるときは description の文を出さず、ないときだけ出し、末尾の「。」だけが違う文は先の 1 つにする', () => {
    const head = '---\nname: summarizing-logs\ndescription: 発動する場面は、「点検の表を作って」「このログをまとめて」と頼まれたとき。\n---\n\n# ログの要約\n';
    const withUse = fixture('r4', () => head + '\n## 使い方の例\n\n```text\n結果を見せて。\n結果を見せて\n```\n');
    assert.equal(chapter(withUse, 1).split('class="ask"').length - 1, 1);
    assert.ok(chapter(withUse, 1).includes('<div class="ask">結果を見せて。</div>'));
    const without = fixture('r4b', () => head);
    assert.ok(chapter(without, 1).includes('<div class="ask">点検の表を作って</div><div class="ask">このログをまとめて</div>'));
  });

  const sampleFiles = (names) => ({ 'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\nimport fs from "node:fs";\nfor (const n of ' + JSON.stringify(names) + ') { const f = process.argv[2] + "/" + n; fs.mkdirSync(f.slice(0, f.lastIndexOf("/")), { recursive: true }); fs.writeFileSync(f, "a\\n"); }\n' });
  const sampleLine = '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n';
  const cards = (dir, rows, names) => chapter(fixture(dir, (s) => finalsOf(rows)(s) + sampleLine, sampleFiles(names)), 2);

  test('パスのファイル名の <…> より前の文字で始まり拡張子が同じ見本に、その行の名前を出す', () => {
    const two = cards('r7', '| 夜ごとの報告 | ファイル | `<出力先>/点検の報告-<区分>.html` | いいえ |\n', ['点検の報告.html', '点検の報告-夜間.html', '別の報告.html', '点検の報告.md', '控え/点検の報告-朝.html']);
    assert.ok(two.includes('点検の報告.html</span><p>夜ごとの報告</p>') && two.includes('点検の報告-夜間.html</span><p>夜ごとの報告</p>'));
    assert.ok(two.includes('控え/点検の報告-朝.html</span><p>夜ごとの報告</p>'));
    assert.ok(!two.includes('別の報告.html') && !two.includes('点検の報告.md'));
  });

  test('チャットの見本は、ファイル名を名前に含む表示の行が 1 つならその名前を出し、2 つなら飛ばす', () => {
    const one = '| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |\n';
    assert.ok(cards('r8', one, ['完了の報告.txt']).includes('完了の報告.txt</span><p>ユーザーへの完了の報告</p>'));
    const two = one + '| 失敗の完了の報告 | チャットへの表示(成果物の表示) | 見出し「失敗」 | いいえ |\n| 直した一覧 | チャットへの表示(成果物の表示) | 見出し「直した一覧」 | いいえ |\n';
    assert.ok(cards('r9', two, ['完了の報告.txt']).includes('完了の報告.txt</span><button'));
  });

  test('最終出力の表に行がないファイルの見本はカードにせず、標準エラーに 1 件 1 行で出し、終了コードは変えない', () => {
    const s = writeFixtureSkill(path.join(tmp, 'x1', 'summarizing-logs'), sampleFiles(['a.md', '見本のプロジェクト/画面.css']));
    const file = path.join(s, 'SKILL.md');
    fs.writeFileSync(file, finalsOf('| 点検の控え | ファイル | `<出力先>/a.md` | いいえ |\n')(fs.readFileSync(file, 'utf8')) + sampleLine);
    const line = 'カードにしなかった見本: summarizing-logs 見本のプロジェクト/画面.css\n';
    const r = run([s, path.join(s, 'guide.html')]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, line);
    const html = fs.readFileSync(path.join(s, 'guide.html'), 'utf8');
    assert.ok(chapter(html, 2).includes('a.md</span>') && !html.includes('画面.css'), '見本の中身も持たない');
    assert.ok(chapter(html, 2).includes('data-sample="0"'));
    const c = run(['--check', s]);
    assert.equal(c.status, 0);
    assert.equal(c.stderr, line);
  });

  test('どの行にも当たらないチャットの見本は、説明なしのカードにする', () => {
    const rows = '| 一覧甲 | チャットへの表示(成果物の表示) | 見出し「点検の表」 | いいえ |\n| 一覧乙 | チャットへの表示(成果物の表示) | 見出し「直した一覧」 | いいえ |\n';
    assert.ok(cards('x2', rows, ['点検の表.txt']).includes('点検の表.txt</span><button'));
  });

  test('カードが 1 枚も残らないスキルは、章 2 が「なし」で、見本の部品を持たない', () => {
    const html = fixture('x3', (s) => finalsOf('| 点検の控え | ファイル | `<出力先>/a.md` | いいえ |\n')(s) + sampleLine, sampleFiles(['入力.css']));
    assert.ok(chapter(html, 2).includes('<p>なし</p>') && !chapter(html, 2).includes('class="cards"'));
    assert.ok(!html.includes('id="smpdata"'));
  });

  test('パスのファイル名の「*」は、どんな語にも合う', () => {
    const html = cards('r11', '| 実行の記録 | ファイル | `<出力先>/*-*-実行の記録.md` | いいえ |\n', ['1-1-実行の記録.md', '記録.md']);
    assert.ok(html.includes('1-1-実行の記録.md</span><p>実行の記録</p>') && !html.includes('<span class="fname">記録.md</span>'));
  });

  test('カードの説明は名前の末尾の丸かっこを除き、途中の丸かっこと章 5 の名前は変えない', () => {
    const rows = '| 点検の報告(点検する依頼のときだけ) | ファイル | `<出力先>/a.md` | いいえ |\n| 表(夜間)の控え（全角(入れ子)） | ファイル | `<出力先>/b.md` | いいえ |\n';
    const html = fixture('r10', (s) => finalsOf(rows)(s) + sampleLine, sampleFiles(['a.md', 'b.md']));
    assert.ok(chapter(html, 2).includes('<p>点検の報告</p>') && chapter(html, 2).includes('<p>表(夜間)の控え</p>'));
    assert.ok(chapter(html, 5).includes('<td>点検の報告(点検する依頼のときだけ)</td>') && chapter(html, 5).includes('<td>表(夜間)の控え（全角(入れ子)）</td>'));
  });

  test('ファイル名が合わないチャットの見本の説明は、成果物の表示の行が 1 つのときだけ、その行の名前', () => {
    const sample = { 'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/点検の表.txt", "a\\n");\n' };
    const cmd = '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n';
    const one = '| 点検の表 | チャットへの表示(成果物の表示) | 見出し「点検の表」 | いいえ |\n';
    const card = (dir, rows) => {
      const html = fixture(dir, (s) => finalsOf(rows)(s) + cmd, sample);
      assert.equal(JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1])[0].kind, 'chat');
      return chapter(html, 2);
    };
    assert.ok(card('r5', one).includes('点検の表.txt</span><p>点検の表</p><button'));
    const both = '| 一覧甲 | チャットへの表示(成果物の表示) | 見出し「点検の表」 | いいえ |\n| 一覧乙 | チャットへの表示(成果物の表示) | 見出し「直した一覧」 | いいえ |\n';
    assert.ok(card('r6', both).includes('点検の表.txt</span><button'));
  });

  test('必須の入力がチャット入力だけで前提ツールがないスキルは、章 3 が「なし」', () => {
    const html = fixture('r2', () => '---\nname: summarizing-logs\ndescription: 発動する場面は、「まとめて」と頼まれたとき。\n---\n\n# ログの要約\n\n### 開始時の入力\n\n| 項目 | 入力の種類 | 必須か任意か | 受け取り方 | 読み取れないときの動作 |\n|---|---|---|---|---|\n| 工程 | ユーザーのチャット入力 | 必須 | 依頼の文面 | 聞き取る |\n');
    assert.ok(chapter(html, 3).includes('<p>なし</p>') && !chapter(html, 3).includes('工程'));
  });

  test('認定.json がないスキルは、3 つのマークを未確認で出し、確認済みに見せない', () => {
    const html = fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8');
    assert.equal(html.split('<div class="mark off">').length - 1, 3);
    assert.equal(html.split('<p>まだ確かめていません。</p>').length - 1, 3);
    assert.ok(!html.includes('>VERIFIED<'));
    assert.equal(html.split('<span class="state">未確認</span>').length - 1, 3);
    assert.ok(!html.includes('<span class="state">確認済み</span>'));
  });

  test('認定.json の状態が確認済みのマークだけが、意味の文と根拠の行を出す。形が合わないときは 2', () => {
    const mark = (状態, 根拠) => ({ 状態, 確かめた日: 状態 === '未確認' ? null : '2026-01-02', 根拠 });
    const certs = { 安全性: mark('確認済み', ['根拠の行 A']), 品質: mark('未確認', []), 動作確認: mark('未確認', []) };
    const s = writeFixtureSkill(path.join(tmp, 'm1', 'summarizing-logs'), { 'assets/guide/認定.json': JSON.stringify(certs) });
    assert.equal(run([s, path.join(tmp, 'm1.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'm1.html'), 'utf8');
    assert.equal(html.split('<div class="mark off">').length - 1, 2);
    assert.equal(html.split('>VERIFIED<').length - 1, 1);
    assert.ok(html.includes('<span>安全性</span><span class="state">確認済み</span>'));
    assert.equal(html.split('<span class="state">未確認</span>').length - 1, 2);
    assert.ok(html.includes('<li>根拠の行 A</li>'));
    for (const bad of ['{', JSON.stringify({ 安全性: certs.安全性 }), JSON.stringify({ ...certs, 安全性: mark('確認済み', []) })]) {
      fs.writeFileSync(path.join(s, 'assets/guide/認定.json'), bad);
      assert.equal(run([s, path.join(tmp, 'm2.html')]).status, 2, bad);
    }
  });

  test('schemaErrors は、型、必須の欄、決まりにない欄の誤りを返す', () => {
    const schema = { type: 'object', required: ['a'], additionalProperties: false, properties: { a: { type: 'string', minLength: 1 } } };
    assert.deepEqual(schemaErrors({ a: 'x' }, schema), []);
    assert.equal(schemaErrors({}, schema).length, 1);
    assert.equal(schemaErrors({ a: 1 }, schema).length, 1);
    assert.equal(schemaErrors({ a: 'x', b: 1 }, schema).length, 1);
  });

  test('使う step を持つスクリプトの頭に「目的:」がないときは 2 で、名前を出す', () => {
    const s = writeFixtureSkill(path.join(tmp, 'n1', 'summarizing-logs'), { 'scripts/count-log-levels.mjs': 'console.log("{}");\n' });
    const r = run([s, path.join(tmp, 'n1.html')]);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('scripts/count-log-levels.mjs'), r.stderr);
  });

  test('phase と step で書かないスキルは、「### 手順 <番号> <名前>」を 1 つの段階の手順として出す', () => {
    const s = writeFixtureSkill(path.join(tmp, 'p1', 'summarizing-logs'), { 'SKILL.md': '---\nname: summarizing-logs\ndescription: 発動する場面は、「まとめて」と頼まれたとき。\n---\n\n# ログの要約\n\n## 手順\n\n### 手順 1 読む\n\n本文\n\n### 手順 2 書くかを聞く [ユーザー確認]\n\n本文\n' });
    assert.equal(run([s, path.join(tmp, 'p1.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'p1.html'), 'utf8');
    assert.ok(chapter(html, 6).includes('1 つの段階、2 個の手順で動きます。') && chapter(html, 6).includes('<h3>1. 手順</h3>'));
    assert.ok(chapter(html, 4).includes('<td>書くかを聞く</td>'));
  });

  test('e2eTree は、このスキルが扱う置き場だけを扱いと一緒に出し、定義にないスキルは null', () => {
    const p = (at, over) => ({ path: at, what: at + ' の中身', create: [], read: [], rewrite: [], delete: [], ...over });
    const layout = { places: [p('lib/', { read: ['a'] }), p('lib/x.ts', { read: ['a'] }), p('work/**', { create: ['a'], delete: ['a'] }), p('reports/', { create: ['b'] })] };
    const html = e2eTree(layout, 'a');
    assert.ok(html.includes('lib/x.ts</code><strong>読む</strong>') && html.includes('work/**</code><strong>書いて消す</strong>'));
    assert.ok(!html.includes('├── lib/</code>') && !html.includes('reports/'));
    assert.equal(e2eTree(layout, 'c'), null);
  });

  test('見本を作るコマンドがないスキルは、最終出力がチャットだけのときだけ、samples/ の .txt をカードにする', () => {
    const make = (name, kind) => {
      const dir = writeFixtureSkill(path.join(tmp, name, 'summarizing-logs'), { 'samples/要約 0 件.txt': 'エラーなし\n', 'samples/入力.json': '{}\n' });
      const file = path.join(dir, 'SKILL.md');
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      const at = lines.findIndex((l) => l === '### 最終出力');
      const from = lines.findIndex((l, k) => k > at && /^\|---/.test(l)) + 1;
      let to = from; while (lines[to]?.startsWith('|')) to++;
      lines.splice(from, to - from, `| 要約 | ${kind} | 見出し「要約」 | いいえ |`);
      fs.writeFileSync(file, lines.join('\n'));
      const out = path.join(tmp, `${name}.html`); const r = run([dir, out]); assert.equal(r.status, 0, r.stderr);
      return chapter(fs.readFileSync(out, 'utf8'), 2);
    };
    const html = make('chat-only', 'チャットへの表示(成果物の表示)');
    assert.ok(html.includes('要約 0 件.txt') && html.includes('見本を見る') && !html.includes('入力.json'));
    assert.ok(!make('with-file', 'ファイル').includes('要約 0 件.txt'));
  });

  test('見本を作るコマンドがあるときは、出力の例の章に書かれたファイルのカードを持ち、一時フォルダのパスを持たない', () => {
    const s2 = writeFixtureSkill(path.join(tmp, 'b', 'summarizing-logs'), {
      'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/要約.txt\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/要約.txt", "エラー 2 件 <b>\\n場所 " + process.argv[2] + "\\n");\n',
    });
    fs.appendFileSync(path.join(s2, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    const r = run([s2, path.join(tmp, 'g3.html')]);
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(path.join(tmp, 'g3.html'), 'utf8');
    // 見本の中身は、モーダルで開くための JSON に、< を \u003c にして持つ。
    const data = JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1]);
    assert.deepEqual(data.map((x) => x.rel), ['要約.txt']);
    assert.ok(data[0].text.includes('エラー 2 件 <b>'));
    assert.ok(data[0].text.includes('場所 <見本のフォルダ>'));
    assert.ok(html.includes('<span class="fname">要約.txt</span>') && html.includes('data-sample="0">見本を見る</button>'), '見本はカードで並べる');
    assert.ok(html.includes('<div id="modal" hidden>'), '見本はモーダルで開く');
    assert.ok(!html.includes(os.tmpdir()) && !html.includes(tmp));
  });

  // 見本の表示の部品(assets/sample-viewer.css と .js)は、見本の章を持つ guide.html にだけ、1 つずつ埋め込まれる。
  const assetsDir = path.join(here, '..', '..', 'assets');
  const viewerCss = fs.readFileSync(path.join(assetsDir, 'sample-viewer.css'), 'utf8').replace(/\r\n/g, '\n');
  const viewerJs = fs.readFileSync(path.join(assetsDir, 'sample-viewer.js'), 'utf8').replace(/\r\n/g, '\n');
  const count = (text, part) => text.split(part).length - 1;
  const sampleCmd = (name, body) => '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/' + name + '\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/' + name + '", ' + JSON.stringify(body) + ');\n';

  test('見本の章を持つ guide.html は、部品の CSS と JS を 1 つずつ持ち、見本を部品で出す', () => {
    const s = writeFixtureSkill(path.join(tmp, 'v1', 'summarizing-logs'), { 'scripts/sample.mjs': sampleCmd('要約.txt', 'エラー 2 件\n') });
    fs.appendFileSync(path.join(s, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    assert.equal(run([s, path.join(tmp, 'v1.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'v1.html'), 'utf8');
    assert.equal(count(html, `<style>${viewerCss}</style>`), 1);
    assert.equal(count(html, `<script>${viewerJs}</script>`), 1);
    assert.ok(html.includes('SampleViewer.render('), 'モーダルの中身は部品が出す');
  });

  test('見本の章を持たない guide.html は、部品を持たない', () => {
    const html = fs.readFileSync(path.join(tmp, 'g1.html'), 'utf8');
    assert.ok(!html.includes(viewerCss) && !html.includes(viewerJs));
    assert.ok(!html.includes('id="smpdata"') && !html.includes('id="modal"'));
  });

  test('チャットの見本(samples/<出力の名前>.txt)に種類 chat、フォルダと md と JSON と拡張子のない見本に決まった種類が渡る', () => {
    const s = writeFixtureSkill(path.join(tmp, 'v2', 'summarizing-logs'), {
      'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/ の下の 5 ファイル\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nconst d = process.argv[2];\nfs.writeFileSync(d + "/ログの要約.txt", "# ログの要約\\n");\nfs.writeFileSync(d + "/a.md", "# 題\\n");\nfs.writeFileSync(d + "/b.json", "{}\\n");\nfs.writeFileSync(d + "/c.html", "<p>x</p>\\n");\nfs.writeFileSync(d + "/メモ.txt", "文字\\n");\n',
    });
    const v2md = path.join(s, 'SKILL.md');
    const v2rows = ['a.md', 'b.json', 'c.html', 'メモ.txt'].map((n) => '| ' + n + ' の控え | ファイル | `out/' + n + '` | いいえ |\n').join('');
    fs.writeFileSync(v2md, fs.readFileSync(v2md, 'utf8').replace('| ユーザーへの完了の報告 | チャットへの表示', v2rows + '| ユーザーへの完了の報告 | チャットへの表示') + '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    assert.equal(run([s, path.join(tmp, 'v2.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'v2.html'), 'utf8');
    const data = JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1]);
    const kindOfRel = Object.fromEntries(data.map((x) => [x.rel, x.kind]));
    assert.equal(kindOfRel['ログの要約.txt'], 'chat');
    assert.equal(kindOfRel['a.md'], 'md');
    assert.equal(kindOfRel['b.json'], 'json');
    assert.equal(kindOfRel['c.html'], 'html');
    assert.ok(!('kind' in data.find((x) => x.rel === 'メモ.txt')), '決まらない見本は kind を渡さず、部品の detect に任せる');
  });

  test('出力の種類がフォルダの行と同じ名前の見本に、種類 folder が渡る', () => {
    const s = writeFixtureSkill(path.join(tmp, 'v3', 'summarizing-logs'), { 'scripts/sample.mjs': sampleCmd('木.txt', 'a/\\n') });
    const md = path.join(s, 'SKILL.md');
    fs.writeFileSync(md, fs.readFileSync(md, 'utf8').replace('| ユーザーへの完了の報告 | チャットへの表示', '| 木 | フォルダ | `out/木/` の `木.txt` | いいえ |\n| ユーザーへの完了の報告 | チャットへの表示') + '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    assert.equal(run([s, path.join(tmp, 'v3.html')]).status, 0);
    const html = fs.readFileSync(path.join(tmp, 'v3.html'), 'utf8');
    const data = JSON.parse(html.match(/<script type="application\/json" id="smpdata">(.*?)<\/script>/)[1]);
    assert.equal(data[0].kind, 'folder');
  });

  test('見本を作るコマンドが node scripts/ で始まらないときは 2', () => {
    const s3 = writeFixtureSkill(path.join(tmp, 'c', 'summarizing-logs'));
    fs.appendFileSync(path.join(s3, 'SKILL.md'), '\n見本を作るコマンド: `sh make.sh "<見本のフォルダ>"`\n');
    assert.equal(run([s3, path.join(tmp, 'g4.html')]).status, 2);
  });

  test('--check は、ないときと違うときに 1、同じときに 0 を返す', () => {
    assert.equal(run(['--check', skill]).status, 1);
    assert.equal(run([skill, path.join(skill, 'guide.html')]).status, 0);
    assert.equal(run(['--check', skill]).status, 0);
    fs.appendFileSync(path.join(skill, 'guide.html'), '<!-- 手で追加した -->\n');
    assert.equal(run(['--check', skill]).status, 1);
  });

  test('guide.html 自身は、--check の入力に入らない', () => {
    assert.equal(run([skill, path.join(skill, 'guide.html')]).status, 0);
    assert.equal(run(['--check', skill]).status, 0);
  });

  test('対象のスキルのフォルダを相対パスで渡しても、見本を作るコマンドを流せて、絶対パスと同じ中身になる', () => {
    const s4 = writeFixtureSkill(path.join(tmp, 'd', 'summarizing-logs'), {
      'scripts/sample.mjs': '#!/usr/bin/env node\n// 目的: 見本を書く。\n// 引数: "<見本のフォルダ>"\n// 読むもの: なし\n// 書くもの: <見本のフォルダ>/要約.txt\n// 終了コード: 0 は書けた\nimport fs from "node:fs";\nfs.writeFileSync(process.argv[2] + "/要約.txt", "見本\\n");\n',
    });
    fs.appendFileSync(path.join(s4, 'SKILL.md'), '\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n');
    const r = run([path.join('d', 'summarizing-logs'), path.join(tmp, 'g5.html')], { cwd: tmp });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(run([s4, path.join(tmp, 'g6.html')]).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, 'g5.html'), 'utf8'), fs.readFileSync(path.join(tmp, 'g6.html'), 'utf8'));
  });

  test('直下の tests/ とライセンスのファイルを置いても、guide.html は変わらない', () => {
    const s5 = writeFixtureSkill(path.join(tmp, 'e', 'summarizing-logs'));
    assert.equal(run([s5, path.join(s5, 'guide.html')]).status, 0);
    writeFixtureSkill(s5, { 'tests/テスト計画書.md': '# テスト計画書\n', 'LICENSE': 'MIT\n' });
    assert.equal(run(['--check', s5]).status, 0);
  });

  test('findSampleCommand は、行がないとき、正しい行、コードブロックの中だけの行を、決まりどおりに返す', () => {
    const front = '---\nname: x\ndescription: y\n---\n\n# 題\n\n';
    assert.deepEqual(findSampleCommand(front + '本文\n'), { ok: true, line: null, args: null });
    assert.deepEqual(findSampleCommand(front + '見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n'),
      { ok: true, line: 8, args: ['scripts/sample.mjs', '<見本のフォルダ>'] });
    assert.deepEqual(findSampleCommand(front + '```text\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n```\n'), { ok: true, line: null, args: null });
    assert.deepEqual(findSampleCommand(front + '```text\n見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"`\n```\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n'),
      { ok: true, line: 11, args: ['scripts/sample.mjs', '<見本のフォルダ>'] }, 'コードブロックの中の行は数えない');
    assert.deepEqual(findSampleCommand('見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\r\n'), { ok: true, line: 1, args: ['scripts/sample.mjs', '<見本のフォルダ>'] });
  });

  test('findSampleCommand は、決まりの形でない行に ok: false を返す', () => {
    const bad = {
      '2 行ある': '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"`\n見本を作るコマンド: `node scripts/b.mjs "<見本のフォルダ>"`\n',
      '山かっこがバッククォートの外にある': '見本を作るコマンド: `node scripts/a.mjs` "<見本のフォルダ>"\n',
      '山かっこが 2 つある': '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>" "<見本のフォルダ>"`\n',
      '山かっこがない': '見本を作るコマンド: `node scripts/a.mjs "out"`\n',
      '山かっこを二重引用符で囲まない': '見本を作るコマンド: `node scripts/a.mjs <見本のフォルダ>`\n',
      'node で始まらない': '見本を作るコマンド: `sh scripts/a.sh "<見本のフォルダ>"`\n',
      'scripts/ で始まらない': '見本を作るコマンド: `node tools/a.mjs "<見本のフォルダ>"`\n',
      'バッククォートがない': '見本を作るコマンド: node scripts/a.mjs "<見本のフォルダ>"\n',
      'バッククォートが 2 つある': '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"` と `node scripts/b.mjs`\n',
    };
    for (const [name, text] of Object.entries(bad)) {
      const r = findSampleCommand(text);
      assert.equal(r.ok, false, name);
      assert.ok(typeof r.reason === 'string' && r.reason.length > 0, name);
    }
  });

  test('chatRowsWithoutSample は、見本のない必ず出すチャットの成果物の行を返し、表がないスキルでは null を返す', () => {
    const dir = path.join(tmp, 'chat');
    fs.mkdirSync(path.join(dir, 'samples'), { recursive: true });
    const head = '---\nname: chat\n---\n\n# 架空\n';
    fs.writeFileSync(path.join(dir, 'SKILL.md'), head);
    assert.equal(chatRowsWithoutSample(dir), null);
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `${head}\n### 最終出力\n\n| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |\n|---|---|---|---|\n| 件数の報告 | チャットへの表示(成果物の表示) | 見出し「件数の報告」 | いいえ |\n| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 1 行 | いいえ |\n`);
    fs.writeFileSync(path.join(dir, 'samples/ファイルの中身.txt'), '{}');
    assert.deepEqual(chatRowsWithoutSample(dir), ['件数の報告'], '名前の合わない .txt は、行が 1 つだけでも見本に数えない');
    fs.writeFileSync(path.join(dir, 'guide.html'), '<script type="application/json" id="smpdata">[{"rel":"out/件数の報告.txt"}]</script>');
    assert.deepEqual(chatRowsWithoutSample(dir), [], 'guide.html に埋め込んだ見本も数える');
  });

  test('見本を作るコマンドの山かっこがバッククォートの外にあるときと、行が 2 つあるときは 2', () => {
    for (const [k, line] of [['f', '見本を作るコマンド: `node scripts/sample.mjs` "<見本のフォルダ>"\n'],
      ['g', '見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n見本を作るコマンド: `node scripts/sample.mjs "<見本のフォルダ>"`\n']]) {
      const s = writeFixtureSkill(path.join(tmp, k, 'summarizing-logs'));
      fs.appendFileSync(path.join(s, 'SKILL.md'), `\n${line}`);
      assert.equal(run([s, path.join(tmp, `${k}.html`)]).status, 2, k);
    }
  });

  test('引数の誤りと SKILL.md がないときは 2', () => {
    assert.equal(run([]).status, 2);
    assert.equal(run([path.join(tmp, 'none'), path.join(tmp, 'x.html')]).status, 2);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
