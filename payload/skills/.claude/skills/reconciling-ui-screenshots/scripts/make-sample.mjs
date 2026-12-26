#!/usr/bin/env node
// 目的: 見本を作るコマンド。架空の画面 4 つ(同じ、差あり、大きさが違う、基準なし)の写真を作り、このスキルのスクリプト(compare-shots、render-report、show-results)を流して、報告の HTML とチャットの表示の見本を書く
// 引数: "<見本を書くフォルダ>"
// 読むもの: このスキルのスクリプト
// 書くもの: <見本のフォルダ>/見た目の差のレポート.html、<見本のフォルダ>/差のある画面と差の画像の一覧.txt。作業用の一時フォルダ(環境変数 TMPDIR の下。終わる前に消す)
// 終了コード: 0 は書いた。2 は引数の誤りか、スクリプトの実行が失敗した
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureId, die, identityOf, makePng, screenId, sha256, writeJson } from './vrt-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };

const run = (script, args) => {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8' });
  if (r.status !== 0 && !(script === 'compare-shots.mjs' && r.status === 1)) die(2, `${script} が終了コード ${r.status} で終わった(${(r.stderr || '').trim()})`, 'スクリプトの不具合なので、作者に伝える');
  return r.stdout;
};

async function main(argv) {
  if (argv.length !== 1) die(2, '引数が 1 つでない', 'node make-sample.mjs "<見本を書くフォルダ>" の形で実行する');
  const out = path.resolve(argv[0]);
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const e2e = path.join(tmp, 'app', 'e2e');
    const work = path.join(tmp, 'work');
    fs.mkdirSync(path.join(work, 'shots'), { recursive: true });
    const base = await makePng(320, 200, [238, 240, 243], [{ x: 20, y: 20, width: 140, height: 24, color: [31, 78, 140] }]);
    const changed = await makePng(320, 200, [238, 240, 243], [{ x: 20, y: 20, width: 140, height: 24, color: [180, 35, 24] }, { x: 20, y: 70, width: 200, height: 60, color: [230, 244, 234] }]);
    const taller = await makePng(320, 260, [238, 240, 243], [{ x: 20, y: 20, width: 140, height: 24, color: [31, 78, 140] }]);
    const cases = [['/orders', base, base], ['/orders/1', base, changed], ['/orders/2', base, taller], ['/members', null, base]];
    const captures = [];
    const shots = [];
    for (const [url, before, now] of cases) {
      const screen = screenId(url);
      const id = captureId(url, 320, 'light');
      const baselineFile = `screens/${screen}/vrt/320px-light.png`;
      const identity = identityOf(url, 320, 'light');
      if (before) {
        fs.mkdirSync(path.join(e2e, 'screens', screen, 'vrt'), { recursive: true });
        fs.writeFileSync(path.join(e2e, baselineFile), before);
        const item = { identity, number: 'V001', width: 320, scheme: 'light', file: baselineFile, sha256: sha256(before), imageWidth: before.readUInt32BE(16), imageHeight: before.readUInt32BE(20), truncated: false };
        writeJson(path.join(e2e, 'screens', screen, 'vrt', '基準.json'), { version: 1, url, screen, environment: ENV, items: [item], masks: [], approvals: [] });
      }
      fs.writeFileSync(path.join(work, 'shots', `${id}.1.png`), now);
      captures.push({ id, identity, screen, url, width: 320, scheme: 'light', user: '店員', baselineFile, hasBaseline: before !== null, masks: [] });
      shots.push({ id, repeat: 1, file: `${id}.1.png`, width: 320, height: now.readUInt32BE(20), sha256: sha256(now), stable: true, truncated: false });
    }
    writeJson(path.join(work, 'plan.json'), { mode: '比べる', e2eDir: e2e, repeats: 1, captures });
    writeJson(path.join(work, 'shots.json'), { environment: ENV, shots, failures: [] });
    run('compare-shots.mjs', ['--tmp', work]);
    run('render-report.mjs', ['--kind', 'result', '--tmp', work]);
    const text = run('show-results.mjs', ['--tmp', work]);
    fs.mkdirSync(out, { recursive: true });
    fs.copyFileSync(path.join(work, 'result', '見た目の差のレポート.html'), path.join(out, '見た目の差のレポート.html'));
    fs.writeFileSync(path.join(out, '差のある画面と差の画像の一覧.txt'), text);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) await main(process.argv.slice(2));
