#!/usr/bin/env node
// 目的: 作った説明の HTML の、ページと章、リンクの先、コピーのボタン、外部の読み込み、PC のパス、幅 375px と 1280px の横のはみ出しを確かめる
// 引数: "<確かめる HTML のパス>" "<一式のフォルダのパス>" [--user](ユーザーが自分のターミナルで実行するときに付ける。最後に全体の結果の行を出し、ブラウザを起動できないときも 1 で終わる)
// 読むもの: 確かめる HTML、一式のフォルダの中のリンクの先の有無、playwright の Chromium
// 書くもの: 環境変数 TMPDIR の下の、ブラウザの一時のプロファイルのフォルダ(終わる前に消す)。確かめの結果の行を標準出力に出す
// 終了コード: 0 は全項目が合格。1 は不合格の項目があるか、ブラウザがないか起動のあとに終わって確かめられないか、HTML か一式のフォルダを読めない。2 は引数の誤り。5 は、--user がないときに、ブラウザを起動できず、幅だけを確かめられなかった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser, openBrowser } from './cdp.mjs';
import { hasPcPath, isMissing, isOutside } from './validate-config.mjs';

export const WIDTHS = [375, 1280];

// 戻り値: [{ 項目, 問題: [文] }]。ブラウザを使わない確かめ
export function staticChecks(html, kitDir) {
  const count = (re) => (html.match(re) || []).length;
  // script と style の中の文字を、タグと数え間違えないように除く
  const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const results = [];
  const add = (item, problems) => results.push({ 項目: item, 問題: problems });
  // ページの印を持つ section で分けて、ページごとの章の印を持つ section を数える
  const chapters = markup.split(/<section class="page" [^>]*data-page>/).slice(1).map((page) => (page.match(/<section class="chapter" [^>]*data-chapter>/g) || []).length);
  add('2 つのページのどちらにも章がある', chapters.length === 2 && chapters.every((n) => n > 0) ? [] : [`ページ ${chapters.length}、ページごとの章 ${chapters.join(' と ') || 0}`]);

  const kitReal = fs.realpathSync(kitDir);
  const links = [];
  // 受け取る人が開けないリンクを残さないため、すべてのリンクの先を取り出して、一式の中にあるかを見る
  for (const [tag, target] of markup.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>/g)) {
    if (target.startsWith('#') || target.startsWith('https://')) continue;
    let real = null;
    let unread = '';
    try { real = fs.realpathSync(path.resolve(kitReal, decodeURIComponent(target))); } catch (e) { if (!isMissing(e)) unread = e.code || e.message; }
    const inside = real === null ? null : path.relative(kitReal, real);
    if (unread) links.push(`${target} の先を読めない(${unread})`);
    else if (inside === null || isOutside(inside)) links.push(`${target} の先が一式の中にない`);
    // 見本を開いても説明のページが残り、開いた先から元のページを操作されないように、新しいタブの指定と noopener の両方を見る
    if (!/target="_blank"/.test(tag) || !/rel="[^"]*noopener/.test(tag)) links.push(`${target} に新しいタブで開く指定がない`);
  }
  add('見本と補足資料のリンクの先', links);

  // コピーできないプロンプトを見つけるため、プロンプトの欄とコピーのボタンの数を比べる
  const prompts = count(/<pre id="prompt-\d+">/g);
  const buttons = count(/data-copy="prompt-\d+"/g);
  add('プロンプトのコピーのボタン', buttons === prompts ? [] : [`プロンプト ${prompts}、ボタン ${buttons}`]);

  const loads = [
    // 渡した先は通信できないことがあり、1 枚だけで開けるようにするため、外のファイルを読み込むタグを見つける
    /<script\b[^>]*\bsrc=/i, /<link\b/i, /<(img|iframe|video|audio|source|embed|object)\b/i,
  ].filter((re) => re.test(markup)).map((re) => `外のファイルを読むタグがある(${re.source})`);
  // 本文の説明の文にある @import や url( を読み込みと間違えないように、style の中と style 属性の値だけを取り出す
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi), ...markup.matchAll(/<[^>]*\sstyle="([^"]*)"/gi)].map((m) => m[1]).join('\n');
  // CSS も外のファイルを読めるので、@import と、外の URL を指す url( を見つける
  if (/@import|url\(\s*["']?(https?:)?\/\//i.test(css)) loads.push('CSS が外のファイルを読む');
  add('外のファイルと通信を使わない', loads);

  // 一式の中の home/ や tmp/ を指すリンク「./home/」を PC のパスと間違えないように、リンクの頭の ./ を除く
  add('PC のパスがない', hasPcPath(html.replace(/href="\.\//g, 'href="')) ? ['PC のパスがある'] : []);
  return results;
}

// 起動できなかった理由の頭の語。サンドボックスがブラウザを止めたときも、この語で始まる
export const NOT_STARTED = '確かめられなかった: ブラウザを起動できない';
const NO_BROWSER = '確かめられなかった: playwright の Chromium がない';

// 不合格の原因ごとに直し方が違うので、当たる原因の直し方をすべて並べる。
// 中止すると確かめる HTML も消えるので、HTML が残る終了コード 5 のとき(askUser)だけ、同じコマンドの実行を案内する
function nextSteps(failed, askUser) {
  if (askUser) return '同じコマンドに --user を付けて、自分のターミナルで実行する。';
  const problems = failed.flatMap((r) => r.問題);
  const unchecked = problems.filter((p) => p.startsWith('確かめられなかった'));
  const unread = problems.filter((p) => p.includes(' の先を読めない'));
  const steps = [];
  if (unchecked.length + unread.length < problems.length) steps.push('不合格の項目が指す値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。');
  if (unread.length) steps.push('一式のフォルダの、リンクの先のファイルを読めるかを確かめてから、もう一度頼む。');
  if (unchecked.includes(NO_BROWSER)) steps.push('SKILL.md の前提ツールの表の playwright のコマンドで Chromium を入れてから、もう一度頼む。');
  else if (unchecked.length && steps.length) steps.push('幅は、そのときに確かめ直す。');
  else if (unchecked.length) steps.push('ブラウザが動かない理由を確かめ、SKILL.md の前提ツールの表の playwright のコマンドで Chromium を入れ直してから、もう一度頼む。');
  return steps.join('');
}

export async function overflowChecks(htmlPath) {
  const items = WIDTHS.map((width) => ({ 項目: `幅 ${width}px で横にはみ出さない`, 問題: [] }));
  const executable = findBrowser();
  const unchecked = (problem) => items.map((item) => ({ ...item, 問題: [problem] }));
  if (!executable) return unchecked(NO_BROWSER);
  let browser;
  try {
    browser = await openBrowser(executable);
  } catch (e) {
    return unchecked(`${NOT_STARTED}(${e.message})`);
  }
  try {
    for (const [i, width] of WIDTHS.entries()) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const loaded = browser.waitFor('Page.loadEventFired');
      await browser.send('Page.navigate', { url: pathToFileURL(path.resolve(htmlPath)).href });
      await loaded;
      // ページにある全部の画面で確かめる
      const screens = await browser.evaluate(`[...document.querySelectorAll('.page')].map((p) => p.id)`);
      for (const page of screens) {
        const over = await browser.evaluate(`(() => {
          document.querySelectorAll('.page').forEach((p) => { p.hidden = p.id !== '${page}'; });
          const root = document.documentElement;
          // 小数の幅の丸めの差を、はみ出しと数えないように、0.5px を足して比べる
          const wide = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > root.clientWidth + 0.5);
          // スクロールできる幅に現れないはみ出し(親が切り取る要素)も拾うため、要素の右端も測って大きい方を取る
          return Math.max(root.scrollWidth - root.clientWidth, wide.length ? Math.ceil(Math.max(...wide.map((e) => e.getBoundingClientRect().right)) - root.clientWidth) : 0);
        })()`);
        if (over > 0) items[i].問題.push(`${page} が ${over}px はみ出す`);
      }
    }
  } catch (e) {
    return unchecked(`確かめられなかった: ${e.message}`);
  } finally {
    await browser.close();
  }
  return items;
}

// スキルのフォルダがリンクで置かれていても、直接の実行と見分けるために、リンクを解いたパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [htmlPath, kitDir, ...rest] = process.argv.slice(2);
  const byUser = rest.length === 1 && rest[0] === '--user';
  if (!htmlPath || !kitDir || (rest.length && !byUser)) {
    console.error('理由: 引数の形が違う。');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-page.mjs" "<確かめる HTML のパス>" "<一式のフォルダのパス>" [--user] の形で実行する。');
    process.exit(2);
  }
  let results;
  try {
    results = [...staticChecks(fs.readFileSync(htmlPath, 'utf8'), kitDir), ...await overflowChecks(htmlPath)];
  } catch (e) {
    console.error(`理由: HTML を確かめられない(${e.message})。`);
    console.error('ユーザーが次にすること: HTML と一式のフォルダを読めるかを確かめてから、もう一度頼む。');
    process.exit(1);
  }
  // 起動できなかった幅の行は、不合格でなく「確かめられなかった」と出す
  const shown = (r) => (r.問題.length === 0 ? '合格' : r.問題.every((p) => p.startsWith(NOT_STARTED)) ? r.問題.join('、') : `不合格(${r.問題.join('、')})`);
  for (const r of results) console.log(`- ${r.項目}: ${shown(r)}`);
  const failed = results.filter((r) => r.問題.length);
  if (byUser) console.log(`結果: ${failed.length ? `${failed.length} 件の不合格がある` : 'すべて合格'}`);
  if (failed.length) {
    console.error(`理由: 作った HTML の確かめに ${failed.length} 件の不合格がある(${failed.map((r) => `${r.項目}: ${r.問題.join('、')}`).join(' / ')})`);
    const askUser = !byUser && failed.every((r) => r.問題.every((p) => p.startsWith(NOT_STARTED)));
    console.error(`ユーザーが次にすること: ${nextSteps(failed, askUser)}`);
    process.exit(askUser ? 5 : 1);
  }
}
