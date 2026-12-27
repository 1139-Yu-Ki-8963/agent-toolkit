#!/usr/bin/env node
// 目的: 画面の直しのスキルの報告(成果物の表示)の、基準によらず同じ並びを作る。fixing-ui-alignment と fixing-ui-breakage が、同じ中身の写しを持ち、基準ごとの文を設定で渡す
// 引数: なし(show-fix-report.mjs と show-break-report.mjs が、関数 showFixReport を呼ぶ)
// 読むもの: コマンドの引数の <一時フォルダのパス> の 直しの案.json、選んだ指摘.json、人が決める件.json、写真の一覧.json と 写真の判定.json(あるとき)。同じフォルダの checked-json.js
// 書くもの: なし(標準出力に直しの報告の行)
// 終了コード: 0 は表示を出した。2 は引数か読む JSON の誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { onUnexpected, readChecked, stop } from './checked-json.js';

export const join = (xs) => (xs.length ? xs.join('、') : 'なし');

// config.script はスクリプトの名前。config.words は基準ごとの文。そのほかの関数は、基準ごとに違う行を作る
export function showFixReport(config) {
  const { script, words } = config;
  onUnexpected(script);
  const [tmp, flag, text] = process.argv.slice(2);
  let checks = null;
  try { checks = JSON.parse(text); } catch { checks = null; }
  if (!tmp || flag !== '--checks' || !Array.isArray(checks) || process.argv.length !== 5) stop(2, `${script} の引数の形が違う。`, `node "<SKILL.md があるフォルダ>/scripts/${script}" "<一時フォルダのパス>" --checks '<JSON の配列>' の形で、もう一度実行する。`);
  const read = (name) => readChecked(path.join(tmp, `${name}.json`), name);
  const maybe = (name) => (fs.existsSync(path.join(tmp, `${name}.json`)) ? read(name) : null);
  const draft = read('直しの案'), chosen = read('選んだ指摘'), human = read('人が決める件');
  const extra = config.readExtra?.(read);
  const photos = maybe('写真の一覧'), judged = maybe('写真の判定')?.判定 ?? [];
  const show = (p) => (config.path ? config.path(p, chosen) : p);
  const back = new Set(photos?.元に戻した番号 ?? []);
  const fixes = draft.files.flatMap((f) => f.fixes.map((x) => ({ ...x, file: f.file }))).filter((x) => !back.has(x.number));
  const numbers = [...new Set(fixes.map((x) => x.number))];
  if (config.sortNumbers) numbers.sort((a, b) => a - b);
  const wrote = draft.files.some((f) => f.status === '書く');
  const checked = wrote && photos?.確かめる === true;
  const undecided = judged.filter((j) => j.判定 === '決まらない');
  const note = !wrote ? '' : !checked ? '(写真で確かめていない)' : undecided.length ? '(写真で決まらなかった画面がある)' : photos.開けなかった画面.length ? '(写真で確かめていない画面がある)' : '';
  const at = (s) => `${s.画面のパス}(幅 ${s.幅})`;
  const out = [fixes.length ? `${join(numbers)} を直しました${note}。` : words.none];
  for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}`);
  if (wrote && !checked) out.push(`直しは書いたが、${words.unchecked}を写真で確かめていない(完了ではない)。理由: ${photos?.理由 ?? '写真の確かめの準備をしていない'}`);
  if (checked) {
    const ok = judged.filter((j) => j.判定 === '直したあとの見た目のとおり');
    if (ok.length) out.push(`写真で確かめた画面(${words.ok}): ${join(ok.map(at))}`);
    if (back.size) out.push(`${words.reverted}: ${join([...back])}。戻したファイル: ${join(photos.元に戻したファイル)}`);
    for (const j of judged.filter((x) => x.判定 === '崩れている')) out.push(`${words.broken}: ${at(j)}。理由: ${j.理由}`);
    for (const j of undecided) out.push(`写真で決まらなかった画面(人に確かめてもらう): ${at(j)}。理由: ${j.理由}`);
    for (const s of [...photos.直したあとに開けなかった画面, ...photos.開けなかった画面]) out.push(`写真で確かめていない画面: ${s.画面のパス}。理由: ${s.理由}`);
    if (photos.反映されていない疑い) out.push(`直しが画面に反映されていない疑いがある。反映の方法: ${photos.反映の方法 ?? '未記入'}`);
    if (photos.レポート) out.push(`直す前と直したあとのレポート: ${show(photos.レポート)}`);
    if (photos.戻したあとの記録?.レポート) out.push(`元に戻したあとのレポート: ${show(photos.戻したあとの記録.レポート)}`);
    if (photos.戻したあとの記録?.理由) out.push(`元に戻したあとの画面を記録できなかった。理由: ${photos.戻したあとの記録.理由}`);
  }
  out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
  out.push(`${words.skipped}: ${join(draft.skip)}`);
  if (chosen.left.length) out.push(`${words.left}: ${join(chosen.left)}`);
  if (human.length) {
    out.push('人が決める件があります。直していません。');
    for (const x of human) out.push(config.humanLine(x));
  }
  out.push(...config.tail({ draft, chosen, fixes, numbers, extra, show }));
  console.log(out.join('\n'));
}
