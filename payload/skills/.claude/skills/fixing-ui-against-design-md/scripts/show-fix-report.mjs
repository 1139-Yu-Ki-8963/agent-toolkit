#!/usr/bin/env node
// 目的: 直しの案の JSON と確かめのコマンドの結果から、step 3-17 の直しの報告(成果物の表示)を作って標準出力に出す。表示の行の決まりは assets/手順の進め方/直しの報告.md。表示を出したあとに、結果のフォルダの直下が、突き合わせのスキルとこのスキルの書く名前だけを持つことを確かめる
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'(配列の要素は {"command": "<コマンド>", "code": <終了コード>}。実行しなかったときは [])
// 読むもの: <一時フォルダのパス>/直しの案.json、写真の一覧.json と 写真の判定.json と 選んだ指摘.json と 残った箇所.json(あるときだけ)。形の確かめのための references/ の 直しの案.schema.json、写真の一覧.schema.json、写真の判定.schema.json、選んだ指摘.schema.json、残った箇所.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。直しの案.json の folder が指す結果のフォルダの直下の名前。部品の checked-json.js
// 書くもの: なし(標準出力に直しの報告の行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は表示を出し、結果のフォルダの直下が決まった名前だけだった。5 は、表示を出したが、結果のフォルダの直下に、どのスキルの出力でもないファイルかフォルダがあるか、結果のフォルダの中身を読めない。2 は呼び出しの誤りか、直しの案の JSON を読めないか、写真の一覧.json か 写真の判定.json か 選んだ指摘.json か 残った箇所.json があるのに読めないか、どれかが形に合わないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { onUnexpected, readChecked, stop } from './checked-json.js';

onUnexpected('show-fix-report.mjs');
const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/show-fix-report.mjs" "<一時フォルダのパス>" --checks \'<JSON の配列>\' の形で、もう一度実行する。';
const argv = process.argv.slice(2);
if (argv.length !== 3 || argv[1] !== '--checks') stop(2, 'show-fix-report.mjs の引数が、一時フォルダのパスと --checks の値の形でない。', USAGE);
const [tmp, , checksText] = argv;
let checks;
try { checks = JSON.parse(checksText); } catch { checks = null; }
if (!Array.isArray(checks) || checks.some((c) => !c || typeof c.command !== 'string' || !Number.isInteger(c.code))) stop(2, '--checks の値が、command と code を持つ要素の JSON の配列でない。', USAGE);
const planPath = path.join(tmp, '直しの案.json');
const p = readChecked(planPath, '直しの案', { next: 'step 3-2 から、もう一度返事をする。' });
const arr = (x) => (Array.isArray(x) ? x : []);
// 一覧の値は、読点で区切り、0 件のときは「なし」と書く(全スキル共通の決まりの「2. チャットへの表示の書式」)。
const join = (xs) => (xs.length ? xs.join('、') : 'なし');
// 写真の確かめの状態。写真の一覧.json がないときは、写真の確かめの準備をしていない
const readOpt = (name, next) => { const file = path.join(tmp, `${name}.json`); return fs.existsSync(file) ? readChecked(file, name, { next }) : null; };
const photos = readOpt('写真の一覧', 'もう一度返事をする。');
const judged = readOpt('写真の判定', 'step 3-12 の写真の判定から、もう一度実行する。');
const reverted = new Set(arr(photos?.元に戻した番号));
const revertedFiles = arr(photos?.元に戻したファイル);
const allFixes = p.files.flatMap((f) => arr(f.fixes).map((x) => ({ ...x, file: f.file, guessed: f.guessed === true })));
// 元に戻した指摘は、直した指摘に数えない
const fixes = allFixes.filter((x) => !reverted.has(x.number));
const wrote = p.files.some((f) => f.status === '書く');
const checked = wrote && photos !== null && photos.確かめる === true;
const unchecked = wrote && !checked;
const out = [];
// 変更の組が 2 つ以上のファイルにまたがる指摘は、ファイルごとに fixes に入るので、番号は 1 回ずつ並べる。
const fixedNumbers = new Set(fixes.map((x) => x.number));
const fixedList = [...fixedNumbers].join('、');
// 1 行目だけを読んだ人が、見た目まで確かめ終わったと読まないように、写真で決まらなかった画面があることを 1 行目に出す
const undecided = checked && arr(judged?.判定).some((j) => j.判定 === '決まらない');
const unopened = checked && photos.開けなかった画面.length > 0;
out.push(fixes.length ? `${fixedList} を直しました${unchecked ? '(写真で確かめていない)' : undecided ? '(写真で決まらなかった画面がある)' : unopened ? '(写真で確かめていない画面がある)' : ''}。` : '直した指摘は 0 件です。');
for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}${x.guessed ? '(推し量ったファイル)' : ''}`);
// 画面の写真の確かめの結果を出す。
if (unchecked) out.push(`直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: ${photos === null ? '写真の確かめの準備をしていない' : photos.理由 ?? '理由不明'}`);
if (checked) {
  // 写真を撮った組を、画面ごとに 1 つにまとめて「<画面のパス>(幅 <幅>、<幅>)」の形にする
  const grouped = (rows) => join([...new Set(rows.map((r) => r.画面のパス))].map((s) => `${s}(幅 ${join([...new Set(rows.filter((r) => r.画面のパス === s).map((r) => r.幅))])})`));
  const shotsOf = (match) => join(photos.画面.filter(match).flatMap((s) => [s.前の写真, s.後の写真]).filter(Boolean));
  const at = (j) => shotsOf((s) => s.画面のパス === j.画面のパス && s.幅 === j.幅);
  const rows = arr(judged?.判定);
  const ok = rows.filter((j) => j.判定 === '直したあとの見た目のとおり');
  // 写真を撮っていない画面も確かめたように読めないように、撮った画面を先に出す
  out.push(`写真を撮った画面: ${grouped(photos.画面)}。ほかの画面の写真は撮っていない。`);
  if (ok.length) out.push(`写真で確かめた画面(直したあとの見た目のとおり): ${grouped(ok)}`);
  if (reverted.size) out.push(`写真で崩れていたため、元に戻した指摘: ${join([...reverted])}。戻したファイル: ${join(revertedFiles)}`);
  for (const j of rows.filter((x) => x.判定 === '崩れている')) out.push(`崩れている: ${j.画面のパス}(幅 ${j.幅}。${j.比べた所})。理由: ${j.理由}。写真: ${at(j)}`);
  for (const s of photos.直したあとに開けなかった画面) out.push(`崩れている: ${s.画面のパス}。理由: ${s.理由}。写真: ${shotsOf((x) => x.画面のパス === s.画面のパス)}`);
  for (const j of rows.filter((x) => x.判定 === '決まらない')) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${j.画面のパス}(幅 ${j.幅}。${j.比べた所})。理由: ${j.理由}。写真: ${at(j)}`);
  for (const s of photos.開けなかった画面) out.push(`写真で確かめていない画面: ${s.画面のパス}。理由: ${s.理由}`);
  const outside = photos.写真で確かめない番号.filter((n) => fixedNumbers.has(n));
  if (outside.length) out.push(`写真で確かめていない指摘: ${join(outside)}`);
  if (photos.反映されていない疑い) out.push(`直しが画面に反映されていない疑いがある。反映の方法: ${photos.反映の方法 ?? '未記入'}`);
  const again = photos.戻したあとの記録;
  if (again?.理由) out.push(`元に戻したあとの画面を記録できなかった。理由: ${again.理由}`);
  for (const s of arr(again?.開けない画面)) out.push(`元に戻したあとも開けない画面(人に確かめてもらう): ${s.画面のパス}。理由: ${s.理由}`);
  if (photos.レポート) out.push(`直す前と直したあとのレポート: ${photos.レポート}`);
  if (again?.レポート) out.push(`元に戻したあとのレポート: ${again.レポート}`);
}
if (photos?.証跡のフォルダ) out.push(`写真の置き場: ${photos.証跡のフォルダ}`);
// 指摘の行の範囲の中に直していない同じ文があるときは、ユーザーに決めてもらう。直した番号だけを出す(元に戻した番号は出さない)。
const left = readOpt('残った箇所', 'step 3-2 から、もう一度返事をする。') ?? [];
for (const x of left.filter((y) => fixedNumbers.has(y.number))) out.push(`指摘 ${x.number} は 1 か所だけを直しました。範囲(直す前の ${x.line}〜${x.line_end} 行目)の ${x.file} の ${join(x.rest)} 行目(直す前の行の番号)に同じ文が残っています。直すかどうかを決めてください。`);
const firstPlan = arr(p.no_recommended).filter((n) => fixedNumbers.has(n));
if (firstPlan.length) out.push(`勧める案が指摘の一覧にないため案 1 で直した指摘: ${join(firstPlan)}`);
out.push(`変更なし(直し済み)のファイル: ${join(p.files.filter((f) => f.status === '変更なし').map((f) => f.path))}`);
out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
out.push(`直さないと決めた箇所の一覧に入れた指摘: ${join(arr(p.skip))}`);
// 調べ直しを頼む 4 行は、checking-ui-against-design-md が読む依頼の文なので、直したファイルが 0 件のときも出す。
out.push('調べ直すときは、次の文で頼んでください。');
out.push(`${p.folder} を調べ直して。`);
out.push(`プロジェクトのフォルダ: ${p.project}`);
out.push(`直したファイル: ${join(p.files.filter((f) => f.status === '書く' && !revertedFiles.includes(f.path)).map((f) => f.path))}`);
// 直す前の文が見つからない指摘は、画面のファイルは決まっているので、画面のファイルを決められない指摘と分けて出す。
const NOT_FOUND = '直す前の文も直した後の文もファイルにない';
const LIMIT_REASON = '入力の上限の値は人が決める';
// 案のとおりに書くと崩れるか壊れる指摘も、画面のファイルは決まっているので、分けて出す。
const BREAK_REASONS = ['直した後の文がつり合いを崩す', '査読で見つかった問題を直せない'];
const stale = p.unresolved.filter((u) => u.reason === NOT_FOUND);
const limited = p.unresolved.filter((u) => u.reason === LIMIT_REASON);
const breaking = p.unresolved.filter((u) => BREAK_REASONS.includes(u.reason));
const unknown = p.unresolved.filter((u) => u.reason !== NOT_FOUND && u.reason !== LIMIT_REASON && !BREAK_REASONS.includes(u.reason));
const skipHow = (us) => `直さないときは、「${Math.min(...us.map((u) => u.number))} は直さない(理由)」の形で、番号と理由を返事に書いてください。`;
const selected = readOpt('選んだ指摘', 'step 3-1 から、もう一度返事をする。');
const valueNeeded = arr(selected?.value_needed);
if (valueNeeded.length) {
  out.push(`入力の上限の値が要るため、直していない指摘: ${join(valueNeeded)}`);
  out.push(`直すときは、値を決めて「${valueNeeded[0]} は (値) で直して」の形で返事をしてください。`);
}
if (arr(selected?.manual_needed).length) out.push(`値の決まらない箇所を手で直すため、直していない指摘: ${join(selected.manual_needed)}`);
if (stale.length) {
  out.push('直す前の文がファイルに見つからず、直していない指摘があります。');
  for (const u of stale) out.push(`${u.number}. ${u.where}。理由: ${u.reason}`);
  out.push(`直すときは、上の文で調べ直してから、調べ直しの結果の番号で返事をしてください。${skipHow(stale)}`);
}
if (limited.length) {
  out.push('入力の上限は値を人が決めるため、直していない指摘があります。');
  for (const u of limited) out.push(`${u.number}. ${u.where}。理由: ${u.reason}`);
  out.push(`直すときは、上限の値を決めて直してください。${skipHow(limited)}`);
}
if (breaking.length) {
  out.push('案のとおりに書くと崩れるか壊れるため、直していない指摘があります。');
  for (const u of breaking) out.push(`${u.number}. ${u.where}。理由: ${u.reason}`);
  out.push(`直すときは、直し方を決めて、画面のファイルを手で直してください。${skipHow(breaking)}`);
}
if (unknown.length) {
  out.push('画面のファイルを決められず、直していない指摘があります。');
  for (const u of unknown) out.push(`${u.number}. ${u.url}(幅 ${join(arr(u.width))})の ${u.where}。推し量ったファイル: ${u.guessed_file}。理由: ${u.reason}`);
  out.push(`直すときは、画面のファイルを決めて直してください。${skipHow(unknown)}`);
}
console.log(out.join('\n'));
// 最終出力の表は、ほかのスキルのファイルと並ぶ結果のフォルダの直下を、共通の確かめの対象の外とする。このスキルが置いた余分なファイルを見つけるため、ここで直下の名前を確かめる
// 直しの写真 は、前の版のスキルが写真を置いたフォルダで、前の版が直した結果のフォルダに残る
const KNOWN = new Set(['.gitignore', '指摘の一覧.json', '指摘の一覧.html', '直した行.json', '直す指摘の選択.json', '直しの写真']);
// 調べ直しのフォルダは、回の数で名前が増えるため、名前の形で見分ける。.DS_Store は、macOS の Finder がフォルダを開くだけで作るため、数えない
const known = (name) => KNOWN.has(name) || name === '.DS_Store' || /^調べ直し-\d+$/.test(name);
if (fs.existsSync(p.folder)) {
  let names;
  try { names = fs.readdirSync(p.folder); } catch (e) { stop(5, `結果のフォルダ ${p.folder} の中身を読めない(${e.message})。`, '結果のフォルダの権限を確かめる。直しは、上の報告のとおり済んでいる。'); }
  // フォルダの読み取りの順は環境で変わるので、理由の行の並びがいつも同じになるように並べる
  const strange = names.filter((n) => !known(n)).sort();
  if (strange.length) stop(5, `結果のフォルダ ${p.folder} の直下に、スキルの出力でないものがある(${strange.join('、')})。`, '自分で置いたファイルは、ほかのフォルダへ移す。覚えのないファイルは、中身を確かめてから消す。直しは、上の報告のとおり済んでいる。');
}
process.exit(0);
