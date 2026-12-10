#!/usr/bin/env node
// 目的: アプリのリポジトリに e2e/work/.e2e/ を作り、git の除外のファイルにない行だけを末尾に足し、前の突き合わせの写しを 1 回の呼び出しで 1 回だけ作る
// 引数: "<アプリのリポジトリのパス>" <工程>(工程が「土台」のときは、前の突き合わせの写しを作らない)
// 読むもの: <アプリのリポジトリ>/.git/info/exclude、e2e/cases/<工程>/突き合わせ.md、このスクリプトの 1 つ上の assets/e2e-layout.json(scripts/e2e-layout.mjs から)
// 書くもの: e2e/work/.e2e/、.git/info/exclude に足す行、e2e/work/.e2e/突き合わせ-<工程>.前.md
// 終了コード: 0 は書けた。2 は呼び出しの誤りか、git のコマンドかファイルの書き込みが失敗した
// 前の突き合わせの写しは、e2e/cases/<工程>/突き合わせ.md を e2e/work/.e2e/突き合わせ-<工程>.前.md に写したもの。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// e2e/ の秘密の値と、作業のファイルと、入れた部品を git に載せず、e2e/node_modules は末尾に / を付けずに環境の node_modules へのリンクも除くため
const LINES = ['e2e/secrets/', 'e2e/work/', 'e2e/node_modules', 'e2e/.npm-cache/', 'e2e/.config/'];
// 突き合わせがまだないときの前の写しを、見出しと列の行だけで作るため
const HEAD = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const [appPath, stage] = process.argv.slice(2);
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
if (!appPath || !stage) stop('引数が足りない', 'node prepare-e2e-folder.mjs "<アプリのリポジトリのパス>" <工程> の形で実行し直す');
const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' });
if (git.status !== 0) stop(`git の除外のファイルのパスを決められない(${git.stderr.trim()})`, 'アプリのリポジトリのパスが git のリポジトリのフォルダを指すかを確かめ、直して実行し直す');
const excludePath = path.resolve(appPath, git.stdout.trim());
try {
  fs.mkdirSync(path.join(appPath, 'e2e', 'work', '.e2e'), { recursive: true });
  fs.mkdirSync(path.dirname(excludePath), { recursive: true });
  const now = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : '';
  const have = new Set(now.split('\n').map((s) => s.trim()));
  const add = LINES.filter((l) => !have.has(l));
  if (add.length > 0) fs.appendFileSync(excludePath, (now === '' || now.endsWith('\n') ? '' : '\n') + add.join('\n') + '\n');
  console.log(`git の除外のファイル: ${excludePath}`);
  for (const l of add) console.log(`足した行: ${l}`);
  console.log(`足した行の数: ${add.length}`);
  // 突き合わせを書く前の写し。phase 8 に戻るやり直しでは、この step を通らないので、写しを取り直さない(準備の検査 6 の proposals が、人の承認と比べる)。
  // 工程が「土台」(テストケースの md のない土台の実行)のときは、突き合わせを作らないので、写しも作らない。
  if (stage === '土台') { console.log('前の突き合わせの写し: 作らない(土台の実行)'); process.exit(0); }
  const match = path.join(appPath, 'e2e', 'cases', stage, '突き合わせ.md');
  const prev = path.join(appPath, 'e2e', 'work', '.e2e', `突き合わせ-${stage}.前.md`);
  if (fs.existsSync(match)) { fs.copyFileSync(match, prev); console.log(`前の突き合わせの写し: ${prev}(写した)`); }
  else { fs.writeFileSync(prev, HEAD); console.log(`前の突き合わせの写し: ${prev}(見出しと列の行だけで作った)`); }
} catch (e) {
  stop(`書けない(${e.message})`, 'アプリのリポジトリの .git/info と e2e/work/.e2e/ の書き込みの権限を確かめ、直して実行し直す');
}
