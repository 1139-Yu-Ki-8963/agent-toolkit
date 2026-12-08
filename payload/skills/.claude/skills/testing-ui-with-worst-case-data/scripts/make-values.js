#!/usr/bin/env node
// 項目ごとの型と必須かと、ふだんの 1 行から、型ごとの決まった値を、観点ごとに 1 行の決まった並びにして、点検用のデータの組と、入れた値の一覧を書く。
// 使い方: node make-values.js <項目の型の一覧の JSON のパス> <点検用の値の JSON を書くパス>
// 終了コード: 0 は正常(標準出力に「書いた:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON を読めないか形が違うか書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');

const TYPES = ['氏名', '文字', '住所', '日付', '数', 'メール', 'そのほか'];
const AT = String.fromCharCode(64);
const WRAP = '「お客さまの声」窓口。サポートセンター。「ご意見」ありがとうございました。メールマガジン。ソフトウェアー。';
const SPECIAL = 'ＡＢＣ１２３　ｶﾌﾞｼｷｶﾞｲｼｬ　\u{1F469}\u{1F3FD}\u200D\u{1F4BB}';
const ROWS = [
  ['長い文字', { 氏名: '勘解由小路　左近衛門之丞輔', 文字: 'インターナショナルビジネスコミュニケーションコーディネーター', 住所: '北海道虻田郡ニセコ町字ニセコ四百八十五番地二十三ニセコヒルズレジデンス弐番館一二〇三号室', メール: 'sakonnoemonnojou.kadenokouji.tokyo.honsha' + AT + 'mail.east.tokyo.example.com', そのほか: '一般社団法人全国中小企業情報化推進協議会東日本地域本部第二事業推進部' }],
  ['短い文字', { 氏名: '乙', 文字: 'あ', 住所: '東', メール: 'a' + AT + 'example.com', そのほか: 'A' }],
  ['特殊な文字', { 氏名: '\u{1F98A}\u{20BB7}田　髙子ﾊﾅｺ', 文字: SPECIAL, 住所: '東京都港区芝公園４丁目２−８　髙島ビル', そのほか: SPECIAL }],
  ['日付と金額', { 日付: '令和元年12月31日', 数: '1億2,345万6,789円' }],
  ['折り返す位置', { 文字: WRAP, 住所: WRAP, そのほか: WRAP }],
  ['値がない', null],
  ['大きな数', { 数: 99999999999999 }],
];
const USAGE = '使い方: node make-values.js <項目の型の一覧の JSON のパス> <点検用の値の JSON を書くパス>\n';

function need(ok, msg) { if (!ok) throw new Error(msg); }

function check(d) {
  need(d && Array.isArray(d.items) && d.items.length > 0, 'items が 1 件以上の配列でない');
  need(d.normal && typeof d.normal === 'object' && !Array.isArray(d.normal), 'normal がふだんの 1 行のオブジェクトでない');
  d.items.forEach((it, i) => {
    need(it && typeof it.name === 'string' && Object.hasOwn(d.normal, it.name), '項目 ' + (i + 1) + ' の name が normal の項目でない');
    need(TYPES.includes(it.type), '項目「' + it.name + '」の type が ' + TYPES.join('、') + ' のどれでもない');
    need(typeof it.required === 'boolean', '項目「' + it.name + '」の required が true か false でない');
  });
}

const label = v => (v === null ? '値なし' : v === '' ? '空の文字列' : String(v));
const search = v => (typeof v === 'number' ? [String(v), v.toLocaleString('ja-JP')] : typeof v === 'string' && v !== '' ? [v] : []);

function make(d) {
  check(d);
  const worst = [], values = [], rows = { worst: [], stop: [] };
  for (const [viewpoint, table] of ROWS) {
    const row = Object.assign({}, d.normal);
    let used = 0;
    for (const it of d.items) {
      const v = table === null ? (it.required ? '' : null) : table[it.type];
      if (v === undefined) continue;
      row[it.name] = v;
      used++;
      values.push({ viewpoint, item: it.name, label: label(v), search: search(v), state: 'worst' });
    }
    if (used) { worst.push(row); rows.worst.push(viewpoint); }
  }
  const stop = d.items.map(it => {
    values.push({ viewpoint: '処理が止まる値', item: it.name, label: '値なし', search: [], state: 'stop' });
    rows.stop.push(it.name);
    return Object.assign({}, d.normal, { [it.name]: null });
  });
  values.push({ viewpoint: '0 件', item: 'すべての行', label: '0 件', search: [], state: 'empty' });
  values.push({ viewpoint: '1 件', item: 'すべての行', label: '1 件', search: [], state: 'one' });
  values.push({ viewpoint: '1,000 件', item: 'すべての行', label: '1,000 件', search: [], state: 'many' });
  const sets = { worst, empty: [], one: [d.normal], many: Array.from({ length: 1000 }, () => d.normal), stop };
  return { sets, rows, values };
}

function main(argv) {
  if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
  try {
    const out = make(JSON.parse(fs.readFileSync(argv[0], 'utf8')));
    fs.writeFileSync(argv[1], JSON.stringify(out, null, 2) + '\n');
    process.stdout.write('書いた: ' + argv[1] + '(点検用の行 ' + out.sets.worst.length + ' 行、入れた値 ' + out.values.length + ' 件)\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { TYPES, ROWS, check, make };
