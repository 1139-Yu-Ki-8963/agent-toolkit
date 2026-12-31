// 画面の写真を撮る一時のテスト。スキル recording-screen-changes が e2e/cases/ の下に書き、流したあとに消す。撮る写真の一覧と、写真を毎回同じにする手順は、環境変数 RSC_JOB が指す JSON が持つ。
import { test } from '@e2e-dev/web';
import { credentials } from 'e2e';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const job = JSON.parse(readFileSync(process.env.RSC_JOB as string, 'utf8'));
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

// 画面に出ている ID とパスワードを、部品の情報から伏せる。値は、この関数の中だけで使い、どこにも書かない。
function hide(parts: any, user: string) {
  let secrets: string[] = [];
  if (user !== 'なし') {
    const u: any = credentials.user(user);
    secrets = [u.username, u.password].filter((v) => typeof v === 'string' && v !== '');
  }
  // 正規表現は、値の中の記号をそのままの字として扱い、大文字と小文字を区別せずに探すために使う。
  const clean = (v: string) => secrets.reduce((t, s) => t.replace(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '(伏せた)'), v);
  // 途中で切れた ID が残らないように、伏せたあとに短くする。
  const cut = (v: string, n: number) => (clean(v).length > n ? `${clean(v).slice(0, n)}…` : clean(v));
  return parts.map((p: any) => ({ ...p, 名前: cut(p.名前, 30), 目印: p.目印 && clean(p.目印), 値: { ...p.値, 文字: cut(p.値.文字, 200) } }));
}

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
      // 開けたかと、使う隠す箇所は、スキルの 決まり/画面の判定.sql が決める。
      const { judgeScreen } = await import(job.judgeModule);
      const reason = status >= 400 ? `応答が ${status}` : judgeScreen('開けた', await browser.evaluate(job.openScript, { url: c.url })).理由;
      if (reason) {
        rec.closed = reason;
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
        const masks = judgeScreen('隠すセレクタ', { セレクタ: await browser.evaluate(job.selectorScript, { masks: c.masks }) });
        rec.parts = hide(await browser.evaluate(job.partsScript, { masks, maxHeight: job.maxHeight }), c.user);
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
