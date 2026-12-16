#!/usr/bin/env node
// 目的: 成果物の表示を作って標準出力に出す。incomplete は step 2-16 の未完了の表示を、end は step 7-9 の終わりの条件の結果を出す。表示の行の決まりは assets/進め役/結果の表示.md
// 引数: incomplete "<ID>: <呼び名>"...(step 2-8 の check-preparation-gates.mjs の出力の行「当たる利用者のいない呼び名の行: <ID>: <呼び名>」の「当たる利用者のいない呼び名の行: 」のあとの字)か、end "<一時フォルダのパス>" [--set <値の名前>=<値>]...(--set は、進め役の値に追加する値。値が [ か { で始まるときは JSON として読む。値のファイルは書き換えない)
// 読むもの: end のときは、<一時フォルダのパス>/進め役の値.json(e2e のフォルダ、工程、準備の検査の結果、終わりの条件のコマンドの結果、結果のファイルのパス、レポートのパス、書いたファイルとフォルダ)、<e2e のフォルダ>/cases/<工程>/突き合わせ.md の表「テストケースの修正の提案」の列「根拠」と「承認」と「ID」、count-result-values.mjs の出力(子のプロセスで実行する)
// 書くもの: なし(標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は表示を出した。1 は結果のファイルの値を数えられないか、突き合わせを読めない。2 は呼び出しの誤りか、値のファイルを読めないか、要る値がない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = 'automating-e2e-test-execution';
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const list = (x) => (Array.isArray(x) ? x : x === undefined || x === null || x === '' ? [] : [x]);
const [mode, ...rest] = process.argv.slice(2);

if (mode === 'incomplete') {
  if (rest.length === 0) stop(2, '未完了の表示のスクリプトに、当たる利用者のいない呼び名の行が渡されていない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" incomplete "<ID>: <呼び名>"... の形で、もう一度実行する。');
  const out = [`未完了: ${SKILL}`];
  for (const row of rest) {
    // 行は「<ID>: <呼び名>」の形。呼び名がコロンを持つときのため、最初のコロンで分ける。
    const m = String(row).match(/^([^:]+):\s*(.+)$/);
    if (!m) stop(2, `行 ${row} が「<ID>: <呼び名>」の形でない。`, 'step 2-8 の出力の行「当たる利用者のいない呼び名の行: <ID>: <呼び名>」の、頭の語のあとの字を渡す。');
    out.push(`- ${m[1].trim()}: テストを書かず、実行していない(呼び名「${m[2].trim()}」に当たる利用者が secrets/users.env にも secrets/generated.env にもない)`);
  }
  out.push('- ユーザーが次にすること: secrets/users.env に、_ROLE がその呼び名の利用者の 3 行(E2E_USER_<名前>_ID、_ROLE、_PASSWORD)を置くか、setting-up-e2e-test-data でテスト専用の利用者を追加して、setting-up-e2e-test-data から実行し直してから、もう一度依頼する');
  console.log(out.join('\n'));
  process.exit(0);
}

if (mode !== 'end' || !rest[0]) stop(2, '表示のスクリプトの呼び出しが誤っている(1 つ目の引数が incomplete か end でないか、end の一時フォルダのパスがない)。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" end "<一時フォルダのパス>" の形で、もう一度実行する。');
const [tmp, ...sets] = rest;
let v;
try { v = JSON.parse(fs.readFileSync(path.join(tmp, '進め役の値.json'), 'utf8')); } catch { stop(2, `${tmp}/進め役の値.json を読めない。`, '進め役の next.mjs を step 7-5 まで実行してから、もう一度実行する。'); }
for (let i = 0; i < sets.length; i++) {
  if (sets[i] !== '--set' || !sets[i + 1] || !sets[i + 1].includes('=')) stop(2, `引数 ${sets[i]} を読めない。`, '--set <値の名前>=<値> の形で渡して、もう一度実行する。');
  const kv = sets[++i];
  const k = kv.slice(0, kv.indexOf('='));
  const s = kv.slice(kv.indexOf('=') + 1);
  if (/^[[{]/.test(s)) { try { v[k] = JSON.parse(s); } catch { stop(2, `--set ${k} の値が [ か { で始まるのに、JSON として読めない。`, `--set ${k}=<JSON> の形で渡し直す。`); } } else v[k] = s;
}
const need = ['e2e のフォルダ', '工程', '準備の検査の結果', '終わりの条件のコマンドの結果', '結果のファイルのパス', 'レポートのパス'];
const missing = need.filter((k) => v[k] === undefined || v[k] === null || v[k] === '');
if (missing.length > 0) stop(2, `進め役の値に ${missing.join('、')} がない。`, '進め役の next.mjs を step 7-5 まで実行し、足りない値を --set で渡してから、もう一度実行する。');
const e2e = v['e2e のフォルダ'];
const stage = v['工程'];
const out = ['**終わりの条件の結果**'];
const written = list(v['書いたファイルとフォルダ']).map(String);
// 結果のファイルとレポートは、進め役が書いたので、実行者が渡した一覧になくても追加する(パスは e2e のフォルダからのパスなので、e2e のフォルダをつなぐ)。
for (const p of [v['結果のファイルのパス'], v['レポートのパス']].map((x) => path.join(e2e, String(x)))) if (!written.includes(p)) written.push(p);
out.push(`- 書いたファイルとフォルダ: ${written.length ? written.join('、') : 'なし'}`);
// 準備の検査と終わりの条件の行は、スクリプトが出した「<頭の語> <名前>: 終了コード <値>」の行だけを、出した順に写す。
for (const l of list(v['準備の検査の結果']).map(String).filter((x) => /^準備の検査 .+: 終了コード \d+$/.test(x))) out.push(`- ${l}`);
for (const l of list(v['終わりの条件のコマンドの結果']).map(String).filter((x) => /^終わりの条件 .+: 終了コード \d+$/.test(x))) out.push(`- ${l}`);

// 結果の値ごとの件数は、count-result-values.mjs が数えた行「- 結果の件数: …」をそのまま写す。
const count = spawnSync(process.execPath, [path.join(HERE, 'count-result-values.mjs'), v['結果のファイルのパス']], { encoding: 'utf8', cwd: e2e });
const countLine = (count.stdout ?? '').split('\n').find((l) => l.startsWith('- 結果の件数: '));
if (count.status !== 0 || !countLine) {
  const why = (count.stderr ?? '').split('\n').filter(Boolean);
  console.error(why.join('\n'));
  stop(1, `結果のファイルの列「結果(合格、不合格、保留)」の値ごとの行の数を数えられない(${why.find((l) => l.startsWith('理由: '))?.slice(4) ?? why[0] ?? '出力なし'})。`, '結果のファイルの列「結果(合格、不合格、保留)」の値を確かめてから、もう一度依頼する。');
}
out.push(countLine);

// 表「テストケースの修正の提案」は、突き合わせの見出し「テストケースの修正の提案」のあとの表。数と ID と判定者の答えだけを出し、元の文と直す案の字は出さない。
const matchPath = path.join(e2e, 'cases', stage, '突き合わせ.md');
let rows = [];
try {
  const lines = fs.readFileSync(matchPath, 'utf8').split(/\r?\n/);
  const h = lines.findIndex((l) => /^#+ .*テストケースの修正の提案/.test(l));
  const tbl = [];
  for (let i = h + 1; h >= 0 && i < lines.length && !/^#/.test(lines[i]); i++) if (lines[i].trim().startsWith('|')) tbl.push(lines[i]);
  const cells = (l) => l.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
  const head = cells(tbl[0] ?? '|');
  rows = tbl.slice(2).map((l) => Object.fromEntries(head.map((k, j) => [k, cells(l)[j] ?? ''])));
} catch { stop(1, `${matchPath} を読めない。`, 'ファイルの権限を確かめてから、もう一度依頼する。'); }
out.push(`- テストケースの修正の提案: ${matchPath}(承認が空の行 ${rows.filter((r) => (r.承認 ?? '') === '').length} 件)`);
for (const r of rows.filter((x) => String(x.根拠 ?? '').startsWith('判定が割れたまま') && x.承認 !== 'する')) {
  // 判定者ごとの答えは、根拠の頭の「判定が割れたまま(判定者 1: はい、…)」の括弧の中。
  const m = String(r.根拠).match(/^判定が割れたまま[((]([^))]*)[))]/);
  out.push(`- 判定が割れたまま: ${r.ID}(${m ? m[1] : 'なし'})。判定者を追加しても多数が決まらないので、保留(テストケースの修正の提案がある)にした`);
}
console.log(out.join('\n'));
process.exit(0);
