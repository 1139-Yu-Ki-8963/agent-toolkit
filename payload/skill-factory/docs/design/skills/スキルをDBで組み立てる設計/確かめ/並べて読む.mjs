// 目的: 2 本以上のスキルのフォルダを、CPU の数だけ並べて読む(共通.mjs の readOne を、別のスレッドで動かす)。1 本ずつ読んだときと、同じ結果を、渡された順に返す。
// 引数: なし(部品)。環境変数 READ_JOBS は、並べる数(省くと CPU の数)。読むもの: スキルのフォルダ。書くもの: なし
// 1 本の読み込みは、ほかのスキルを見ない(1 本だけの DB に入れて確かめる)ので、並べても結果は変わらない。ファイルの中身は、受け取る側で読み直す(スレッドの間では、Buffer が別の型になるため)
import os from 'node:os'; import path from 'node:path'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readOne } from './共通.mjs'; import { readSkillFiles } from './lib.mjs'; import { hit, keep, load, save } from './控え.mjs';
const JOB = '並べて読む';
// 控え(控え.mjs)があるときは、フォルダの中身が 1 つも変わっていないスキルは、前に読んだ結果を使い、変わったスキルだけを読む
export async function readMany(dirs, jobs) {
  if (!keep.dir) return readAny(dirs, jobs); const seen = dirs.map((d) => { const files = readSkillFiles(d); return { files, input: [path.basename(d), [...files.files].map(([p, b]) => [p, Buffer.from(b)]), files.skipped ?? null] }; });
  const got = dirs.map((d, i) => { const o = load('読む', path.basename(d), seen[i].input); if (!o) return null; hit('読む'); return { ...o.value, ...seen[i].files }; }); const left = dirs.map((d, i) => i).filter((i) => !got[i]);
  const read = await readAny(left.map((i) => dirs[i]), jobs); left.forEach((i, k) => { got[i] = read[k]; const { files, skipped, ...value } = read[k]; save('読む', path.basename(dirs[i]), seen[i].input, { value }); });
  return got;
}
async function readAny(dirs, jobs = Number(process.env.READ_JOBS) || os.availableParallelism()) {
  const n = Math.min(jobs, dirs.length);
  // 1 本ずつ読むときの、1 本だけの DB は、控えを使わず、書かない(33 本の DB の控えを、1 本の DB の分で上書きしないため。別のスレッドには、控えの設定が渡らない)
  if (n < 2) { const dir = keep.dir; keep.dir = null; try { return dirs.map((d) => readOne(d)); } finally { keep.dir = dir; } }
  const out = new Array(dirs.length); let at = 0;
  await Promise.all(Array.from({ length: n }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { job: JOB } }); const give = () => { if (at < dirs.length) { const i = at++; w.postMessage({ i, dir: dirs[i] }); } else { w.postMessage(null); } };
    w.on('message', (m) => { if (m.ready) { give(); return; } out[m.i] = m.s; give(); }); w.on('error', fail); w.on('exit', (c) => (c ? fail(new Error(`スキルを読むスレッドが、終了コード ${c} で終わった`)) : done()));
  })));
  return out.map((s, i) => ({ name: s.name, link: s.link, ...readSkillFiles(dirs[i]), model: s.model, why: s.why, ...('docIssues' in s ? { docIssues: s.docIssues } : {}) }));
}
if (!isMainThread && workerData?.job === JOB) {
  parentPort.on('message', (m) => { if (!m) { parentPort.close(); return; } const { files, skipped, ...s } = readOne(m.dir); parentPort.postMessage({ i: m.i, s }); }); parentPort.postMessage({ ready: true });
}
