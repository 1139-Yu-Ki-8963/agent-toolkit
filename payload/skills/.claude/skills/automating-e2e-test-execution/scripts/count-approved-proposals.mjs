#!/usr/bin/env node
// 目的: 突き合わせの表「テストケースの修正の提案」の列「承認」が「する」の行の ID と数を出し、承認が「する」の提案があるかを終了コードで伝える(step 2-6)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/突き合わせ.md(見出し「テストケースの修正の提案」の下の表の、列「ID」と「承認」だけ)
// 書くもの: なし(標準出力に「承認が「する」の行: <数> 件」と「承認が「する」の ID: <ID の一覧か なし>」の 2 行を出す。ID のほかのセルの字は出さない。終了コード 1 と 2 のときは、標準エラーに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す)
// 終了コード: 0 は承認が「する」の行が 0 件、1 は 1 件以上、2 は呼び出しの誤りか、突き合わせがないか、表か列がない
import fs from 'node:fs';
import { e2ePath } from './e2e-layout.mjs';

const PROPOSAL = 'テストケースの修正の提案';
const [stage, ...extra] = process.argv.slice(2);
// 中止するときに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を標準エラーに出して終える。
const abort = (code, reason, next) => { console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`); process.exit(code); };
const stop = (m, fix) => {
  console.error(`${m}。直し方: ${fix}`);
  abort(2, `承認を数えるスクリプトの呼び出しが誤っているか、突き合わせの表「テストケースの修正の提案」を読めない(${m})。`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度依頼する。');
};
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('呼び出しの誤り: 引数が <工程> の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/count-approved-proposals.mjs" <工程> を、<e2e のフォルダ> をカレントのフォルダにして実行する');
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。末尾の / を外すのは、ファイルの名前を / でつなぐため。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const matchPath = `${CASES}/突き合わせ.md`;
let text;
try { text = fs.readFileSync(matchPath, 'utf8'); } catch { stop(`${matchPath} を読めない`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度実行する'); }

// 行を、エスケープしていない | で区切る(write-results-md.mjs の cells の写し)。
const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
// ファイルの表を、直前の見出しの文と、列と、データの行とともに返す。コードの囲みの中は読まない(write-results-md.mjs の tables の写し)。
function tables(lines) {
  const out = [];
  let title = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // コードの囲みの中の表を数えないため、囲みの始まりと終わりの行で、囲みの中かを切り替える。
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    // 表がどの節のものかを知るため、見出しの文を次の表に付ける。
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { title = h[1].trim(); continue; }
    // 表の始まりを、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分けるため。
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ title, cols: cells(lines[i]), rows: lines.slice(i + 2, j).map(cells) });
      // 外の繰り返しが i を 1 つ進めるので、表の次の行を読み飛ばさないため。
      i = j - 1;
    }
  }
  return out;
}

const p = tables(text.split(/\r?\n/)).find((x) => x.title === PROPOSAL);
if (!p) stop(`${matchPath} に、見出し「${PROPOSAL}」の下の表がない`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する');
const id = p.cols.indexOf('ID');
const ok = p.cols.indexOf('承認');
if (id < 0 || ok < 0) stop(`${matchPath} の表「${PROPOSAL}」に、列「ID」か「承認」がない`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する');
// 承認の値は、前後の空白を除いた字が「する」と同じ行だけを数える(「しない」と空は数えない)。
const ids = p.rows.filter((r) => (r[ok] ?? '').trim() === 'する').map((r) => (r[id] ?? '').trim());
console.log(`承認が「する」の行: ${ids.length} 件`);
console.log(`承認が「する」の ID: ${ids.length ? ids.join('、') : 'なし'}`);
if (ids.length) abort(1, `突き合わせの表「テストケースの修正の提案」に、承認が「する」の提案 ${ids.join('、')} がある。このスキルは提案をどのファイルにも入れないので、このまま実行すると、人が承認した中身と違う中身を確かめることになる。`, 'designing-black-box-test-cases で元の md を直して承認し、setting-up-e2e-test-data から実行し直してから、もう一度依頼する。');
process.exit(0);
