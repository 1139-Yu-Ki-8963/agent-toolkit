// 画面の写真を撮る一時のテスト。スキル reconciling-ui-screenshots が書き、流したあとに消す。撮る写真の一覧と、写真を毎回同じにする手順は、環境変数 VRT_JOB が指す JSON が持つ。
import { test } from '@e2e-dev/web';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const job = JSON.parse(readFileSync(process.env.VRT_JOB as string, 'utf8'));
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

for (const c of job.captures) {
  test(`撮る ${c.id} ${c.repeat}`, c.user === 'なし' ? {} : { session: c.user }, async ({ app, browser }) => {
    const rec: any = { id: c.id, repeat: c.repeat, ok: false };
    try {
      // 乱数と時刻を固定し、配色と動きの設定をそろえてから、ページを開く。
      await browser.addInitScript(job.initScript);
      await browser.clock.setFixedTime(job.fixedTime);
      await browser.emulateMedia({ colorScheme: c.scheme, reducedMotion: 'reduce' });
      await browser.setViewport({ width: c.width, height: job.startHeight });
      await app.open(c.url);
      const settled: any = await browser.evaluate(job.settleScript, { masks: c.masks });
      rec.masksMissing = settled.masksMissing;
      // 画面の高さをページの高さに合わせる。高さに応じて変わる配置があるので、高さが変わらなくなるまで(最大 3 回)繰り返す。
      let height = 0;
      for (let i = 0; i < 3; i++) {
        const h: number = await browser.evaluate('document.documentElement.scrollHeight');
        const next = Math.min(Math.max(1, h), job.maxHeight);
        rec.truncated = h > job.maxHeight;
        if (next === height) break;
        height = next;
        await browser.setViewport({ width: c.width, height });
        await browser.evaluate(job.animationScript);
      }
      // 連続して撮った 2 枚が同じになるまで撮る(最大 5 枚)。同じにならなければ、安定しないとする。
      let prev = '';
      let last = '';
      rec.stable = false;
      for (let i = 0; i < job.maxShots; i++) {
        last = await app.screenshot(`${c.id}-${c.repeat}-${i}`);
        const now = sha(last);
        if (now === prev) { rec.stable = true; break; }
        prev = now;
        await browser.evaluate('new Promise((r) => setTimeout(r, 100))');
      }
      copyFileSync(last, join(job.outDir, `${c.id}.${c.repeat}.png`));
      rec.environment = await browser.evaluate(job.environmentScript);
      rec.environment.platform = process.platform;
      rec.ok = true;
    } catch (e: any) {
      rec.error = String(e && e.message ? e.message : e).slice(0, 300);
    } finally {
      writeFileSync(join(job.outDir, `${c.id}.${c.repeat}.json`), JSON.stringify(rec));
    }
  });
}
