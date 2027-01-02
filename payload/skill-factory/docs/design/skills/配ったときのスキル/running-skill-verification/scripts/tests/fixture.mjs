#!/usr/bin/env node
// 目的: テストが使う架空の題材、skill、検証計画書、流す担当の会話の記録を一時フォルダに作る部品
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(テストの終わりに消す)
// 終了コード: なし
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SESSION = 'test-session';

export const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

export const PLAN = (p) => `# 検証計画: sample-listing

## 1. 目的

架空のskillを確かめる。

## 2. この計画書を読む AI の役割

あなたは、検証役である。

## 3. 進め方

1. スキル running-skill-verification で進める。

## 4. 守ること

- 題材は戻すコマンドで戻す。

## 5. 対象

- 元のskill: sample-listing(置き場: ${p.origin})
- コピーしたskill: ${p.copy}/
- 検証用のフォルダ: ${p.verification}/
- 題材: ${p.subject}/(架空の題材)
- 初めの状態: app.txt だけがある
- 初めの状態の控え: baseline.txt に、パスとハッシュを置く
- 戻し方: 戻すコマンドで app.txt だけにする
- 段階ごとの絞り方: なし
- 戻すコマンド: ["node","${p.verification}/commands/restore.mjs"]
- 控えの一覧のパス: ${p.verification}/baseline.txt
- 外の状態を調べるコマンド: ["node","-e","console.log(0)"]
- 写さないパス: ["secret"]
- 流す担当のモデル: なし

## 6. 前提条件と責務

| skill | 前提条件 | 責務 |
|---|---|---|
| sample-listing | なし | 一覧の形を決める |

## 7. 確かめる順

| 順 | skill | 入力 | 用意した入力のファイルの置き場 |
|---|---|---|---|
| 1 | sample-listing | 題材 | なし |

## 8. 段階

| 段階 | skill | 題材の範囲 | 流す前に置くコマンド |
|---|---|---|---|
| 1 | sample-listing | ファイル 1 つ | なし |

## 9. 期待値と合否の条件

| 番号 | skill | 段階 | 期待値 | 合否の条件 | 決まり方 | 確かめるコマンド | 流す回数 | 合格に要る「はい」の回数 |
|---|---|---|---|---|---|---|---|---|
| 1 | sample-listing | 1 | skillが呼ばれた | 呼んだ行がある | 機械 | ["skill-called","sample-listing"] | なし | なし |
| 2 | sample-listing | 1 | 一覧がある | list.md が item を持つ | 機械 | ["node","-e","process.exit(require('fs').readFileSync('list.md','utf8').includes('item')?0:1)"] | なし | なし |
| 3 | sample-listing | 1 | 一覧が読める | 一覧は読めるか | AI の判断 | なし | 1 | 1 |

## 10. 流す回数の上限と止める条件

- 段階ごとの流す回数の上限: 4
- 直して流し直す回数の上限: 2
- 止める条件: 上限に達したとき。

## 11. 依頼の文と回答の文

### sample-listing の段階 1

- 依頼の文: 一覧を作って

| skillが聞くと見込む質問 | 回答の文 |
|---|---|
| 読む人は誰ですか | 新しい職員です |

## 12. 計画の直しの記録

| 日時 | 直した欄 | 前の値 | 後の値 | 理由 |
|---|---|---|---|---|
| なし | なし | なし | なし | なし |
`;

export function setup(name, change = (text) => text) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `${name}-`)));
  const p = {
    root,
    subject: path.join(root, 'subject'),
    verification: path.join(root, 'verification'),
    origin: path.join(root, 'origin', 'sample-listing'),
    config: path.join(root, 'config'),
    tmp: path.join(root, 'tmp'),
  };
  p.copy = path.join(p.subject, '.claude', 'skills', 'sample-listing');
  p.plan = path.join(p.verification, '検証計画.md');
  put(path.join(p.subject, 'app.txt'), 'app\n');
  for (const dir of [p.origin, p.copy]) put(path.join(dir, 'SKILL.md'), '---\nname: sample-listing\n---\n\n一覧を作る。\n');
  put(path.join(p.verification, 'baseline.txt'), `${sha('app\n')}  app.txt\n`);
  put(path.join(p.verification, 'commands', 'restore.mjs'), "import fs from 'node:fs';\nfor (const f of fs.readdirSync('.')) if (f !== '.claude') fs.rmSync(f, { recursive: true, force: true });\nfs.writeFileSync('app.txt', 'app\\n');\n");
  put(p.plan, change(PLAN(p), p));
  fs.mkdirSync(p.tmp);
  p.env = { ...process.env, CLAUDE_CONFIG_DIR: p.config, CLAUDE_CODE_SESSION_ID: SESSION };
  p.run = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, `${script}.mjs`), ...args], { encoding: 'utf8', env: p.env, cwd: p.subject });
  p.ok = (script, ...args) => {
    const r = p.run(script, ...args);
    if (r.status !== 0) throw new Error(`${script} が終了コード ${r.status}: ${r.stderr}${r.stdout}`);
    return r.stdout;
  };
  p.json = (file) => JSON.parse(fs.readFileSync(path.join(p.tmp, file), 'utf8'));
  p.write = (file, value) => put(path.join(p.tmp, file), typeof value === 'string' ? value : JSON.stringify(value));
  p.state = () => JSON.parse(fs.readFileSync(path.join(p.verification, '状態.json'), 'utf8'));
  p.remove = () => fs.rmSync(root, { recursive: true, force: true });
  return p;
}

// 流す担当の会話の記録を作る。最後の文は、引き継ぎのツールの引数に置く
export function transcript(p, id, last = '一覧を書きました。', extra = []) {
  const say = (block) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [block] } });
  put(path.join(p.config, 'projects', 'sample', SESSION, 'subagents', `agent-${id}.jsonl`), [
    say({ type: 'tool_use', name: 'Skill', input: { skill: 'sample-listing' } }),
    ...extra.map(say),
    say({ type: 'tool_use', name: 'SubagentHandback', input: { message: last } }),
  ].join('\n') + '\n');
}

export const readPlan = (p) => p.ok('read-plan', p.subject, p.plan, p.tmp);

// 流す回の準備まで進める
export function prepared(p) {
  readPlan(p);
  p.ok('next-run', p.tmp);
  p.ok('prepare-run', p.tmp);
}

// 流して写すまで進める。good が false のときは、機械の条件 2 が外れる
export function collected(p, good = true) {
  transcript(p, 'a1');
  put(path.join(p.subject, 'list.md'), good ? 'item\n' : 'none\n');
  p.ok('collect-run', p.tmp, 'a1');
}

export function judged(p, answers = ['はい', 'はい']) {
  const 引用 = fs.readFileSync(path.join(p.subject, 'list.md'), 'utf8').trim();
  answers.forEach((答え, i) => p.write(`判定-${i + 1}.json`, { 判定: [{ 番号: '3', 答え, パス: '出力/list.md', 行: 1, 引用 }], 手順と違う動き: [] }));
}

// 外れのある回の採点まで進める
export function failed(p) {
  prepared(p);
  collected(p, false);
  judged(p);
  p.ok('count-judges', p.tmp);
  p.ok('write-score', p.tmp);
}

export const FIX = {
  外れ: [{ 番号: '2', 原因: 'skill', パス: '<回のフォルダ>/出力/list.md', 行: 1, 引用: 'none' }],
  直し: [{ ファイル: 'sample-listing/SKILL.md', 前の文: '一覧を作る。', 後の文: '一覧を item の行で作る。', 理由: '行の形が決まっていないため' }],
  決まりの直しの案: [],
};

// 根拠のパスは絶対パスなので、テストごとの一時フォルダの場所を入れて書く
export const checkFix = (p, value) => {
  // 根拠のパスは、テストごとに違う一時フォルダの下なので、確かめる直前に入れる
  p.write('直しの結果.json', JSON.stringify(value).replaceAll('<回のフォルダ>', path.join(p.verification, 'runs', '1')));
  return p.run('check-fix', path.join(p.tmp, '直しの結果.json'));
};

// 6 つの問いの答えを、番号の順に渡す。渡さない問いは「はい」とする
export const verdict = (...answers) => ({ 答え: Array.from({ length: 6 }, (_, i) => ({ 番号: i + 1, 答え: answers[i] ?? 'はい', 理由: '確かめた' })) });

export function fixed(p) {
  failed(p);
  checkFix(p, FIX);
  p.write('直しの判定-1.json', verdict());
  p.write('直しの判定-2.json', verdict());
  p.ok('apply-fix', p.tmp);
  for (const item of p.json('書く一覧.json').書く一覧) fs.copyFileSync(item.一時フォルダの中のパス, item.書くパス);
  p.ok('apply-fix', p.tmp, '--verify');
}

// 合格の回を流す
export function passed(p) {
  p.ok('next-run', p.tmp);
  p.ok('prepare-run', p.tmp);
  collected(p);
  judged(p);
  p.ok('count-judges', p.tmp);
  p.ok('write-score', p.tmp);
}

export const PROMPT = { 理由: [{ 番号: 1, 理由: '行の形が決まっていないため' }] };
