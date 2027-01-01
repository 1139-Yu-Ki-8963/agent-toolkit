#!/usr/bin/env node
// 目的: 架空の候補と判定で merge-judgments.mjs と render-html.mjs を実行し、報告の HTML と重複の検査の合否の見本を、不合格、合格、調べきれなかったの 3 通り書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の候補と判定は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/重複の検査*.html と 重複の検査の合否*.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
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
const pair = (id, similarity, a, al, ah, b, bl, bh) => ({ id, similarity, a: { file: a, line: al, heading: ah }, b: { file: b, line: bl, heading: bh } });
const P1 = pair('組1', 1, 'SKILL.md', 48, 'phase 3 議事録を書く > step 3-1 決定を抜き出す', 'references/書き方.md', 12, '決定の抜き出し方');
const P2 = pair('組2', 0.72, 'SKILL.md', 63, 'phase 3 議事録を書く > step 3-2 宿題を抜き出す', 'references/書き方.md', 30, '宿題の抜き出し方');
const K1 = { id: 'スキル1', name: 'writing-weekly-reports', folder: '/work/skills/writing-weekly-reports', description: '週の作業の記録から、週報を書く。', similarity: 0.31 };
const K2 = { id: 'スキル2', name: 'summarizing-meetings', folder: '/work/skills/summarizing-meetings', description: '会議の記録を要約する。', similarity: 0.58 };
const S = (id, category, reason) => ({ id, category, reason });
const DUP = S('組1', '重複', '2 つの節が、決定を抜き出す同じ手順を、同じ文で書いている。');
const MORE = S('組2', '意図した詳しい説明', 'リファレンスの節が、step の要約を詳しく説明している。');
const OTHER = S('スキル1', '別の役目', '週報を書くスキルで、議事録を作らない。');
const CASES = [
  ['', [P1, P2], [K2, K1], [{ sections: [DUP, S('組2', '重複', '宿題を抜き出す手順が、2 か所にある。')], skills: [S('スキル2', '役目が一部重なる', 'どちらも会議の記録を読む。'), OTHER] }, { sections: [DUP, MORE], skills: [S('スキル2', '役目が一部重なる', '要約の部分だけが重なる。'), OTHER] }]],
  ['-合格', [P2], [K1], [{ sections: [MORE], skills: [OTHER] }, { sections: [MORE], skills: [OTHER] }]],
  ['-調べきれなかった', [P2], [K1], [{ sections: [MORE], skills: [OTHER] }, { sections: [MORE], skills: [] }]],
];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'checking-skill-duplication-sample-'));
const run = (name, args) => {
  const r = spawnSync(process.execPath, [path.join(HERE, name), ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${name} が終了コード ${r.status} で終わった(${r.stderr.split('\n')[0]})`);
  return r.stdout;
};
try {
  fs.mkdirSync(out, { recursive: true });
  for (const [n, [suffix, pairs, skills, judges]] of CASES.entries()) {
    const work = path.join(tmp, String(n));
    fs.mkdirSync(work);
    const put = (name, v) => fs.writeFileSync(path.join(work, name), JSON.stringify(v));
    put('duplicate-sections.json', { target: '/work/skills/making-meeting-notes', status: '済み', over_limit: 0, pairs });
    put('similar-skills.json', { catalog: '/work/skills', status: '済み', over_limit: 0, skills });
    judges.forEach((j, i) => put(`judge-${i + 1}.json`, j));
    const result = path.join(work, 'result.json');
    run('merge-judgments.mjs', [work, '--out', result, '--report-dir', SHOWN, '--time', '202612161042']);
    const v = JSON.parse(fs.readFileSync(result, 'utf8'));
    v.report.path = path.join(work, 'report.html');
    fs.writeFileSync(result, JSON.stringify(v));
    fs.writeFileSync(path.join(out, `重複の検査の合否${suffix}.txt`), run('render-html.mjs', [result]));
    fs.copyFileSync(v.report.path, path.join(out, `重複の検査${suffix}.html`));
  }
} catch (e) {
  process.stderr.write(`理由: 見本を書けない(${e.message})。\nユーザーが次にすること: 見本のフォルダに書けるかを確かめてから、もう一度実行する。\n`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
