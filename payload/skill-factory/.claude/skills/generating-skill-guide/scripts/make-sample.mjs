#!/usr/bin/env node
// 目的: 架空のスキル(ログの要約)を一時フォルダに書き、generate-guide.mjs を実行してその guide.html を作り、見本として書く。テストも、この架空のスキルを使う。
// 引数: "<見本のフォルダ>"
// 読むもの: なし
// 書くもの: <見本のフォルダ>/guide.html。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書けた。2 は呼び出しの誤りか、guide.html を作れなかった
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// 架空のスキルの中身。値は架空の値だけとし、実在する名前とパスを持たない。
const FILES = {
  'SKILL.md': [
    '---',
    'name: summarizing-logs',
    'description: ログファイルを読み、エラーと警告を抜き出して、要約をチャットに表示する。発動する場面は、保存されたログファイル 1 本の中身を調べるとき。発動しない場面は、ログファイルを書き換えること。',
    '---',
    '',
    '# ログの要約',
    '',
    '## 全体像',
    '',
    '- 目的: ログファイルのエラーと警告をまとめ、何がどれだけ起きているかを一目で分かるようにする。',
    '',
    '### 開始時の入力',
    '',
    '| 項目 | 入力の種類 | 必須か任意か | 受け取り方 | 読み取れないときの動作 |',
    '|---|---|---|---|---|',
    '| ログファイルのパス | ユーザーのチャット入力 | 必須 | 依頼の文面 | 聞き取る(step 2-2) |',
    '| ログファイル | 既存のファイル | 必須 | ログファイルのパスのファイル | 中止する(step 3-1) |',
    '',
    '### 中間成果物',
    '',
    '| 名前 | 置き場 | 作る step | 消す step |',
    '|---|---|---|---|',
    '| 数えた結果 | `<一時フォルダ>/数えた結果.json` | 3-2 | 3-3 |',
    '',
    '### 最終出力',
    '',
    '| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |',
    '|---|---|---|---|',
    '| ログの要約 | チャットへの表示(成果物の表示) | 見出し「ログの要約」 | いいえ |',
    '| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |',
    '',
    '### 流れ',
    '',
    '| phase | 名前 | step |',
    '|---|---|---|',
    '| 1 | 全スキル共通の決まりの読み込み | 1-1 |',
    '| 2 | 入力の確定 | 2-1 から 2-2 |',
    '| 3 | ログの要約 | 3-1 から 3-3 |',
    '',
    '## 前提ツール',
    '',
    'なし',
    '',
    'その場面に必ずあるツール: node',
    '',
    '## 使用するスクリプト',
    '',
    '| パス | 役割 | 使う step |',
    '|---|---|---|',
    '| `scripts/count-log-levels.mjs` | ERROR と WARN の行を数える | 3-2 |',
    '',
    '## 使用するリファレンス',
    '',
    '| パス | 章 | 章の種類 | 外に出す理由 | 内容 | 使う step |',
    '|---|---|---|---|---|---|',
    '| `references/全スキル共通の決まり.md` | なし(ファイル全体) | 全スキル共通の決まり | 全スキル共通の決まり | どの step でも使う決まり | すべて |',
    '',
    '## phase 1 全スキル共通の決まりの読み込み',
    '',
    '### step 1-1 全スキル共通の決まりを読む',
    '',
    '#### 手順',
    '',
    '`references/全スキル共通の決まり.md` を、ファイルを読むツールで全文読む。',
    '',
    '#### ── step 1-1 の情報 ──',
    '',
    '- 種別: 固定の手順',
    '',
    '## phase 2 入力の確定',
    '',
    '### step 2-1 依頼を読み取る',
    '',
    '#### 手順',
    '',
    '依頼の文面から、ログファイルのパスを読み取る。',
    '',
    '#### ── step 2-1 の情報 ──',
    '',
    '- 種別: AI による推論',
    '',
    '### step 2-2 依頼から読み取れなかった開始時の入力をユーザーに聞く',
    '',
    '#### ユーザーに見せる文面',
    '',
    'ユーザーへの聞き取り。',
    '',
    '#### 手順',
    '',
    '質問を行い、回答を待つ。',
    '',
    '#### ── step 2-2 の情報 ──',
    '',
    '- 種別: 固定の手順',
    '',
    '## phase 3 ログの要約',
    '',
    '### step 3-1 ログファイルを読む',
    '',
    '#### 手順',
    '',
    'ログファイルを読めないときは、中止する。',
    '理由: <ログファイルのパス> を読めない。',
    'ユーザーが次にすること: パスを直して、もう一度実行する。',
    '中止までの成果物: なし',
    '',
    '#### ── step 3-1 の情報 ──',
    '',
    '- 種別: 固定の手順',
    '',
    '### step 3-2 ERROR と WARN の行を数える',
    '',
    '#### 手順',
    '',
    'コマンドを実行するツールで `node "<SKILL.md があるフォルダ>/scripts/count-log-levels.mjs" "<ログファイルのパス>"` を実行する。',
    '',
    '#### ── step 3-2 の情報 ──',
    '',
    '- 種別: 固定の手順',
    '',
    '### step 3-3 要約を表示するかを決める [ユーザー確認]',
    '',
    '#### 手順',
    '',
    '選択肢を提示するツールで提示し、回答を待つ。',
    '',
    '#### ── step 3-3 の情報 ──',
    '',
    '- 種別: 固定の手順',
    '',
  ].join('\n'),
  'references/全スキル共通の決まり.md': '# 全スキル共通の決まり\n\nこのファイルは、架空のスキルの見本のための短い写しである。\n',
  'scripts/count-log-levels.mjs': [
    '#!/usr/bin/env node',
    '// 目的: ログファイルから ERROR と WARN を含む行を数える。',
    '// 引数: "<ログファイルのパス>"',
    '// 読むもの: <ログファイルのパス>',
    '// 書くもの: なし(標準出力に JSON)',
    '// 終了コード: 0 は数えた。2 はファイルを読めない',
    'console.log("{}");',
    '',
  ].join('\n'),
  'scripts/tests/count-log-levels.test.mjs': [
    '#!/usr/bin/env node',
    '// 目的: count-log-levels.mjs が JSON を出すかを確かめる。',
    '// 引数: なし',
    '// 読むもの: なし',
    '// 書くもの: なし',
    '// 終了コード: 0 はすべて合格。1 は不合格がある',
    '',
  ].join('\n'),
  'assets/guide/用語.html': '<p>この章は、assets/guide/ の断片から追加した章の見本である。</p>\n',
};

export function writeFixtureSkill(dir, extra = {}) {
  for (const [rel, text] of Object.entries({ ...FILES, ...extra })) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  }
  return dir;
}

export function main(argv) {
  if (argv.length !== 1) {
    console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"');
    return 2;
  }
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'skill-guide-fixture-'));
  try {
    const skill = writeFixtureSkill(path.join(tmp, 'summarizing-logs'));
    fs.mkdirSync(argv[0], { recursive: true });
    execFileSync(process.execPath, [path.join(here, 'generate-guide.mjs'), skill, path.join(argv[0], 'guide.html')], { stdio: ['ignore', 'ignore', 'pipe'] });
    return 0;
  } catch (e) {
    console.error(`見本の guide.html を作れない(${String(e.stderr || e.message).split('\n')[0]})。generate-guide.mjs を単独で流して確かめてください。`);
    return 2;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
