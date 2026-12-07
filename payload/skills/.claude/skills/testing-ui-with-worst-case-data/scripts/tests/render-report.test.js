#!/usr/bin/env node
// render-report.js のテスト。画面写真の埋め込み、条件ごとの崩れの数の節の実際の幅の 1 組、件数と部へのリンク、部の順、0 件の部とその写真、AI の勧めと理由の分け方、文字の参照、外の URL と外の書体を読まず明るい 1 種類の色であること、写真のない崩れと「画面で見た」でない確かめ方と形が違う JSON と読めない画面写真と引数の数の誤りでの失敗を確かめる。
// 使い方: node render-report.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { check } = require('../render-report.js');

const SCRIPT = path.join(__dirname, '..', 'render-report.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'render-report-test-'));
let failed = 0;
function t(name, fn) {
  try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); }
}
const run = args => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: tmp, encoding: 'utf8' });
const conditions = ['実際の幅', '320px', '最大の幅', '拡大 200%', 'ダークモード'].map((name, i) => ({ name, count: i, how: '画面で見た' }));
const data = () => ({
  title: '架空の一覧 の崩れのレポート', target: '見本/架空の一覧.html', switchPlace: '見本/架空の一覧.html?data=worst(見本、最悪、0 件、1 件、1,000 件、止まる値)', conditions,
  overview: { sample: 's.png', worst: 'w.png' },
  breaks: [
    { severity: '表示が壊れる', item: 'name', worstValues: ['名前が欠けた行(name が null)'], happens: '頭文字を取る処理が止まる', fix: '代わりの表示を出す', where: '見本/架空の一覧.html:38', condition: '320px', photos: { sample: 's.png', worst: 'w.png' } },
    { severity: '壊れる手前', item: '<script>', worstValues: ['甲', '乙'], happens: '1,000 行が重い', fix: 'ページに分ける', where: '見本/架空の一覧.html:40', condition: '実際の幅、1,000 件', photos: { sample: 's.png', worst: 'w.png' } },
  ],
  decisions: [{ item: 'role', worstValues: ['長い役職'], candidates: '折り返す、末尾で切り詰める', recommend: '末尾で切り詰める。全文は title 属性で見られる' }],
  unbroken: [{ item: 'joinedAt', value: '令和6年4月1日' }],
});
const IMG = 'src="data:image/png;base64,' + PNG.toString('base64') + '"';

fs.writeFileSync(path.join(tmp, 's.png'), PNG);
fs.writeFileSync(path.join(tmp, 'w.png'), PNG);
fs.writeFileSync(path.join(tmp, 'r.json'), JSON.stringify(data()));

try {
  const r = run(['r.json', 'out.html']);
  const html = fs.existsSync(path.join(tmp, 'out.html')) ? fs.readFileSync(path.join(tmp, 'out.html'), 'utf8') : '';
  t('終了コード 0 で、書いた HTML のパスと 3 つの件数を標準出力に出す', () => { assert.strictEqual(r.status, 0, r.stderr); assert.strictEqual(r.stdout, '書いた: out.html(見つかった崩れ 2 件、ユーザーが決めること 1 件、崩れなかった値 1 件)\n'); });
  t('実際の幅の 1 組と、崩れごとの見本と最悪の画面写真を、data: の形で HTML の中に埋め込む', () => { assert.strictEqual(html.split(IMG).length - 1, 6); assert.ok(html.includes('見本(320px)') && html.includes('最悪(320px)')); assert.ok(html.includes('最悪(実際の幅、1,000 件)')); });
  t('実際の幅の見本と最悪の 1 組を、条件ごとの崩れの数の節の中に置く', () => { const sec = html.slice(html.indexOf('条件ごとの崩れの数</h2>'), html.indexOf('<section id="found"')); assert.strictEqual(sec.split(IMG).length - 1, 2); assert.ok(sec.includes('見本(実際の幅)の画面写真') && sec.includes('最悪(実際の幅)の画面写真')); });
  t('条件ごとの崩れの数と、3 つの部を、この順に持つ', () => { const at = ['条件ごとの崩れの数</h2>', '<h2>見つかった崩れ ', '<h2>ユーザーが決めること ', '<h2>崩れなかった値 '].map(s => html.indexOf(s)); assert.ok(at.every(n => n >= 0), String(at)); assert.deepStrictEqual([...at].sort((a, b) => a - b), at); });
  t('確かめ方の札は「画面で見た」だけで、語「CSS から推し量った」と「撮れなかった」を持たない', () => { assert.strictEqual(html.split('<span class="tag seen">画面で見た</span>').length - 1, 5); assert.ok(!html.includes('CSS から推し量った') && !html.includes('撮れなかった')); });
  t('2 つ以上の最悪の値を、読点で区切って 1 行に並べる', () => assert.ok(html.includes('<dt class="lbl">最悪の値</dt><dd>甲、乙</dd>')));
  t('値の中の < と > を、文字の参照にする', () => { assert.ok(html.includes('<h3>&lt;script&gt;</h3>')); assert.ok(!html.includes('<script>')); });
  t('外の URL と外の書体を読まず、ダークモードの色を持たない', () => { assert.ok(!/(src|href)="https?:/.test(html)); assert.ok(!/@import|@font-face|url\(/.test(html)); assert.ok(!html.includes('prefers-color-scheme')); assert.ok(html.includes('"Hiragino Sans","Yu Gothic UI","Noto Sans JP",system-ui')); });
  t('3 つの件数を、それぞれの部へ飛ぶリンクにする', () => [['found', 2], ['decide', 1], ['ok', 1]].forEach(([id, n]) => { assert.ok(html.includes('href="#' + id + '"')); assert.ok(html.includes('<section id="' + id + '"')); assert.match(html, new RegExp('href="#' + id + '"><span class="sub"[^>]*>[^<]+</span><b>' + n + ' <small>件</small></b>')); }));
  t('AI の勧めは最初の「。」までを太字にし、残りを理由として続ける', () => assert.ok(html.includes('<b>末尾で切り詰める。</b>全文は title 属性で見られる')));
  t('幅 320px でも横にはみ出さないよう、並べる枠の最小の幅を画面の幅で抑える', () => { assert.ok(html.includes('minmax(min(240px,100%),1fr)')); assert.ok(html.includes('overflow-wrap:anywhere')); });

  const empty = Object.assign(data(), { breaks: [], decisions: [], unbroken: [] });
  fs.writeFileSync(path.join(tmp, 'e.json'), JSON.stringify(empty));
  const re = run(['e.json', 'empty.html']);
  t('崩れが 0 件でも書き、実際の幅の 1 組の写真を持ち、部の見出しの下に「なし」を置く', () => { assert.strictEqual(re.status, 0, re.stderr); const eh = fs.readFileSync(path.join(tmp, 'empty.html'), 'utf8'); assert.strictEqual(eh.split('</span></h2><p>なし</p>').length - 1, 3); assert.strictEqual(eh.split(IMG).length - 1, 2); });

  t('5 つの条件の順が違うと、形の誤りとする', () => assert.throws(() => check(Object.assign(data(), { conditions: [...conditions].reverse() })), /5 つの条件/));
  t('写真のない崩れは、目で確かめる方法を添えても、形の誤りとする', () => { const d = data(); d.breaks[1].photos = null; d.breaks[1].howToSee = '開いて見る'; assert.throws(() => check(d), /photos が見本と最悪/); });
  t('実際の幅の 1 組がないと、形の誤りとする', () => { const d = data(); delete d.overview; assert.throws(() => check(d), /overview/); });
  t('確かめ方が「画面で見た」でない条件は、形の誤りとする', () => { const d = data(); d.conditions = conditions.map((c, i) => (i === 3 ? { name: c.name, count: 1, how: 'CSS から推し量った' } : c)); assert.throws(() => check(d), /how は「画面で見た」だけ/); });
  fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify(Object.assign(data(), { breaks: [{ severity: '重い', item: 'x' }] })));
  t('形が違う JSON は、終了コード 2 と「失敗:」で止まり、HTML を書かない', () => { const rb = run(['bad.json', 'bad.html']); assert.strictEqual(rb.status, 2); assert.match(rb.stderr, /^失敗: 見つかった崩れ 1 の項目が足りない/); assert.ok(!fs.existsSync(path.join(tmp, 'bad.html'))); });
  const lost = data(); lost.breaks[0].photos.worst = 'ない.png';
  fs.writeFileSync(path.join(tmp, 'lost.json'), JSON.stringify(lost));
  t('画面写真を読めないときは、終了コード 2 と「失敗:」で止まる', () => { const rl = run(['lost.json', 'lost.html']); assert.strictEqual(rl.status, 2); assert.match(rl.stderr, /^失敗: .*ない\.png/); });
  t('引数の数が 2 つでないときは、終了コード 2 と「使い方:」で止まる', () => { const ru = run(['r.json']); assert.strictEqual(ru.status, 2); assert.match(ru.stderr, /^使い方:/); });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
