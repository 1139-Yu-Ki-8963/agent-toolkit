#!/usr/bin/env node
// 目的: 直しの案、写真の確かめの結果、人が決める件から、直しの報告(成果物の表示)を作る。崩れが消えたかは決めず、調べ直しの頼み方を出す
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json、人が決める件.json、写真の一覧.json と 写真の判定.json(あるとき)
// 書くもの: なし(標準出力に直しの報告の行)
// 終了コード: 0 は表示を出した。2 は引数か読む JSON の誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { onUnexpected, readChecked, stop } from './checked-json.js';

onUnexpected('show-break-report.mjs');
const [tmp, flag, text] = process.argv.slice(2);
let checks = null;
try { checks = JSON.parse(text); } catch { checks = null; }
if (!tmp || flag !== '--checks' || !Array.isArray(checks) || process.argv.length !== 5) stop(2, 'show-break-report.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/show-break-report.mjs" "<一時フォルダのパス>" --checks \'<JSON の配列>\' の形で、もう一度実行する。');
const read = (name) => readChecked(path.join(tmp, `${name}.json`), name);
const maybe = (name) => (fs.existsSync(path.join(tmp, `${name}.json`)) ? read(name) : null);
const draft = read('直しの案'), chosen = read('選んだ指摘'), human = read('人が決める件');
const photos = maybe('写真の一覧'), judged = maybe('写真の判定')?.判定 ?? [];
const join = (xs) => (xs.length ? xs.join('、') : 'なし');
const back = new Set(photos?.元に戻した番号 ?? []);
const fixes = draft.files.flatMap((f) => f.fixes.map((x) => ({ ...x, file: f.file }))).filter((x) => !back.has(x.number));
const wrote = draft.files.some((f) => f.status === '書く');
const checked = wrote && photos?.確かめる === true;
const undecided = judged.filter((j) => j.判定 === '決まらない');
const note = !wrote ? '' : !checked ? '(写真で確かめていない)' : undecided.length ? '(写真で決まらなかった画面がある)' : photos.開けなかった画面.length ? '(写真で確かめていない画面がある)' : '';
const at = (s) => `${s.画面のパス}(幅 ${s.幅})`;
const out = [fixes.length ? `${join([...new Set(fixes.map((x) => x.number))])} を直しました${note}。` : '直した指摘は 0 件です。'];
for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}`);
if (wrote && !checked) out.push(`直しは書いたが、ふだんの画面が変わっていないかを写真で確かめていない(完了ではない)。理由: ${photos?.理由 ?? '写真の確かめの準備をしていない'}`);
if (checked) {
  const ok = judged.filter((j) => j.判定 === '直したあとの見た目のとおり');
  if (ok.length) out.push(`写真で確かめた画面(ふだんの画面に、意図しない変化がない): ${join(ok.map(at))}`);
  if (back.size) out.push(`ふだんの画面が崩れたため、元に戻した指摘: ${join([...back])}。戻したファイル: ${join(photos.元に戻したファイル)}`);
  for (const j of judged.filter((x) => x.判定 === '崩れている')) out.push(`崩れている: ${at(j)}。理由: ${j.理由}`);
  for (const j of undecided) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${at(j)}。理由: ${j.理由}`);
  for (const s of [...photos.直したあとに開けなかった画面, ...photos.開けなかった画面]) out.push(`写真で確かめていない画面: ${s.画面のパス}。理由: ${s.理由}`);
  if (photos.反映されていない疑い) out.push(`直しが画面に反映されていない疑いがある。反映の方法: ${photos.反映の方法 ?? '未記入'}`);
  if (photos.レポート) out.push(`直す前と直したあとのレポート: ${photos.レポート}`);
  if (photos.戻したあとの記録?.レポート) out.push(`元に戻したあとのレポート: ${photos.戻したあとの記録.レポート}`);
  if (photos.戻したあとの記録?.理由) out.push(`元に戻したあとの画面を記録できなかった。理由: ${photos.戻したあとの記録.理由}`);
}
out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
out.push(`直さないと決めた崩れの一覧に入れた指摘: ${join(draft.skip)}`);
if (chosen.left.length) out.push(`前に直さないと決めたため、直していない指摘: ${join(chosen.left)}`);
if (human.length) {
  out.push('人が決める件があります。直していません。');
  for (const x of human) out.push(`${x.number}. ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`);
}
// 呼び出し元のチェックのスキルが、調べ直しをするかを、この行で決める
out.push(`直したファイル: ${join([...new Set(fixes.map((x) => x.file))])}`);
if (fixes.length) out.push('崩れが消えたかは、まだ確かめていません。調べ直すときは、次の文で頼んでください。', `${chosen.list} の崩れが、直ったかを調べ直して。`);
console.log(out.join('\n'));
