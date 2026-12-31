#!/usr/bin/env node
// 目的: playwright の Chromium で説明の HTML を開き、画面ごとの横のはみ出しの幅を事実として返す。合否は まとめ.sql/説明の確かめ.sql が決める
// 引数: なし(書き出す.mjs の「--事実 幅を測る.mjs」が、default の関数を呼ぶ)。値 ページ は HTML のパス
// 読むもの: 値 ページ の HTML、ツールのフォルダの playwright と、その Chromium
// 書くもの: なし(ブラウザの一時のファイルは、この実行だけの一時フォルダに書かせ、終わる前に、起動できなかったときも消す)
// 終了コード: なし(測れないときは、止まった所(ない、起動、途中)と、その文を返す)
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const tools = path.resolve(process.env.SKILL_DATA_CHECK_TOOLS || path.join(import.meta.dirname, '..', '.tools'));
const firstLine = (e) => String(e.message).split('\n')[0];

// ツールのフォルダの中の仮のファイルを起点にすると、そのフォルダの node_modules から読まれる。テストも、この関数でブラウザを起動する
export const openBrowser = () => createRequire(path.join(tools, 'loader.cjs'))('playwright').chromium.launch();

export default async ({ ページ: file, 一式 }) => {
  if (!file || !一式 || !fs.existsSync(file)) return {};
  // 起動に失敗した playwright は、一時のプロファイルを消さずに残すので、置き場をこの実行だけのフォルダにする
  const names = ['TMPDIR', 'TEMP', 'TMP'];
  const before = names.map((n) => process.env[n]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'handover-width-'));
  for (const n of names) process.env[n] = tmp;
  try {
    let browser;
    try { browser = await openBrowser(); } catch (e) { return { 幅: { 止まった: /Executable doesn't exist|Cannot find module/.test(e.message) ? 'ない' : '起動', 文: firstLine(e) } }; }
    try {
      const 測った = [];
      for (const width of [375, 1280]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.goto(pathToFileURL(path.resolve(file)).href);
        測った.push(...await page.evaluate((幅) => [...document.querySelectorAll('.page')].map(({ id }) => {
          document.querySelectorAll('.page').forEach((p) => { p.hidden = p.id !== id; });
          const root = document.documentElement;
          // スクロールできる幅に現れないはみ出し(親が切り取る要素)も拾うため、要素の右端も測る
          const right = Math.max(0, ...[...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().right));
          return { 幅, 画面: id, 送り幅: root.scrollWidth, 表示幅: root.clientWidth, 右端: right };
        }), width));
        await page.close();
      }
      return { 幅: { 測った } };
    } catch (e) {
      return { 幅: { 止まった: '途中', 文: firstLine(e) } };
    } finally {
      await browser.close().catch(() => {});
    }
  } finally {
    names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; });
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
};
