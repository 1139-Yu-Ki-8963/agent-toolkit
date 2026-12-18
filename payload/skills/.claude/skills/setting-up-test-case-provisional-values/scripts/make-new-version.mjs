#!/usr/bin/env node
// 目的: 決めた値の一覧の決めた値で、語「仮-<n>」を置き換え、前提条件の仮の番号を外し、節の決めた仮の行を書き換えた新しい版のテストケースの JSON を、一時フォルダの書く中身のフォルダと、出力先のフォルダの最終の置き場に、同じ中身で直接書く(step 7-1)。出力先のフォルダにある、同じ形の名前の最も大きい番号の版と中身が同じときは書かず、その版を新しい版とする
// 引数: "<テストケースの JSON>" "<一時フォルダ>" "<出力先のフォルダ>"
// 読むもの: <テストケースの JSON>、<一時フォルダ>/決めた値の一覧.json(読む直前に形のファイルで確かめる)、<出力先のフォルダ> と <テストケースの JSON> があるフォルダの、テストケース-<工程>-仮を決めた版-<数字>.json のファイル名と、その最も大きい番号のファイルの中身
// 書くもの: <一時フォルダ>/書く中身/テストケース-<工程>-仮を決めた版-<番号>.json(書いたとき。書く中身のフォルダは、いつも作る)と、<出力先のフォルダ>/テストケース-<工程>-仮を決めた版-<番号>.json(同じ中身。変更なしのときは書かない)。標準出力に新しい版のファイル名、新しい版のパス、新しい版の番号、テスト仕様書の HTML のパス、変更なし、置き換えた欄の件数を持つ JSON を 1 つ。止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は新しい版を作ったか、変更なしと決めた。1 は読めない、決めた仮が節にない、書けないのどれか。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { checkFileShape } from './hash-provisional.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const args = process.argv.slice(2);
if (args.length !== 3) stop(2, '引数が 3 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/make-new-version.mjs" "<テストケースの JSON>" "<一時フォルダ>" "<出力先のフォルダ>" の形で、もう一度実行する。');
const [jsonPath, tmp, outDir] = args;
const readJson = (p, what) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return stop(1, `${what} ${p} を JSON として読めない(${e.code ?? e.message})。`, 'ファイルの場所と中身を確かめてから、もう一度実行する。');
  }
};
const data = readJson(jsonPath, 'テストケースの JSON');
checkFileShape('決めた値の一覧', path.join(tmp, '決めた値の一覧.json'));
const decided = readJson(path.join(tmp, '決めた値の一覧.json'), '決めた値の一覧')['決めた値'] ?? [];
const rows = data?.['節']?.['仮に決めた点'];
if (!Array.isArray(rows)) stop(1, 'テストケースの JSON に 節.仮に決めた点 がない。', 'テストケースの JSON の形を確かめてから、もう一度実行する。');

let replaced = 0;
const TAIL = '(テストのために決めた値)';
// 仮-1 が仮-10 の先頭に当たらないように、番号の直後が数字でないときだけ当てる。
const wordOf = (n) => new RegExp(`仮-${n}(?!\\d)`, 'g');
const replaceWord = (text, d) => {
  if (typeof text !== 'string') return text;
  // 決めた値の「$」が置き換えの特別な記号として読まれないよう、文字列でなく関数で置き換える。
  return text.replace(wordOf(d['仮の番号']), () => { replaced += 1; return `${d['決めた値']}${TAIL}`; });
};

for (const d of decided) {
  const row = rows.find((r) => r['番号'] === d['仮の番号']);
  if (!row) stop(1, `決めた値の仮の番号 ${d['仮の番号']} が、節.仮に決めた点 にない。`, '決めた値の一覧と、テストケースの JSON の節の仮の番号を確かめてから、もう一度実行する。');
}
for (const tc of data['テストケース'] ?? []) {
  for (const d of decided) {
    const n = d['仮の番号'];
    const pre = tc['前提条件'] ?? {};
    for (const key of Object.keys(pre)) {
      const part = pre[key];
      if (!part || typeof part !== 'object') continue;
      for (const f of Object.keys(part)) if (typeof part[f] === 'string') part[f] = replaceWord(part[f], d);
      if (Array.isArray(part['仮の番号']) && part['仮の番号'].includes(n)) {
        part['仮の番号'] = part['仮の番号'].filter((x) => x !== n);
        if (key === '開始する画面' && part['URL'] === '' && part['仮の番号'].length === 0) { part['URL'] = d['決めた値']; replaced += 1; }
      }
    }
    tc['準備'] = replaceWord(tc['準備'], d);
    for (const s of tc['手順'] ?? []) { s['手順'] = replaceWord(s['手順'], d); s['期待結果'] = replaceWord(s['期待結果'], d); }
  }
}
for (const d of decided) {
  const row = rows.find((r) => r['番号'] === d['仮の番号']);
  if (typeof row['仮に決めた中身'] === 'string' && row['仮に決めた中身'].startsWith('決めた: ')) continue;
  row['仮に決めた中身'] = `決めた: ${d['決めた値']}(決めた人: ${d['決めた人']}、決めた日: ${d['決めた日']}。テストのために決めた値)`;
}

// 新しい版の番号: 同じ工程の「テストケース-<工程>-仮を決めた版-<番号>.json」の最大の番号の次にし、なければ 1 にする。
// 元のテストケースの JSON の名前(番号なし、結果入り)は、designing-black-box-test-cases が使う名前なので数えない。
const stage = data['工程'];
// 工程の名前に正規表現の記号があっても、字そのものとして当てるため、記号の前に逆スラッシュを付ける。
const own = new RegExp(`^テストケース-${stage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-仮を決めた版-(\\d+)\\.json$`);
// 末尾の「/」の有無で出力先のパスが 2 通りにならず、パスをつなぐときに「//」にもならないよう、末尾の「/」を除く。
const outBase = outDir.replace(/\/$/, '');
let max = 0;
let maxPath = null; // 最大の番号の版のパス(出力先のフォルダと JSON があるフォルダの両方から数える)
for (const dir of new Set([outBase, path.dirname(jsonPath)])) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* ないフォルダは数えない */ }
  for (const name of names) {
    const m = own.exec(name);
    if (m && Number(m[1]) > max) { max = Number(m[1]); maxPath = path.join(dir, name); }
  }
}
const text = `${JSON.stringify(data, null, 2)}\n`;
// 最大の番号の版が出力先のフォルダにあり、中身が 1 字も違わないときは、書かずに、その版を新しい版とする(最終出力は、出力先のフォルダに置くため)
let same = false;
if (maxPath && path.dirname(maxPath) === path.normalize(outBase)) { try { same = fs.readFileSync(maxPath, 'utf8') === text; } catch { same = false; } }
const number = same ? max : max + 1;
const name = `テストケース-${stage}-仮を決めた版-${number}.json`;
const draft = path.join(tmp, '書く中身', name);
// 標準出力のパスの区切りを OS によらず「/」にそろえるため、区切りを置き換える。
const target = same ? maxPath.split(path.sep).join('/') : `${outBase}/${name}`;
try {
  fs.mkdirSync(path.dirname(draft), { recursive: true });
  if (!same) {
    fs.writeFileSync(draft, text);
    fs.mkdirSync(outBase, { recursive: true });
    fs.writeFileSync(target, text);
  }
} catch (e) {
  stop(1, `${draft} か ${target} を書けない(${e.code ?? e.message})。`, '一時フォルダと出力先のフォルダの権限を確かめてから、もう一度実行する。');
}
const htmlPath = `${outBase}/テスト仕様書-${stage}-仮を決めた版-${number}.html`;
console.log(JSON.stringify({ '新しい版のファイル名': name, '新しい版のパス': target, '新しい版の番号': number, 'テスト仕様書の HTML のパス': htmlPath, '変更なし': same, '置き換えた欄の件数': replaced }));
