#!/usr/bin/env node
// 目的: 項目ごとの型、必須か、止まる項目か、画面の名前と、ふだんの 1 行から、型ごとの決まった値を、観点ごとの 14 行の決まった並びにして、入れた値の一覧を、観点の順、同じ観点の中は行の番号の順、同じ行の中は値の字の順、同じ値は項目の画面に出す名前の順に並べ、点検用のデータの組と、入れた値の一覧を書く。
// 引数: <項目の型の一覧の JSON のパス> <点検用の値の JSON を書くパス> か、--data <values.json のパス> <書くパス> (--window | --module | --json) [--name <変数の名前>]
// 読むもの: items.json か values.json
// 書くもの: 点検用の値の JSON(values.json)か、点検用のデータのファイル
// 終了コード: 0 は正常、2 は呼び出しの誤り
// 使い方: node make-values.js <項目の型の一覧の JSON のパス> <点検用の値の JSON を書くパス>
//         node make-values.js --data <values.json のパス> <点検用のデータのファイルを書くパス> (--window | --module | --json) [--name <変数の名前>]
// --data: values.json の sets を、値を変えずに入れた点検用のデータのファイルを書く。--window は「window.<変数の名前> = <sets>;」、--module は「export const <変数の名前> = <sets>;」、--json は sets の JSON だけを書く。--window と --module は --name を要る(--json は要らない)。
// 終了コード: 0 は正常(標準出力に「書いた:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON を読めないか形が違うか書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');

const TYPES = ['氏名', '文字', '住所', '日付', '数', 'メール', 'そのほか'];
// メールアドレスの形の値を、ファイルに直に書かずに、実行のときに作るため。
const AT = String.fromCharCode(64);
const NONE = Symbol('値なし');
const EMPTY = Symbol('空の文字列');
const ROWS = [
  ['長い文字', { 氏名: '小笠原　左近衛門之丞', 文字: '一般社団法人全国中小企業情報化推進協議会東日本地域本部', 住所: '北海道虻田郡ニセコ町字ニセコ四百八十五番地二十三　ニセコヒルズレジデンス弐番館一二〇三号室', メール: 'sakonnoemon.nojou.ogasawara.yamada.tarou.hanako' + AT + 'mail.sales.east.example.com' }],
  ['長い文字', { 文字: 'インターナショナルビジネスコミュニケーションコーディネーター' }],
  ['短い文字', { 氏名: '乙', 文字: '乙' }],
  ['特殊な文字', { 氏名: '吉田　花子', 文字: 'ＡＢＣ１２３４５' }],
  ['特殊な文字', { 氏名: '髙橋　一郎', 文字: 'ｶﾌﾞｼｷｶﾞｲｼｬﾔﾏﾀﾞｼｮｳｼﾞ' }],
  ['特殊な文字', { 氏名: '\u{1F98A}きつね', 文字: '\u{1F469}\u{1F3FD}\u200D\u{1F4BB}' }],
  ['特殊な文字', { 氏名: '山田　　太郎' }],
  ['日付と金額', { 日付: '令和6年4月1日', 数: '¥12,345,678,900' }],
  ['日付と金額', { 日付: 'R6.4.1', 数: '1億2,345万円' }],
  ['折り返す位置', { 文字: '「お客さまの声」窓口担当' }],
  ['折り返す位置', { 文字: 'サポートセンター' }],
  ['値がない', { 氏名: NONE, 文字: EMPTY, 住所: EMPTY, 日付: NONE, 数: NONE, メール: EMPTY }],
  // けたの多い数で表示が崩れるかを見るため。
  ['大きな数', { 数: 99999999999 }],
  // 負の符号とけたの区切りで表示が崩れるかを見るため。
  ['大きな数', { 数: -42500 }],
];
// ふだんの 1 行の値が null か値なしの項目に入れる、型ごとの架空のふだんの値。日付は、ふだんの 1 行のほかの日付の項目の書き方に合わせる。
const FILL = { 氏名: '山田　太郎', 文字: '見本の説明', 住所: '東京都千代田区千代田1-1', 日付: '2026-04-01', 数: 100, メール: 'sample' + AT + 'example.com' };
const USAGE = '使い方: node make-values.js <項目の型の一覧の JSON のパス> <点検用の値の JSON を書くパス>\n'
  + '        node make-values.js --data <values.json のパス> <書く先のパス> (--window | --module | --json) [--name <変数の名前>]\n';

function need(ok, msg) { if (!ok) throw new Error(msg); }

// 英字だけの括弧(項目の名前)と、列の番号は、画面の名前に書かない。日本語の見出しの括弧(「金額(税込)」)は通す。
const ASCII_PAREN = /[(（]\s*[A-Za-z_][A-Za-z0-9_.\-]*\s*[)）]/;
// 画面の名前に「3 列目」「第2列」のような番号が入ったことを見つけるため。
const COLUMN_NO = /(第\s*[0-9０-９]+\s*列|[0-9０-９]+\s*列目)/;
const SCOPE_MSG = '項目の型の一覧に scope がある(点検する範囲は measure.json が決める。依頼の文が範囲を書くときだけ、measure.json に手で追加する)';

function check(d) {
  need(d && !Object.hasOwn(d, 'scope'), SCOPE_MSG);
  need(d && Array.isArray(d.items) && d.items.length > 0, 'items が 1 件以上の配列でない。項目の型の一覧の items に、項目を 1 件以上書いてください。');
  need(d.normal && typeof d.normal === 'object' && !Array.isArray(d.normal), 'normal がふだんの 1 行のオブジェクトでない。normal に、項目の名前と値の組のオブジェクトを書いてください。');
  d.items.forEach((it, i) => {
    need(it && !Object.hasOwn(it, 'scope'), SCOPE_MSG);
    need(it && typeof it.name === 'string' && Object.hasOwn(d.normal, it.name), '項目 ' + (i + 1) + ' の name が normal の項目でない。name を normal のキーのどれかに直してください。');
    need(TYPES.includes(it.type), '項目「' + it.name + '」の type が ' + TYPES.join('、') + ' のどれでもない。type を 7 つの型のどれかに直してください。');
    need(typeof it.required === 'boolean' && typeof it.stops === 'boolean', '項目「' + it.name + '」の required か stops が true か false でない。どちらも true か false にしてください。');
    need(typeof it.label === 'string' && it.label.trim() !== '', '項目「' + it.name + '」の label(画面の見出しか列名)がない。画面に出る見出しの文字を label に書いてください。');
    need(!ASCII_PAREN.test(it.label), '項目「' + it.name + '」の label「' + it.label + '」に、英字の項目の名前の括弧がある(画面の文字だけを書く)');
    need(!COLUMN_NO.test(it.label), '項目「' + it.name + '」の label「' + it.label + '」に、列の番号がある(画面の文字だけを書く)');
  });
}

function fillDate(d) {
  for (const it of d.items) {
    const v = it.type === '日付' ? d.normal[it.name] : null;
    // 日付の区切りと桁数を、その書き方のまま写すため。
    const m = typeof v === 'string' && /^(\d{4})(\D*?)(\d{1,2})(\D+?)(\d{1,2})(\D*)$/.exec(v);
    // 区切りと終わりの文字を元の値のまま残し、月と日を、元が 2 桁なら 0 を付けた 2 桁にするため。
    if (m) return '2026' + m[2] + (m[3].length === 2 ? '04' : '4') + m[4] + (m[5].length === 2 ? '01' : '1') + m[6];
  }
  return FILL.日付;
}

// ふだんの 1 行の値が null か値なしで、型が「そのほか」でも止まる項目でもない項目に、型ごとのふだんの値を入れた、ふだんの 1 行を返す。
function fillNormal(d) {
  const normal = Object.assign({}, d.normal);
  for (const it of d.items) {
    if (it.type === 'そのほか' || it.stops || (normal[it.name] !== null && normal[it.name] !== undefined)) continue;
    normal[it.name] = it.type === '日付' ? fillDate(d) : FILL[it.type];
  }
  return normal;
}

const label = v => (v === null ? '値なし' : v === '' ? '空の文字列' : String(v));
const search = v => (typeof v === 'number' ? [String(v), v.toLocaleString('ja-JP')] : typeof v === 'string' && v !== '' ? [v] : []);

// 文字の単位の順(a < b)で比べる。並びを、ふだんの 1 行のキーの順(DB の列の順や API の応答の順)や項目の記入の順によらず、実行ごとに同じにするため。
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 入れた値の一覧を並べる観点の順。点検用の行の表 ROWS の観点の順のあとに、処理が止まる値、0 件、1 件、1,000 件を置く。
const VIEW_ORDER = [...new Set(ROWS.map(r => r[0]))].concat(['処理が止まる値', '0 件', '1 件', '1,000 件']);

// 項目を名前の順に、ふだんの 1 行をキーの順に並べ替えた入力を返す。
function ordered(d) {
  // 項目を渡した順によらず、同じ項目から同じ値の JSON を書くため。
  return Object.assign({}, d, { items: [...d.items].sort((a, b) => cmp(a.name, b.name)), normal: Object.fromEntries(Object.keys(d.normal).sort(cmp).map(k => [k, d.normal[k]])) });
}

function make(input) {
  check(input);
  const d = ordered(input);
  const normal = fillNormal(d);
  const worst = [], values = [], rows = { worst: [], stop: [] };
  for (const [viewpoint, table] of ROWS) {
    const row = Object.assign({}, normal), own = [];
    for (const it of d.items) {
      const t = it.type === 'そのほか' ? undefined : table[it.type];
      if (t === undefined) continue;
      if (t === NONE && (it.stops || (it.required && (it.type === '数' || it.type === '日付')))) continue;
      const v = t === NONE ? (it.required ? '' : null) : t === EMPTY ? '' : t;
      row[it.name] = v;
      own.push({ viewpoint, item: it.label, label: label(v), search: search(v), state: 'worst' });
    }
    if (!own.length) continue;
    own.forEach(v => { v.row = worst.length; values.push(v); });
    worst.push(row);
    rows.worst.push(viewpoint);
  }
  const stop = d.items.filter(it => it.stops).map(it => {
    values.push({ viewpoint: '処理が止まる値', item: it.label, label: it.label + 'を値なしにした行', search: [], state: 'stop', row: rows.stop.length });
    rows.stop.push(it.label);
    return Object.assign({}, normal, { [it.name]: null });
  });
  values.push({ viewpoint: '0 件', item: 'すべての行', label: '0 件', search: [], state: 'empty' });
  values.push({ viewpoint: '1 件', item: 'すべての行', label: '1 件', search: [], state: 'one' });
  values.push({ viewpoint: '1,000 件', item: 'すべての行', label: '1,000 件', search: [], state: 'many' });
  // 入れた値の一覧を、観点の順、同じ観点の中は行の番号の順、同じ行の中は値の字の順、同じ値は項目の画面に出す名前の順に並べ、画面か DB の返す順によらず実行ごとに同じ並びにするため。
  const rowNo = v => (v.row === undefined ? -1 : v.row);
  // 観点、行の番号の順に並べ、同じ順位は名前で決めて、流すたびに同じ並びにするため。
  values.sort((a, b) => VIEW_ORDER.indexOf(a.viewpoint) - VIEW_ORDER.indexOf(b.viewpoint) || rowNo(a) - rowNo(b) || cmp(a.label, b.label) || cmp(a.item, b.item));
  // 画面の状態ごとに入れるデータを決め、1,000 件の組で件数の多い画面を見るため。
  // sets の 6 つの組は、sample(ふだんのデータ)、worst(点検用のデータ)、empty(0 件)、one(1 件)、many(1,000 件)、stop(処理が止まる値)とする。実行者はデータの全文を書かず、--data がこの sets を値を変えずにそのまま入れて書く。
  const sets = { sample: [normal, normal, normal], worst, empty: [], one: [normal], many: Array.from({ length: 1000 }, (_, i) => worst[i % worst.length]), stop };
  return { normal, sets, rows, values };
}

const FORMS = ['--window', '--module', '--json'];
// window. や export const の後に置ける名前だけを使うため。
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;

// values.json の sets を、値を変えずに、書き方ごとの文字列にする。
function dataFile(values, form, name) {
  need(values && values.sets && typeof values.sets === 'object' && !Array.isArray(values.sets), 'values.json に sets がない。make-values.js で values.json を作り直してください。');
  const body = JSON.stringify(values.sets);
  if (form === '--json') return body + '\n';
  need(typeof name === 'string' && IDENT.test(name), form + ' は --name に、英数字と _ と $ でできた変数の名前を要る');
  return (form === '--window' ? 'window.' + name + ' = ' : 'export const ' + name + ' = ') + body + ';\n';
}

function mainData(args) {
  const forms = args.filter(a => FORMS.includes(a));
  const ni = args.indexOf('--name');
  const name = ni >= 0 ? args[ni + 1] : undefined;
  const rest = args.filter((a, i) => !FORMS.includes(a) && a !== '--name' && !(ni >= 0 && i === ni + 1));
  if (rest.length !== 2 || forms.length !== 1 || (ni >= 0 && name === undefined)) { process.stderr.write(USAGE); return 2; }
  try {
    fs.writeFileSync(rest[1], dataFile(JSON.parse(fs.readFileSync(rest[0], 'utf8')), forms[0], name));
    process.stdout.write('書いた: ' + rest[1] + '(' + forms[0].slice(2) + ' の形)\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

function main(argv) {
  if (argv[0] === '--data') return mainData(argv.slice(1));
  if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
  try {
    const out = make(JSON.parse(fs.readFileSync(argv[0], 'utf8')));
    fs.writeFileSync(argv[1], JSON.stringify(out, null, 2) + '\n');
    process.stdout.write('書いた: ' + argv[1] + '(点検用の行 ' + out.sets.worst.length + ' 行、処理が止まる値の行 ' + out.sets.stop.length + ' 行、入れた値 ' + out.values.length + ' 件)\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { TYPES, ROWS, ASCII_PAREN, COLUMN_NO, check, make, dataFile };
