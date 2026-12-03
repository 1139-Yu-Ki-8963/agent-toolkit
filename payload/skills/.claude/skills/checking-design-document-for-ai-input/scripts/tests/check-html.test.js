#!/usr/bin/env node
// check-html.js のテスト。正しい HTML を通し、原文の食い違い、件数の食い違い、まとめの結論と重い順の上位の食い違い、空か形の違う問題の欄、ファイルのパスのない行の番号、記号で場所を指す参照、外の URL を見つけることを確かめる。
// 使い方: node check-html.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RENDER = path.join(__dirname, '..', 'render-html.js');
const CHECK = path.join(__dirname, '..', 'check-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'check-html-test-'));
let failed = 0;
function t(name, fn) {
  try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); }
}
const check = file => spawnSync(process.execPath, [CHECK, file], { cwd: tmp, encoding: 'utf8' });

try {
  fs.writeFileSync(path.join(tmp, 'doc.md'), ['# 架空の設計書 P4 #2', '', '## 3. 処理', '返却が大きく遅れたときは、次の貸出を止める。'].join('\n'));
  const PROBLEM = '「大きく遅れた」が 1 通りに読めない(7 日以上か、14 日以上か)。そのため、次の貸出を止める分かれ目の実装と、境目の日数のテストの期待結果が 1 通りに決まらない。';
  const data = { stage: '基本設計', targets: ['doc.md'], upstreams: ['req.md'], checked: [{ file: 'doc.md', count: 1, lines: '4' }], items: [{ name: '機能', mark: '○', missing: 'なし', places: 'doc.md の「3. 処理」の 4 行目' }],
    findings: [{ file: 'doc.md', heading: '3. 処理', line: 4, sentence: 1, category: '曖昧', viewpoint: '境界値', problem: PROBLEM, guess: 'doc.md の「3. 処理」の 4 行目の日数を AI が決める。', fix: '日数を書く。' }] };
  fs.writeFileSync(path.join(tmp, 'r.json'), JSON.stringify(data));
  const r = spawnSync(process.execPath, [RENDER, 'r.json', '.'], { cwd: tmp, encoding: 'utf8' });
  const out = path.join(tmp, r.stdout.match(/^書いた: (.+?\.html)/)[1]);
  const html = fs.readFileSync(out, 'utf8');
  const variant = (name, from, to) => { const f = path.join(tmp, name); fs.writeFileSync(f, html.replace(from, to)); return f; };

  t('render-html.js が書いた HTML は、終了コード 0 で「問題なし:」', () => { const c = check(out); assert.strictEqual(c.status, 0, c.stdout); assert.match(c.stdout, /^問題なし: /); });
  t('原文が元のファイルと違うと、問題とする', () => { const c = check(variant('q.html', '<td class="q" data-i="0">返却が大きく', '<td class="q" data-i="0">返却が少し')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /原文が、元のファイルの文と一致しない/); });
  t('まとめの件数が指摘の一覧と違うと、問題とする', () => { const c = check(variant('n.html', '<td class="n" data-c="曖昧">1</td>', '<td class="n" data-c="曖昧">2</td>')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /まとめの「曖昧」/); });
  t('AI が読むときの問題が空だと、問題とする', () => { const c = check(variant('p.html', '<td class="p" data-i="0">' + PROBLEM + '</td>', '<td class="p" data-i="0"></td>')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /AI が読むときの問題が空/); });
  t('AI が読むときの問題が 2 文の形でないと、問題とする', () => { const c = check(variant('p2.html', '<td class="p" data-i="0">' + PROBLEM + '</td>', '<td class="p" data-i="0">日数が分からない。</td>')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /2 文でない/); });
  t('点検していない記載の行があると、問題とする', () => { const c = check(variant('k.html', '"checked":[{"file":"doc.md","count":1,"lines":"4"}]', '"checked":[{"file":"doc.md","count":0,"lines":""}]')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /点検していない行が 1 行ある/); assert.match(c.stdout, /点検した記載の件数が 0 件で、元のファイルの記載の行の 1 件と合わない/); });
  t('問題の欄の括弧の中に句点がある 2 文は、問題としない', () => { const c = check(variant('p3.html', '<td class="p" data-i="0">' + PROBLEM + '</td>', '<td class="p" data-i="0">「大きく遅れた」が、1 通りに読めない(7 日以上か。14 日以上か)。そのため、境目の日数の実装と、テストの期待結果が 1 通りに決まらない。</td>')); assert.strictEqual(c.status, 0, c.stdout); });
  t('まとめの「このまま AI に渡せるか」が指摘の件数と違うと、問題とする', () => { const c = check(variant('v.html', '<strong id="verdict">渡せない(指摘が 1 件ある)</strong>', '<strong id="verdict">渡せる</strong>')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /このまま AI に渡せるか/); });
  t('まとめの「渡す前に決めること」が重い順と違うと、問題とする', () => { const c = check(variant('t.html', '<tr class="top" tabindex="0" data-i="0">', '<tr class="top" tabindex="0" data-i="5">')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /渡す前に決めること/); });
  t('ファイルのパスのない行の番号を、問題とする', () => { const c = check(variant('l.html', '"guess":"doc.md の「3. 処理」の 4 行目の日数を AI が決める。"', '"guess":"doc.md の 4 行目と 140 行目の日数を AI が決める。"')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /指摘 1 の「AI が推測すること」に、ファイルのパスのない行の番号がある\(「.*140 行目」\)/); });
  t('行の番号ごとにファイルのパスを持つ書き方は、問題としない', () => { const c = check(variant('l2.html', '"guess":"doc.md の「3. 処理」の 4 行目の日数を AI が決める。"', '"guess":"doc.md の 4 行目と、doc.md の「3. 処理」の 4 行目の日数を AI が決める。"')); assert.strictEqual(c.status, 0, c.stdout); });
  t('かぎ括弧を持つ見出しと、「./」で始まるパスは、問題としない', () => { const c = check(variant('l3.html', '"guess":"doc.md の「3. 処理」の 4 行目の日数を AI が決める。"', '"guess":"./doc.md の「「貸出」の条件」の 4 行目の日数を AI が決める。"')); assert.strictEqual(c.status, 0, c.stdout); });
  t('全角の数字の行の番号も、パスがなければ問題とする', () => { const c = check(variant('l4.html', '"guess":"doc.md の「3. 処理」の 4 行目の日数を AI が決める。"', '"guess":"doc.md の 4 行目と １４０ 行目の日数を AI が決める。"')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /１４０ 行目/); });
  t('工程の項目の書かれている箇所の、ファイルのパスのない行の番号を、問題とする', () => { const c = check(variant('i.html', '"places":"doc.md の「3. 処理」の 4 行目"', '"places":"「3. 処理」の 4 行目"')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /項目「機能」の「書かれている箇所」に、ファイルのパスのない行の番号がある/); });
  t('設計書にある記号で場所を指すと、問題とする', () => { const c = check(variant('s1.html', '"guess":"doc.md の「3. 処理」の 4 行目の日数を AI が決める。"', '"guess":"P4 の日数を AI が決める。"')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /指摘 1 の「AI が推測すること」に、記号で場所を指す参照がある\(「P4」\)/); });
  t('「§<数>」と、設計書で章の番号に使う「#<数>」を、問題とする', () => { const c = check(variant('s2.html', '"fix":"日数を書く。"', '"fix":"§6 の #2 に日数を書く。"')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /「§6」/); assert.match(c.stdout, /「#2」/); });
  t('決まりどおりの場所の章の見出しの中の記号と、設計書で番号に使わない「#<数>」は、問題としない', () => { const c = check(variant('s5.html', '"guess":"doc.md の「3. 処理」の 4 行目の日数を AI が決める。"', '"guess":"doc.md の「P4 の処理」の 4 行目の日数を、チケット #1234 の決定を待って決める。"')); assert.strictEqual(c.status, 0, c.stdout); });
  t('設計書にない英字と数の語句は、問題としない', () => { const c = check(variant('s3.html', '"fix":"日数を書く。"', '"fix":"日数を Q7 の形で書く。"')); assert.strictEqual(c.status, 0, c.stdout); });
  t('工程の項目の書かれている箇所の記号を、問題とする', () => { const c = check(variant('s4.html', '"places":"doc.md の「3. 処理」の 4 行目"', '"places":"doc.md の「3. 処理」の 4 行目、P4"')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /項目「機能」の「書かれている箇所」に、記号で場所を指す参照がある/); });
  t('外の URL を読むと、問題とする', () => { const c = check(variant('u.html', '</head>', '<script src="https://example.com/a.js"></script></head>')); assert.strictEqual(c.status, 1); assert.match(c.stdout, /外のファイルか URL/); });
  t('引数がないときは、終了コード 2', () => assert.strictEqual(spawnSync(process.execPath, [CHECK], { encoding: 'utf8' }).status, 2));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
