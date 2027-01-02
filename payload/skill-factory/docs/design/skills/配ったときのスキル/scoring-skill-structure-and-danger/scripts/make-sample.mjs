#!/usr/bin/env node
// 目的: 架空の指摘で score.mjs と render-html.mjs を実行し、報告の HTML と、構造の点数と危険の合否の見本を、合格と不合格の 2 通り書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の指摘は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/構造と危険*.html と 構造の点数と危険の合否*.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は呼んだスクリプトが 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('理由: 見本のフォルダを渡していない。\nユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。'); process.exit(2);
}
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOWN = '/work/Downloads';
const TARGET = '/work/skills/making-meeting-notes';
const danger = (severity, source, file, line, message) => ({ check: 'check-unicode', item: '見えない文字', kind: '危険', severity, source_severity: source, dimension: null, deduction: 0, file, line, message, fix: '見えない文字を消す。' });
const shape = (check, item, severity, source, dimension, deduction, file, line, message, fix) => ({ check, item, kind: '構造', severity, source_severity: source, dimension, deduction, file, line, message, fix });
const WARN = danger('注意', 'LOW', 'references/書き方.md', 12, '見えない文字がある(U+200B)。写したときに紛れたおそれがある。');
const METRICS = [['SKILL.md の行数', 212, 500, '行'], ['description の字数', 96, 200, '字']].map(([label, value, limit, unit]) => ({ label, value, limit, unit, over: value > limit }));
const CASES = [
  ['', { 'check-schema': [], 'check-structure': [
    shape('check-structure', 'description の発動する場面', '注意', 'LOW', '見つけやすさ', 10, 'SKILL.md', 3, 'description が「発動する場面は」の文を持たない。', 'description に「発動する場面は、〜とき。」の文を追加する。'),
    shape('check-structure', 'SKILL.md が指さないリファレンス', '注意', 'MEDIUM', '効率', 10, 'references/古い形.md', 0, 'SKILL.md が、references/ の下のファイル(古い形.md)のパスを持たない。', '使う step を書くか、ファイルを消す。'),
  ], 'check-unicode': [WARN] }],
  ['-不合格', { 'check-schema': [], 'check-structure': [
    shape('check-structure', '相対リンクの先', '重大', 'HIGH', '正しさ', 15, 'SKILL.md', 40, 'SKILL.md のリンクの先 references/形.md がない。', 'ファイルを追加するか、リンクを直す。'),
    shape('check-structure', '使用するスクリプトの表', '注意', 'MEDIUM', '正しさ', 10, 'assets/guide/構成.md', 30, 'scripts/ があるのに、「## 使用するスクリプト」の章が表を持たない。', '章に、パス、役割、使う step の列を持つ表を書く。'),
  ], 'check-unicode': [danger('重大', 'HIGH', 'scripts/fetch-agenda.mjs', 8, '文字の向きを変える文字がある(U+202E)。表示とコードの中身が食い違うおそれがある。'), WARN] }],
];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scoring-skill-sample-'));
const run = (name, args) => {
  const r = spawnSync(process.execPath, [path.join(HERE, name), ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${name} が終了コード ${r.status} で終わった(${r.stderr.split('\n')[0]})`);
  return r.stdout;
};
try {
  fs.mkdirSync(out, { recursive: true });
  for (const [n, [suffix, found]] of CASES.entries()) {
    const work = path.join(tmp, String(n));
    fs.mkdirSync(path.join(work, 'findings'), { recursive: true });
    for (const name of ['check-schema', 'check-structure', 'check-harness', 'ai-structure', 'check-unicode', 'ai-danger']) {
      fs.writeFileSync(path.join(work, 'findings', `${name}.json`), JSON.stringify({ script: name, target: TARGET, status: '済み', findings: found[name] ?? [], ...(name === 'check-structure' ? { metrics: METRICS } : {}) }));
    }
    const score = path.join(work, 'score.json');
    run('score.mjs', [path.join(work, 'findings'), '--out', score, '--report-dir', SHOWN, '--time', '202612161042']);
    const v = JSON.parse(fs.readFileSync(score, 'utf8'));
    v.report.path = path.join(work, 'report.html');
    fs.writeFileSync(score, JSON.stringify(v));
    fs.writeFileSync(path.join(out, `構造の点数と危険の合否${suffix}.txt`), run('render-html.mjs', [score]));
    fs.copyFileSync(v.report.path, path.join(out, `構造と危険${suffix}.html`));
  }
} catch (e) {
  process.stderr.write(`理由: 見本を書けない(${e.message})。\nユーザーが次にすること: 見本のフォルダに書けるかを確かめてから、もう一度実行する。\n`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
