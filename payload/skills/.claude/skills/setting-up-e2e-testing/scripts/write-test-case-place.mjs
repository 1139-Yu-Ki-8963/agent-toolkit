#!/usr/bin/env node
// 目的: 元のテストケースの md の表の形を確かめ、違反がないときだけ、元の md の絶対パスを 1 行で書いた場所のファイルを e2e のフォルダに書く。--compare のときは、書かずに今の中身と比べた結果を出す。--ask のときは、中身が同じなら書かず、ないなら書き、この実行の前からあり中身が違うなら書かずに終了コード 3 で知らせる
// 引数: [--compare か --ask] "<元の md のパス>" "<e2e のフォルダ>"(引数なしの形は、上書きしてよいと決まったあとに書く)
// 読むもの: <元の md のパス>(読むだけで、書き換えず、写しも作らない)、<e2e のフォルダ>/cases/<工程>/テストケースの場所.txt
// 書くもの: <e2e のフォルダ>/cases/<工程>/テストケースの場所.txt(--compare のときと、--ask で「同じ」か「違う」のときは書かない)。標準出力に「提案: 」の行と、「同じ: <パス>」「違う: <パス>」「ない: <パス>」「書いた: <パス>」「上書きするファイル: <パス>」の行を出す。--ask と引数なしの形で中止するときは、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す
// 終了コード: 0 は違反なし(--ask では、同じで書かなかったか、なかったので書いた)。1 は違反あり。2 は呼び出しの誤りか、読めないか書けない。3 は --ask で、場所のファイルがこの実行の前からあり中身が違う(書いていない)
// 元の md は読むだけで、書き換えず、写しも作らない。場所のファイルは <e2e のフォルダ>/cases/<工程>/テストケースの場所.txt とし、違反がないときだけ書く。
// 前提条件の形と、準備と、列「つながる前の行」の形は、人が承認した元の文なので違反にせず、「提案: 」で始まる行で出す。元が 14 列の古い形のときは、場所のファイルを書かずに止める。
import fs from 'node:fs';
import path from 'node:path';

// 列の並びを、列「結果」の新しい名前で比べるため
const RESULT = '結果(合格、不合格、保留)';
const OLD_RESULT = '結果(合格、不合格、未実施)';
// 列の位置で値を取り出す後の step が誤らないように、15 列の並びを決めるため
const COLS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', RESULT, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
// --compare は、書く前に比べる step が、表の形を確かめ、書かずに比べた結果だけを得るため
const compare = process.argv[2] === '--compare';
// --ask は、比べて書く step が、上書きの前だけユーザーに聞くため
const ask = process.argv[2] === '--ask';
const [srcPath, e2eDir, ...extra] = process.argv.slice(compare || ask ? 3 : 2);
// 中止の表示の「理由」と「ユーザーが次にすること」を、実行者が写せる 2 行で出すため(--compare は、ほかのスクリプトの部品として使うので出さない)
const reason = (code, detail) => {
  if (compare) return;
  if (!ask) { console.error(`理由: 場所のファイル ${path.join(e2eDir ?? '', 'cases', '<工程>', 'テストケースの場所.txt')} を書けない(${detail})。`); console.error(`ユーザーが次にすること: ${e2eDir} に書けるかを確かめてから、もう一度依頼する。`); return; }
  if (code === 1) { console.error(`理由: 元のテストケースの md ${srcPath} の表の形が違う(${detail})。`); console.error('ユーザーが次にすること: designing-black-box-test-cases で元のテストケースの md を直し、ユーザーが承認してから、もう一度依頼する。'); return; }
  console.error(`理由: 元のテストケースの md ${srcPath} を読めないか、場所のファイルを今の中身と比べられない(${detail})。`);
  console.error(`ユーザーが次にすること: 元のテストケースの md の 1 行目と表と、${e2eDir} を読めるかを確かめてから、もう一度依頼する。`);
};
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); reason(2, m); process.exit(2); };
if (!srcPath || !e2eDir || extra.length > 0) stop('引数の数が違う', 'node write-test-case-place.mjs [--compare か --ask] "<元の md のパス>" "<e2e のフォルダ>" の形で実行し直す');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`, 'パスと読み取りの権限を直して実行し直す'); } };
const text = read(srcPath);
const src = text.split('\n');
// 両端の | を除き、逆斜線で逃がした \| では分けずにセルにするため
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());

// 表の始めと終わりの行の番号を、見出しとともに集める。コードの囲みの中は読まない。
function tableRanges(lines) {
  const out = [];
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // ``` か ~~~ のコードの囲みの中の表を数えないため
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    // 見出しの行から節の名前を取り出し、次の表に付けるため
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    // 次の行が区切りの行の、表の見出しの行だけを表の始まりとするため
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      // 見出しの行と区切りの行を飛ばし、本体の最初の行から表の終わりを探すため
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ head, start: i, end: j - 1 });
      // 同じ表を 2 回数えないように、表の終わりまで飛ばすため
      i = j - 1;
    }
  }
  return out;
}

// 1 行目の見出し「# <工程>のテストケース」から、場所のファイルのパスに入れる工程を取り出すため
const stage = src[0].match(/^#\s+(.+)のテストケース\s*$/)?.[1];
// パスの区切りを持つ工程で、場所のファイルを e2e のフォルダの外に書かないため
if (!stage || /[/\\]/.test(stage)) stop('元の md の 1 行目が、見出し「# <工程>のテストケース」でない', 'designing-black-box-test-cases で 1 行目を「# <工程>のテストケース」の形にし、人が承認してから、もう一度依頼してもらう');
const ranges = tableRanges(src);
// designing-black-box-test-cases の形で、最初の表がテストケースの表のため
const main = ranges[0];
const kari = ranges.find((r) => r.head === '仮に決めた点');
if (!main || !kari) stop('元の md に、テストケースの表か節「仮に決めた点」の表がない', 'designing-black-box-test-cases で、2 つの表を持つ形に作り直し、人が承認してから、もう一度依頼してもらう');
if (!cells(src[main.start]).includes('つながる前の行')) stop('元の md が、列「つながる前の行」を持たない 14 列の古い形である', 'designing-black-box-test-cases で今の形(15 列)に作り直し、人が承認してから、もう一度依頼してもらう');

const errors = [];
const notes = [];
// 列の並び、ID、つながる前の行、仮に決めた点を確かめる。列「結果」は古い名前も受ける。
const head = cells(src[main.start]).map((n) => (n === OLD_RESULT ? RESULT : n));
// 見出しの行と区切りの行を除き、本体の行だけを確かめるため
const rows = src.slice(main.start + 2, main.end + 1).map(cells);
if (head.join(',') !== COLS.join(',')) errors.push(`列の並びが違う: ${head.join(',')}`);
const col = (n) => head.indexOf(n);
// 列「ID」は 15 列の並びの 1 列目のため
const ids = rows.map((r) => r[0] ?? '');
for (const id of new Set(ids)) { const n = ids.filter((x) => x === id).length; if (id === '') errors.push('ID が空の行がある'); else if (n !== 1) errors.push(`${id}: 行が ${n} 行ある(1 行のはず)`); }
for (const r of rows) {
  const pre = r[col('前提条件')] ?? '';
  const prev = r[col('つながる前の行')] ?? '';
  // 前提条件の形が「だれ: 〜。画面: 〜。データ: 〜。」でない行を、元の文なので違反にせず提案に回すため
  if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)) notes.push(`提案: ${r[0]}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でない`);
  // 前提条件が別の行の ID か「前の行」を書く行を、行ごとに読めるようにする直しの提案に回すため
  if (/([A-Za-z]+-[0-9]+|前の行)/u.test(pre)) notes.push(`提案: ${r[0]}: 前提条件が前の行を指している`);
  // つながる前の行が「なし」か「、」で並べた ID でない行を、元の文なので違反にせず提案に回すため
  if (!/^(なし|[A-Za-z]+-[0-9]+(、[A-Za-z]+-[0-9]+)*)$/u.test(prev)) notes.push(`提案: ${r[0]}: つながる前の行が「なし」か「、」で並べた ID でない`);
  // つながる前の行の ID のうち、指す先のない ID を提案に回すため
  for (const x of prev.match(/[A-Za-z]+-\d+/g) ?? []) if (!ids.includes(x)) notes.push(`提案: ${r[0]}: つながる前の行の ${x} が、この表の ID にない`);
  if ((r[col('準備')] ?? '') === '') notes.push(`提案: ${r[0]}: 準備が空`);
}
const kh = cells(src[kari.start]);
// 見出しの行と区切りの行を除き、節「仮に決めた点」の本体の行だけを見るため
for (const r of src.slice(kari.start + 2, kari.end + 1).map(cells)) {
  // 仮-番号で値を決めていない行を見つける後の step が誤らないため
  if (!/^仮-[0-9]+$/.test(r[kh.indexOf('番号')] ?? '')) errors.push(`仮に決めた点の ${r[0]}: 番号が「仮-<数>」の形でない`);
  if ((r[kh.indexOf('仮に決めた中身')] ?? '') === '') errors.push(`仮に決めた点の ${r[0]}: 仮に決めた中身が空`);
}

// 違反がないときだけ、元の md の絶対パスを場所のファイルに書き、読み直して確かめる。元の md が書き換わっていないことも確かめる。
const place = path.join(e2eDir, 'cases', stage, 'テストケースの場所.txt');
let askResult = null;
if (errors.length === 0 && (compare || ask)) {
  const abs = fs.realpathSync(srcPath);
  askResult = !fs.existsSync(place) ? 'ない' : read(place) === `${abs}\n` ? '同じ' : '違う';
  console.log(`${askResult}: ${place}`);
}
if (askResult === '違う' && ask) console.log(`上書きするファイル: ${place}`);
if (errors.length === 0 && !compare && !(ask && askResult !== 'ない')) {
  const abs = fs.realpathSync(srcPath);
  try {
    fs.mkdirSync(path.dirname(place), { recursive: true });
    fs.writeFileSync(place, `${abs}\n`);
  } catch (e) { stop(`書けない: ${place}(${e.message})`, 'e2e のフォルダの書き込みの権限を直して実行し直す'); }
  if (read(place) !== `${abs}\n`) errors.push(`${place}: 中身が、元の md の絶対パスの 1 行でない`);
  if (read(srcPath) !== text) errors.push(`${srcPath}: 確かめの間に、元の md が変わった`);
  if (errors.length === 0) console.log(`${ask ? '書いた' : '場所のファイル'}: ${place}`);
}
// 失敗の文は標準エラーに、提案の行と結果の行は標準出力に出すため
for (const e of errors) console.error(e);
for (const n of notes) console.log(n);
if (errors.length > 0) console.error(`問題あり: ${errors.length} 件(提案 ${notes.length} 件)。直し方: 上の行が挙げた箇所を、designing-black-box-test-cases で元の md の側で直し、人が承認してから、もう一度依頼してもらう`);
else console.log(`問題なし(提案 ${notes.length} 件)`);
if (errors.length > 0) reason(1, errors.join('、'));
process.exit(errors.length > 0 ? 1 : askResult === '違う' && ask ? 3 : 0);
