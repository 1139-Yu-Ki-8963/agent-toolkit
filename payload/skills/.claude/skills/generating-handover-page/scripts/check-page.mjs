#!/usr/bin/env node
// 目的: 作った説明の HTML の、ページと章、リンクの先、コピーのボタン、外部の読み込み、PC のパス、書かない語、幅 375px と 1280px の横のはみ出しを確かめる
// 引数: "<確かめる HTML のパス>" "<一式のフォルダのパス>" [--user](ユーザーが自分のターミナルで実行するときに付ける。最後に全体の結果の行を出し、ブラウザを起動できないときも 1 で終わる)
// 読むもの: 確かめる HTML、一式のフォルダの中のリンクの先の有無、Chromium 系のブラウザ
// 書くもの: 環境変数 TMPDIR の下の、ブラウザの一時のプロファイルのフォルダ(終わる前に消す)。確かめの結果の行を標準出力に出す
// 終了コード: 0 は全項目が合格。1 は不合格の項目があるか、ブラウザがなくて確かめられないか、HTML か一式のフォルダを読めない。2 は引数の誤り。5 は、--user がないときに、ブラウザを起動できず、幅だけを確かめられなかった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser, openBrowser } from './cdp.mjs';
import { hasPcPath, BANNED_WORDS } from './validate-config.mjs';

export const WIDTHS = [375, 1280];

// 画面に見える文。script と style と SVG の線を除き、読み上げと入力欄の文を含める
export function visibleText(html) {
  // コメント、script、style は画面に出ないので、見える文から除く
  const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  // 属性の値も画面や読み上げに出るので、見える文に含める
  const attributes = [...body.matchAll(/\b(?:aria-label|placeholder|title|alt|data-label)="([^"]*)"/g)].map((m) => m[1]);
  return [body.replace(/<[^>]*>/g, ' '), ...attributes].join(' ');
}

// 戻り値: [{ 項目, 問題: [文] }]。ブラウザを使わない確かめ
export function staticChecks(html, kitDir) {
  const count = (re) => (html.match(re) || []).length;
  // script と style の中の文字を、タグと数え間違えないように除く
  const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const results = [];
  const add = (item, problems) => results.push({ 項目: item, 問題: problems });
  // 章立ての印を持つ section を数える
  const pages = (markup.match(/<section class="page" [^>]*data-page>/g) || []).length;
  const chapters = (markup.match(/<section class="chapter" [^>]*data-chapter>/g) || []).length;
  add('2 つのページと 7 つの章', pages === 2 && chapters === 7 ? [] : [`ページ ${pages}、章 ${chapters}`]);

  const kitReal = fs.realpathSync(kitDir);
  const links = [];
  // すべてのリンクの先を拾う
  for (const [tag, target] of markup.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>/g)) {
    if (target.startsWith('#') || target.startsWith('https://')) continue;
    let real = null;
    try { real = fs.realpathSync(path.resolve(kitReal, decodeURIComponent(target))); } catch {}
    const inside = real === null ? null : path.relative(kitReal, real);
    if (inside === null || inside.startsWith('..') || path.isAbsolute(inside)) links.push(`${target} の先が一式の中にない`);
    if (!/target="_blank"/.test(tag) || !/rel="[^"]*noopener/.test(tag)) links.push(`${target} に新しいタブで開く指定がない`);
  }
  if (!/data-sample/.test(markup)) links.push('見本のリンクがない');
  add('見本と補足資料のリンクの先', links);

  // プロンプトの欄と、コピーのボタンの数がそろうかを数える
  const prompts = count(/<pre id="prompt-\d+">/g);
  const buttons = count(/data-copy="prompt-\d+"/g);
  add('プロンプトのコピーのボタン', prompts === 2 && buttons === prompts ? [] : [`プロンプト ${prompts}、ボタン ${buttons}`]);

  const loads = [
    // 外のファイルを読み込むタグを拾う
    /<script\b[^>]*\bsrc=/i, /<link\b/i, /<(img|iframe|video|audio|source|embed|object)\b/i,
  ].filter((re) => re.test(markup)).map((re) => `外のファイルを読むタグがある(${re.source})`);
  // CSS からの外の読み込みを拾う
  if (/@import|url\(\s*["']?(https?:)?\/\//i.test(html)) loads.push('CSS が外のファイルを読む');
  add('外のファイルと通信を使わない', loads);

  add('PC のパスがない', hasPcPath(html) ? ['PC のパスがある'] : []);
  const text = visibleText(html);
  add(`書かない語(${BANNED_WORDS.join('、')})がない`, BANNED_WORDS.filter((w) => text.includes(w)).map((w) => `「${w}」がある`));
  return results;
}

// 起動できなかった理由の頭の語。サンドボックスがブラウザを止めたときも、この語で始まる
export const NOT_STARTED = '確かめられなかった: ブラウザを起動できない';

export async function overflowChecks(htmlPath) {
  const items = WIDTHS.map((width) => ({ 項目: `幅 ${width}px で横にはみ出さない`, 問題: [] }));
  const executable = findBrowser();
  const unchecked = (reason) => items.map((item) => ({ ...item, 問題: [`確かめられなかった: ${reason}`] }));
  if (!executable) return unchecked('Chromium 系のブラウザがない');
  let browser;
  try {
    browser = await openBrowser(executable);
  } catch (e) {
    return items.map((item) => ({ ...item, 問題: [`${NOT_STARTED}(${e.message})`] }));
  }
  try {
    for (const [i, width] of WIDTHS.entries()) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const loaded = browser.waitFor('Page.loadEventFired');
      await browser.send('Page.navigate', { url: pathToFileURL(path.resolve(htmlPath)).href });
      await loaded;
      for (const page of ['page-1', 'page-2']) {
        const over = await browser.evaluate(`(() => {
          document.querySelectorAll('.page').forEach((p) => { p.hidden = p.id !== '${page}'; });
          const root = document.documentElement;
          const wide = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > root.clientWidth + 0.5);
          // スクロールできる幅に現れないはみ出し(親が切り取る要素)も拾うため、要素の右端も測って大きい方を取る
          return Math.max(root.scrollWidth - root.clientWidth, wide.length ? Math.ceil(Math.max(...wide.map((e) => e.getBoundingClientRect().right)) - root.clientWidth) : 0);
        })()`);
        if (over > 0) items[i].問題.push(`${page} が ${over}px はみ出す`);
      }
    }
  } catch (e) {
    return unchecked(e.message);
  } finally {
    await browser.close();
  }
  return items;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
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
    if (!byUser && failed.every((r) => r.問題.every((p) => p.startsWith(NOT_STARTED)))) {
      console.error('ユーザーが次にすること: 同じコマンドに --user を付けて、自分のターミナルで実行する。');
      process.exit(5);
    }
    console.error(failed.some((r) => r.問題.some((p) => p.startsWith('確かめられなかった')))
      ? 'ユーザーが次にすること: Chromium 系のブラウザ(Google Chrome か Playwright の Chromium)を入れるか、環境変数 HANDOVER_BROWSER_PATH に実行ファイルのパスを入れてから、もう一度頼む。'
      : 'ユーザーが次にすること: 不合格の項目が指す値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。');
    process.exit(1);
  }
}
