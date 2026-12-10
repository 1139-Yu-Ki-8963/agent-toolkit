#!/usr/bin/env node
// 目的: 突き合わせの決定の JSON から突き合わせの 2 つの表の全文を作り、前の突き合わせの写しの承認とユーザーが書いた直す案を書き込み、cases/<工程>/突き合わせ.md の今の中身と比べて、中身が違うときだけ書く。この実行の前からあり中身が違うときは、書かずに止める
// 引数: "<e2e のフォルダ>" <工程> "<突き合わせの決定の JSON>" "<元のテストケースの md>" [--yes] [--written](--yes は、上書きしてよいとユーザーが答えたあとに書く。--written は、突き合わせをこの実行で既に書いたので、上書きに数えない)
// 読むもの: <突き合わせの決定の JSON>、<e2e のフォルダ>/work/.e2e/突き合わせ-<工程>.前.md、<元のテストケースの md>(読むだけ)、<e2e のフォルダ>/cases/<工程>/突き合わせ.md(あるときだけ)
// 書くもの: <e2e のフォルダ>/cases/<工程>/突き合わせ.md。標準出力に、比べた結果(「同じ」「違う」「ない」)と、書いたかと、突き合わせの全文の JSON
// 終了コード: 0 は書いたか、中身が同じで書かなかった。3 はこの実行の前からあり中身が違う突き合わせがある(書かず、標準出力の JSON の欄「上書きするファイル」にパス)。1 は前の写しか元の md か突き合わせを読めないか、書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。2 は呼び出しの誤りか、JSON を読めないか形が違う
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [e2e, stage, jsonPath, mdPath] = argv;
const yes = argv.includes('--yes');
const already = argv.includes('--written');
if (!e2e || !stage || !jsonPath || !mdPath || [e2e, stage, jsonPath, mdPath].some((a) => a.startsWith('--'))) stop(2, '引数が足りない', 'node write-matching.mjs "<e2e のフォルダ>" <工程> "<突き合わせの決定の JSON>" "<元のテストケースの md>" [--yes] [--written] の形で実行し直す');

let r;
try { r = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { stop(2, `${jsonPath} を JSON として読めない(${e.message})`, '決める step で書いた JSON があるかを確かめてから、もう一度実行する'); }
if (!Array.isArray(r?.行) || !Array.isArray(r?.提案)) stop(2, `${jsonPath} が欄「行」と欄「提案」の配列を持たない`, '決める step で、リファレンスの「突き合わせの決定の JSON の形」の章の形で書き直す');
const readOr1 = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return stop(1, `${file} を読めない`, `${e2e}/ の読み取りの権限を確かめてから、もう一度依頼する`); } };
const prevPath = path.join(e2e, 'work', '.e2e', `突き合わせ-${stage}.前.md`);
const prevText = readOr1(prevPath);
const mdText = readOr1(mdPath);
const target = path.join(e2e, 'cases', stage, '突き合わせ.md');
const now = fs.existsSync(target) ? readOr1(target) : null;

// md の表を、直前の見出しの文とともに取り出す(準備の検査 check-e2e-setup.mjs の proposals と同じ読み方)。コードの囲みの中は読まない
function tables(text) {
  const lines = text.split('\n');
  const out = [];
  let head = '';
  let fence = false;
  // 両端の | を除き、逆斜線で逃がした \| では分けずにセルにするため
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    // 次の行が区切りの行の、表の見出しの行だけを表の始まりとするため
    if (l.trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const t = { head, cols: cells(l), rows: [] };
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { t.rows.push(cells(lines[i])); i++; }
      i--;
      out.push(t);
    }
  }
  return out;
}
const H = 'テストケースの修正の提案';
const MASK = '<パスワードの字>';
const PH = '<決める値:';
// JSON の字を表のセルに置くため、縦線を逃がし、改行を空白にする
const cell = (v) => String(v ?? '').replace(/\r?\n/g, ' ').replace(/(?<!\\)\|/g, '\\|');
const mdTable = tables(mdText)[0] ?? { cols: [], rows: [] };
const mdId = mdTable.cols.indexOf('ID');
// 元の文の <パスワードの字> は、元の md が字のまま書いたパスワードを置き換えた字なので、空でない字の並びに当たるものとして、元の md の同じ ID の行と比べる
const inMdRow = (id, from) => {
  const row = mdId < 0 ? undefined : mdTable.rows.find((x) => x[mdId] === id);
  return !!row && new RegExp(from.split(MASK).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'u').test(row.join(' | '));
};
const p = tables(prevText).find((x) => x.head === H);
const at = (row, name) => (p && p.cols.indexOf(name) >= 0 ? row[p.cols.indexOf(name)] ?? '' : '');
// 元の md で片づいた提案(元の文が元の md の同じ ID の行にない前の行)は、承認を写す元にしない
const prevRows = p ? p.rows.map((x) => ({ ID: at(x, 'ID'), 元の文: at(x, '元の文'), 直す案: at(x, '直す案'), 承認: at(x, '承認') })).filter((x) => inMdRow(x.ID, x.元の文)) : [];

const kept = [];
const proposals = r.提案.map((x) => {
  const row = { ID: cell(x.ID), 元の文: cell(x.元の文), 直す案: cell(x.直す案), 根拠: cell(x.根拠), 承認: '' };
  // ID、元の文、直す案の 3 つが同じ前の行の承認は、ユーザーが書いたものなので残す
  const same = prevRows.find((y) => y.ID === row.ID && y.元の文 === row.元の文 && y.直す案 === row.直す案);
  if (same) row.承認 = same.承認;
  // 新しい直す案が <決める値: …> を持ち、前の行でユーザーが直す案を書き直していたら、ユーザーの直す案と承認を残す
  const edited = row.直す案.includes(PH) && prevRows.find((y) => y.ID === row.ID && y.元の文 === row.元の文 && !y.直す案.includes(PH));
  if (edited) { row.直す案 = edited.直す案; row.承認 = edited.承認; }
  if (row.承認 !== '') kept.push(row.ID);
  return row;
});
// 空のセルは、雛形の例の「| |」の形にするため、空白 1 つで書く
const line = (cells) => `|${cells.map((c) => (c === '' ? ' ' : ` ${c} `)).join('|')}|`;
const body = [
  `# ${stage}の突き合わせ`,
  '',
  `テストケースの md: 場所のファイル \`cases/${stage}/テストケースの場所.txt\` が指す元の md(書き換えない)`,
  '',
  line(['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠']),
  '|---|---|---|---|---|---|---|',
  ...r.行.map((x) => line(['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'].map((k) => cell(x[k])))),
  '',
  `## ${H}`,
  '',
  line(['ID', '元の文', '直す案', '根拠', '承認']),
  '|---|---|---|---|---|',
  ...proposals.map((x) => line([x.ID, x.元の文, x.直す案, x.根拠, x.承認])),
  '',
].join('\n');

const rel = `cases/${stage}/突き合わせ.md`;
const result = now === null ? 'ない' : now === body ? '同じ' : '違う';
if (result === '違う' && !yes && !already) {
  console.log(JSON.stringify({ 上書きするファイル: [rel], 比べた結果: result }, null, 2));
  process.exit(3);
}
if (result !== '同じ') {
  try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body); } catch { stop(1, `${target} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する`); }
}
console.log(JSON.stringify({ パス: rel, 比べた結果: result, 書いた: result !== '同じ', 承認を残した提案: kept, 中身: body }, null, 2));
