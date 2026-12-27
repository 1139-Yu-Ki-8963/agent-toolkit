#!/usr/bin/env node
// 目的: 直しの案、写真の確かめの結果、人が決める件から、直しの報告(成果物の表示)を作る。ずれが消えたかは決めず、選んだ線から DESIGN.md に入れる線の案と、調べ直しの頼み方を出す
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json、選んだ指摘の中身.json、人が決める件.json、写真の一覧.json と 写真の判定.json(あるとき)
// 書くもの: なし(標準出力に直しの報告の行)
// 終了コード: 0 は表示を出した。2 は引数か読む JSON の誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { onUnexpected, readChecked, stop } from './checked-json.js';

onUnexpected('show-fix-report.mjs');
const [tmp, flag, text] = process.argv.slice(2);
let checks = null;
try { checks = JSON.parse(text); } catch { checks = null; }
if (!tmp || flag !== '--checks' || !Array.isArray(checks) || process.argv.length !== 5) stop(2, 'show-fix-report.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/show-fix-report.mjs" "<一時フォルダのパス>" --checks \'<JSON の配列>\' の形で、もう一度実行する。');
const read = (name) => readChecked(path.join(tmp, `${name}.json`), name);
const maybe = (name) => (fs.existsSync(path.join(tmp, `${name}.json`)) ? read(name) : null);
const draft = read('直しの案'), chosen = read('選んだ指摘'), human = read('人が決める件'), items = new Map(read('選んだ指摘の中身').map((x) => [x.number, x]));
const photos = maybe('写真の一覧'), judged = maybe('写真の判定')?.判定 ?? [];
const join = (xs) => (xs.length ? xs.join('、') : 'なし');
// プロジェクトのフォルダの中のパスは、そのフォルダからの相対パスで出す
const short = (p) => { const r = path.relative(chosen.project, p); return !r || r.startsWith('..') || path.isAbsolute(r) ? p : r.split(path.sep).join('/'); };
const back = new Set(photos?.元に戻した番号 ?? []);
const fixes = draft.files.flatMap((f) => f.fixes.map((x) => ({ ...x, file: f.file }))).filter((x) => !back.has(x.number));
// 報告を毎回同じ並びにするため、重なりを除いて番号の小さい順にする
const numbers = [...new Set(fixes.map((x) => x.number))].sort((a, b) => a - b);
const wrote = draft.files.some((f) => f.status === '書く');
const checked = wrote && photos?.確かめる === true;
const undecided = judged.filter((j) => j.判定 === '決まらない');
const note = !wrote ? '' : !checked ? '(写真で確かめていない)' : undecided.length ? '(写真で決まらなかった画面がある)' : photos.開けなかった画面.length ? '(写真で確かめていない画面がある)' : '';
const at = (s) => `${s.画面のパス}(幅 ${s.幅})`;
const out = [numbers.length ? `${join(numbers)} を直しました${note}。` : '直したずれは 0 件です。'];
for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}`);
if (wrote && !checked) out.push(`直しは書いたが、ほかの所が変わっていないかを写真で確かめていない(完了ではない)。理由: ${photos?.理由 ?? '写真の確かめの準備をしていない'}`);
if (checked) {
  const ok = judged.filter((j) => j.判定 === '直したあとの見た目のとおり');
  if (ok.length) out.push(`写真で確かめた画面(頼まれた項目が動き、ほかの所が前と同じ): ${join(ok.map(at))}`);
  if (back.size) out.push(`意図しない変化があったため、元に戻したずれ: ${join([...back])}。戻したファイル: ${join(photos.元に戻したファイル)}`);
  for (const j of judged.filter((x) => x.判定 === '崩れている')) out.push(`意図しない変化がある: ${at(j)}。理由: ${j.理由}`);
  for (const j of undecided) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${at(j)}。理由: ${j.理由}`);
  for (const s of [...photos.直したあとに開けなかった画面, ...photos.開けなかった画面]) out.push(`写真で確かめていない画面: ${s.画面のパス}。理由: ${s.理由}`);
  if (photos.反映されていない疑い) out.push(`直しが画面に反映されていない疑いがある。反映の方法: ${photos.反映の方法 ?? '未記入'}`);
  if (photos.レポート) out.push(`直す前と直したあとのレポート: ${short(photos.レポート)}`);
  if (photos.戻したあとの記録?.レポート) out.push(`元に戻したあとのレポート: ${short(photos.戻したあとの記録.レポート)}`);
  if (photos.戻したあとの記録?.理由) out.push(`元に戻したあとの画面を記録できなかった。理由: ${photos.戻したあとの記録.理由}`);
}
out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
out.push(`直さないと決めたずれの一覧に入れたずれ: ${join(draft.skip)}`);
if (chosen.left.length) out.push(`前に直さないと決めたため、直していないずれ: ${join(chosen.left)}`);
if (human.length) {
  out.push('人が決める件があります。直していません。');
  for (const x of human) out.push(`${x.number}. ${x.name}: ${x.problem}。理由: ${x.reason}。候補: ${x.candidates}`);
}
// 同じ組の線を次から DESIGN.md で決められるように、人が選んだ線だけを、決まりの文の形で出す
const lines = numbers.map((n) => items.get(n)).filter((x) => x?.line);
if (lines.length) out.push('DESIGN.md に入れる線の案(DESIGN.md は書き換えていません):', ...lines.map((x) => `- 画面 ${chosen.screen} の ${x.container} の「${x.group}」は、${x.line.label} にそろえる(番号 ${x.number})`));
// 呼び出し元の checking-ui-alignment が、調べ直しをするかと、比べる線を、次の 3 行で決める
const picked = join(lines.map((x) => `${x.number} は案 ${x.line.plan}`));
out.push(`直したファイル: ${join([...new Set(fixes.map((x) => x.file))])}`, `直した番号: ${join(numbers)}`, `選んだ線: ${picked}`);
if (numbers.length) out.push('ずれが消えたかは、まだ確かめていません。調べ直すときは、次の文で頼んでください。', `${short(chosen.list)} のずれが、直ったかを調べ直して。${lines.length ? `選んだ線: ${picked}` : ''}`);
console.log(out.join('\n'));
