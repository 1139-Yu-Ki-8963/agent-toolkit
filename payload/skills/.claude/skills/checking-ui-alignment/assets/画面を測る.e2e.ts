// 画面の整列を測る一時のテスト。スキルが e2e/ の cases/ に写して流し、流したあとに消す。
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from '@e2e-dev/web';

const job = JSON.parse(readFileSync(process.env.UI_ALIGNMENT_JOB as string, 'utf8'));

test('画面の整列を測る', { session: job.利用者, timeout: 140000 }, async ({ app, browser }) => {
  const { findCandidates, positionOf, THRESHOLDS } = await import(job.線を決める部品);
  const out: any = { 開けた: false, 理由: null, 状態: null, 測った状態: [], 開けなかった部品: [] };
  const call = (source: string, arg: any) => browser.evaluate(`(${source})(${JSON.stringify(arg)})`) as Promise<any>;
  const settle = () => browser.evaluate('Promise.resolve(document.fonts && document.fonts.ready).then(() => new Promise((r) => setTimeout(() => r(true), 400)))');
  const asked = [...new Set([...job.記入.見出し, ...job.記入.入れ子, ...job.記入.上部の帯].map((x: any) => x.セレクタ).concat(job.記入.DESIGNの線.map((x: any) => x.容器)))];
  // 線の位置は幅ごとに違うので、同じ幅と同じ開いた部品の線だけを使う
  const savedFor = (width: number, part: string | null) => (job.前の線 ? new Map(job.前の線.filter((l: any) => l.幅 === width && l.開いた部品 === part).map((l: any) => [`${l.容器}|${l.組}|${l.位置}`, { 値: l.値, 根拠: l.根拠, 合う数: l.合う数 }])) : null);
  // 押すと開く部品であることを、動いている画面の要素が示すか
  const opens = (selector: string) => browser.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && (e.hasAttribute('aria-haspopup') || e.hasAttribute('aria-expanded') || e.getAttribute('role') === 'tab' || e.tagName === 'SUMMARY'); })()`);

  // 開いた画面を集めて、線と候補を決め、候補のある容器の写真を撮る
  const measure = async (width: number, part: string | null, seen: Set<string>) => {
    const got = await call(job.集める関数, asked);
    const boxes = got.容器.filter((b: any) => !seen.has(b.セレクタ));
    const list = (s: string) => got.解いたセレクタ[s] ?? [];
    const entry = {
      見出し: job.記入.見出し.map((x: any) => ({ セレクタ一覧: list(x.セレクタ) })),
      入れ子: job.記入.入れ子.map((x: any) => ({ セレクタ一覧: list(x.セレクタ) })),
      上部の帯: job.記入.上部の帯.map((x: any) => ({ セレクタ一覧: list(x.セレクタ) })),
      DESIGNの線: job.記入.DESIGNの線.map((x: any) => ({ ...x, 容器の一覧: list(x.容器) })),
    };
    const r = findCandidates(boxes, entry, savedFor(width, part));
    const photos: any = {};
    for (const sel of [...new Set(r.候補.map((c: any) => c.容器.セレクタ))] as string[]) {
      const mine = r.候補.filter((c: any) => c.容器.セレクタ === sel);
      const area = mine[0].容器.四角;
      const side = (p: string) => (['左端', '右端', '左右の中心'].includes(p) ? '縦' : '横');
      const lines = mine.flatMap((c: any) => (c.種類 === '決めてほしい線' ? c.候補の線.map((l: any) => ({ 向き: side(c.位置), 位置: positionOf(c.位置, l.px, area), 色: '#b36b00' })) : [{ 向き: side(c.位置), 位置: positionOf(c.位置, c.線, area), 色: '#0066ff' }]));
      const marks = mine.flatMap((c: any) => (c.種類 === '決めてほしい線' ? [] : [{ 四角: c.項目.中身, 番号: `${c.px > 0 ? '+' : ''}${c.px}px` }]));
      const name = `${job.写真の頭}-${width}-${out.測った状態.length + 1}-${Object.keys(photos).length + 1}`;
      try {
        await call(job.線を引く関数, { area, lines, marks });
        const file = await browser.locator(sel).screenshot(name);
        copyFileSync(file, path.join(job.写真のフォルダ, `${name}.png`));
        photos[sel] = `${name}.png`;
      } catch (e) { photos[sel] = null; }
      await browser.evaluate("document.getElementById('ui-alignment-overlay')?.remove(), true");
    }
    out.測った状態.push({ 幅: width, 開いた部品: part, 容器の数: boxes.length, 容器の一覧: boxes.map((b: any) => b.セレクタ), 項目の一覧: boxes.flatMap((b: any) => b.項目.flatMap((i: any) => [i.セレクタ, ...i.列.map((c: any) => c.セレクタ)])), 線: r.線, 線が決まらない組: r.線が決まらない組, 候補: r.候補.map((c: any) => ({ ...c, 容器: { セレクタ: c.容器.セレクタ, タグ: c.容器.タグ, クラス: c.容器.クラス, 文字: c.容器.文字 }, 写真: photos[c.容器.セレクタ] })), 見つからないセレクタ: asked.filter((s) => list(s).length === 0) });
    return new Set<string>([...seen, ...got.容器.map((b: any) => b.セレクタ)]);
  };

  try {
    for (const width of job.幅の一覧) {
      await browser.setViewport({ width, height: 900 });
      await app.open(job.画面);
      await settle();
      out.状態 = await call(job.状態の関数, null);
      // 頼まれた画面でないときは、部品を操作せずに終える
      const { wrongScreen } = await import(job.画面を見分ける部品);
      const wrong = wrongScreen(job.画面, out.状態);
      if (wrong) { out.理由 = wrong; break; }
      const base = await measure(width, null, new Set());
      for (const p of job.記入.開く部品) {
        await app.open(job.画面);
        await settle();
        try {
          if (p.操作 !== 'ポインタを重ねる' && job.属性がない操作 !== 'する' && !(await opens(p.セレクタ))) throw new Error('開閉の属性(aria-haspopup、aria-expanded、role="tab"、summary)がないので、操作しなかった');
          const target = browser.locator(p.セレクタ);
          if (p.操作 === 'クリック') await target.tap({ timeout: 5000 });
          else if (p.操作 === 'ポインタを重ねる') await target.hover({ timeout: 5000 });
          else await target.press(p.キー, { timeout: 5000 });
          await settle();
          await measure(width, p.名前, base);
        } catch (e) { out.開けなかった部品.push({ 名前: p.名前, 幅: width, 理由: String((e as any)?.message ?? e).split('\n')[0].slice(0, 200) }); }
      }
      out.開けた = true;
    }
  } catch (e) {
    out.理由 = `画面を開く途中で止まった(${String((e as any)?.message ?? e).split('\n')[0].slice(0, 200)})`;
  } finally {
    writeFileSync(job.書く先, JSON.stringify(out));
  }
});
