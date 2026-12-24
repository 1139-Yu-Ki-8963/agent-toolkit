#!/usr/bin/env node
// 目的: 直しの案の JSON と確かめのコマンドの結果から、step 3-14 の直しの報告(成果物の表示)を作って標準出力に出す。表示の行の決まりは assets/手順の進め方/直しの報告.md
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'(配列の要素は {"command": "<コマンド>", "code": <終了コード>}。実行しなかったときは [])
// 読むもの: <一時フォルダのパス>/直しの案.json、写真の一覧.json と 写真の判定.json と 選んだ指摘.json と 残った箇所.json(あるときだけ)
// 書くもの: なし(標準出力に直しの報告の行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、直しの案の JSON を読めないか、形が違うか、残った箇所.json があるのに読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/show-fix-report.mjs" "<一時フォルダのパス>" --checks \'<JSON の配列>\' の形で、もう一度実行する。';
const argv = process.argv.slice(2);
if (argv.length !== 3 || argv[1] !== '--checks') stop(2, 'show-fix-report.mjs の引数が、一時フォルダのパスと --checks の値の形でない。', USAGE);
const [tmp, , checksText] = argv;
let checks;
try { checks = JSON.parse(checksText); } catch { checks = null; }
if (!Array.isArray(checks) || checks.some((c) => !c || typeof c.command !== 'string' || !Number.isInteger(c.code))) stop(2, '--checks の値が、command と code を持つ要素の JSON の配列でない。', USAGE);
const planPath = path.join(tmp, '直しの案.json');
let p;
try { p = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
const arr = (x) => (Array.isArray(x) ? x : []);
if (!p || typeof p.folder !== 'string' || typeof p.project !== 'string' || !Array.isArray(p.files) || !Array.isArray(p.unresolved)) stop(2, `${planPath} が、folder、project、files、unresolved を持つ直しの案の JSON の形でない。`, 'step 3-2 から、もう一度返事をする。');
// 一覧の値は、読点で区切り、0 件のときは「なし」と書く(全スキル共通の決まりの「2. チャットへの表示の書式」)。
const join = (xs) => (xs.length ? xs.join('、') : 'なし');
// 写真の確かめの状態。写真の一覧.json がないときは、写真の確かめの準備をしていない
const readOpt = (name) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8')); } catch { return null; } };
const photos = readOpt('写真の一覧.json');
const judged = readOpt('写真の判定.json');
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
out.push(fixes.length ? `${fixedList} を直しました${unchecked ? '(写真で確かめていない)' : ''}。` : '直した指摘は 0 件です。');
for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}${x.guessed ? '(推し量ったファイル)' : ''}`);
// 画面の写真の確かめの結果を出す。
if (unchecked) out.push(`直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: ${photos === null ? '写真の確かめの準備をしていない' : photos.理由 ?? '理由不明'}`);
if (checked) {
  const dir = photos.写真の保存先 ?? '写真の保存先なし';
  const shots = (s) => `${path.posix.join(dir, path.basename(s.前の写真 ?? ''))}${s.後の写真 ? ` と ${path.posix.join(dir, path.basename(s.後の写真))}` : ''}`;
  const byScreen = (path0) => arr(photos.画面).find((s) => s.画面のパス === path0);
  const rows = arr(judged?.判定);
  const ok = rows.filter((j) => j.判定 === '直したあとの見た目のとおり');
  const bad = rows.filter((j) => j.判定 === '崩れている');
  const unsure = rows.filter((j) => j.判定 === '決まらない');
  // 写真を撮っていない画面も確かめたように読めないように、撮った画面を先に出す
  out.push(`写真を撮った画面: ${join([...new Set(arr(photos.画面).map((s) => s.画面のパス))])}。ほかの画面の写真は撮っていない。`);
  if (ok.length) out.push(`写真で確かめた画面(直したあとの見た目のとおり): ${join(ok.map((j) => j.画面のパス))}`);
  if (reverted.size) out.push(`写真で崩れていたため、元に戻した指摘: ${join([...reverted])}。戻したファイル: ${join(revertedFiles)}`);
  for (const j of bad) out.push(`崩れている: ${j.画面のパス}(${j.比べた所})。理由: ${j.理由}。写真: ${byScreen(j.画面のパス) ? shots(byScreen(j.画面のパス)) : 'なし'}`);
  for (const s of arr(photos.開けなかった画面).filter((m) => /^直したあとに/.test(m.理由))) out.push(`崩れている: ${s.画面のパス}。理由: ${s.理由}。写真: ${shots(byScreen(s.画面のパス) ?? {})}`);
  for (const j of unsure) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${j.画面のパス}(${j.比べた所})。理由: ${j.理由}。写真: ${byScreen(j.画面のパス) ? shots(byScreen(j.画面のパス)) : 'なし'}`);
  out.push(`写真の置き場: ${dir}`);
}
// 指摘の行の範囲の中に直していない同じ文があるときは、ユーザーに決めてもらう。直した番号だけを出す(元に戻した番号は出さない)。
const leftPath = path.join(tmp, '残った箇所.json');
let left = null;
try { left = JSON.parse(fs.readFileSync(leftPath, 'utf8')); } catch (e) { left = e.code === 'ENOENT' ? [] : null; }
if (!Array.isArray(left)) stop(2, `${leftPath} を読めないか、JSON の配列として読めない。`, 'step 3-2 から、もう一度返事をする。');
for (const x of left.filter((y) => fixedNumbers.has(y?.number))) out.push(`指摘 ${x.number} は 1 か所だけを直しました。範囲(直す前の ${x.line}〜${x.line_end} 行目)の ${x.file} の ${join(x.rest)} 行目(直す前の行の番号)に同じ文が残っています。直すかどうかを決めてください。`);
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
const selected = readOpt('選んだ指摘.json');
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
process.exit(0);
