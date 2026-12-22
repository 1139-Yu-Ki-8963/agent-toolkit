#!/usr/bin/env node
// 目的: 候補の目録、候補の指定、候補の選び直し、前の回の候補から、調べる候補の番号の一覧と選び方を、決まった順で 1 通りに決めて出す
// 引数: '<JSON>'(欄: 候補の目録[{番号, 名前, 出典, 中身の濃さ}]、候補の指定[文字列]、候補の選び直し(選び直す か 選び直さない)、前の回の候補(null か [{名前, 出典}]))か、--input-file "<JSON のファイルのパス>"
// 読むもの: 引数の JSON か --input-file のファイル
// 書くもの: なし(標準出力に、選んだ候補と選び方と、候補の指定に当たる候補がなかったときだけ補足を持つ JSON を 1 行で出す)
// 終了コード: 0 は決めた。2 は引数か JSON の誤り(標準エラーに「理由:」と「ユーザーが次にすること:」の 2 行)
import fs from 'node:fs';

const fail = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(2); };
const argv = process.argv.slice(2);
let text;
if (argv[0] === '--input-file' && argv.length === 2) {
  try { text = fs.readFileSync(argv[1], 'utf8'); } catch (e) { fail(`入力のファイル ${argv[1]} を読めない`, 'スキルの手順の誤りとして、チャットで AI に伝える'); }
} else if (argv.length === 1) text = argv[0];
else fail('引数が、<JSON> か --input-file "<JSON のファイルのパス>" の形でない', 'スキルの手順の誤りとして、チャットで AI に伝える');
let input;
try { input = JSON.parse(text); } catch (e) { fail('入力が JSON として読めない', 'スキルの手順の誤りとして、チャットで AI に伝える'); }
const list = input['候補の目録'];
const words = input['候補の指定'];
const redo = input['候補の選び直し'];
const prev = input['前の回の候補'];
const bad = !Array.isArray(list) || !Array.isArray(words) || !['選び直す', '選び直さない'].includes(redo) || !(prev === null || Array.isArray(prev))
  || list.some(c => !c || typeof c['番号'] !== 'string' || typeof c['名前'] !== 'string' || typeof c['出典'] !== 'string' || !['決まりまで書かれている', '一部だけ', '名前だけ'].includes(c['中身の濃さ']));
if (bad) fail('入力の欄(候補の目録、候補の指定、候補の選び直し、前の回の候補)の形が違う', 'スキルの手順の誤りとして、チャットで AI に伝える');

// 選び方は、節「今回の状態」の欄「調べた候補」の決まった値のままにし、指定に当たる候補がなかったことは、欄「補足」に分けて出す
const out = (nums, how, note) => { process.stdout.write(JSON.stringify(Object.assign({ 選んだ候補: nums, 選び方: how }, note ? { 補足: note } : {})) + '\n'); process.exit(0); };
if (list.length === 0) out([], '候補がない');

let suffix = '';
if (words.length > 0) {
  // 「候補-<数>」か「<英字>-<数>」(シナリオの ID など)の形の語は、番号の数が同じ候補だけに当てる(頭の 0 は数に含めない)。ほかの語は、番号と名前への部分一致で当てる
  const matches = (c, w) => {
    const m = w.match(/^(?:候補|[A-Za-z]+)-(\d+)$/);
    if (!m) return `${c['番号']} ${c['名前']}`.includes(w);
    const n = c['番号'].match(/(\d+)$/);
    return n !== null && Number(n[1]) === Number(m[1]);
  };
  const hit = list.filter(c => words.some(w => matches(c, w)));
  if (hit.length > 0) out(hit.map(c => c['番号']), '依頼の文面で指定した');
  suffix = `(候補の指定「${words.join('」「')}」に当たる候補がない)`;
}
if (prev !== null && redo === '選び直さない') {
  // 同じ名前の候補を先に当て、なければ、前後の空白を除いた出典が同じ候補を当てる(名前の決まりだけが変わったときも引き継ぐため)
  const matched = prev.map(p => list.find(c => c['名前'] === p['名前']) || list.find(c => c['出典'].trim() === String(p['出典']).trim()));
  if (matched.every(Boolean)) {
    const nums = new Set(matched.map(c => c['番号']));
    out(list.filter(c => nums.has(c['番号'])).map(c => c['番号']), '前の回の選択を引き継いだ', suffix);
  }
}
const withRules = list.filter(c => c['中身の濃さ'] !== '名前だけ');
if (withRules.length > 0) out(withRules.map(c => c['番号']), '決まりを持つ候補のすべて', suffix);
out(list.map(c => c['番号']), 'すべての候補', suffix);
