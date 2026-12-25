// 画面の写真を撮る一時のテスト。スキル recording-screen-changes が e2e/cases/ の下に書き、流したあとに消す。撮る写真の一覧と、写真を毎回同じにする手順は、環境変数 RSC_JOB が指す JSON が持つ。
import { test } from '@e2e-dev/web';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const job = JSON.parse(readFileSync(process.env.RSC_JOB as string, 'utf8'));
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

for (const c of job.captures) {
  test(`撮る ${c.id}`, c.user === 'なし' ? {} : { session: c.user }, async ({ app, browser }) => {
    const rec: any = { id: c.id, ok: false };
    try {
      await browser.addInitScript(job.initScript);
      await browser.clock.setFixedTime(job.fixedTime);
      await browser.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await browser.setViewport({ width: c.width, height: job.startHeight });
      // 開いた画面の応答コードを、開く前から待ち受ける。
      // 新しいページで最初に届く、転送(300 番台)でない応答が、開いた画面の本体の応答になる。
      const codeOf = (r: any) => Number(typeof r.status === 'function' ? r.status() : r.status);
      const answered = browser.waitForResponse((r: any) => r.request.method === 'GET' && !(codeOf(r) >= 300 && codeOf(r) < 400), { timeout: 15_000 })
        .then(codeOf, () => 0);
      await app.open(c.url);
      const status = await answered;
      const opened: any = status >= 400 ? { reason: `応答が ${status}` } : await browser.evaluate(job.openScript, { url: c.url });
      if (opened.reason) {
        rec.closed = opened.reason;
      } else {
        await browser.evaluate(job.settleScript, { masks: c.masks });
        // 画面の高さをページの高さに合わせて、ページ全体を 1 枚に撮る。
        let height = 0;
        for (let i = 0; i < 3; i++) {
          const h: number = await browser.evaluate('document.documentElement.scrollHeight');
          const next = Math.min(Math.max(1, h), job.maxHeight);
          if (next === height) break;
          height = next;
          await browser.setViewport({ width: c.width, height });
          await browser.evaluate(job.animationScript);
        }
        // 連続して撮った 2 枚が同じになるまで撮る。
        let prev = '';
        let last = '';
        rec.stable = false;
        for (let i = 0; i < job.maxShots; i++) {
          last = await app.screenshot(`${c.id}-${i}`);
          const now = sha(last);
          if (now === prev) { rec.stable = true; break; }
          prev = now;
          await browser.evaluate('new Promise((r) => setTimeout(r, 100))');
        }
        copyFileSync(last, join(job.outDir, `${c.id}.png`));
        rec.environment = await browser.evaluate(job.environmentScript);
      }
      rec.ok = true;
    } catch (e: any) {
      rec.error = String(e && e.message ? e.message : e).split('\n')[0].slice(0, 200);
    } finally {
      writeFileSync(join(job.outDir, `${c.id}.json`), JSON.stringify(rec));
    }
  });
}
