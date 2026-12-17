#!/usr/bin/env node
// 目的: step 3-1 が使う部品として、プロジェクトの中の画面のファイル、文書の候補のファイル、クラスの定義を読む css のファイル、値を決める設定ファイル、外したフォルダを決め、読み込みの先のファイルを探す
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ> の下のファイルの一覧(秘密の情報のファイルとシンボリックリンクは入れない)
// 書くもの: なし(標準出力に {"画面", "文書", "css", "設定", "外したフォルダ", "画面だけ外したフォルダ"} の 1 行の JSON。パスはプロジェクトからの相対パスで、区切りは /)
// 終了コード: 0 は出した。2 は呼び出しの誤りか、プロジェクトのフォルダがない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const UI_EXTS = new Set(['.html', '.htm', '.xhtml', '.jsx', '.tsx', '.vue', '.svelte', '.astro', '.js', '.ts', '.mjs', '.cjs', '.css', '.scss', '.sass', '.less', '.php', '.erb', '.ejs', '.hbs', '.twig', '.jsp', '.cshtml']);
export const CSS_EXTS = new Set(['.css', '.scss', '.sass', '.less']);
export const DOC_EXTS = new Set(['.md', '.mdx', '.txt', '.adoc', '.rst']);
export const RESULT_DIRS = new Set(['design-inventory-results', 'design-system-results', 'design-md-results', 'design-decision-results', 'ui-check-results']);
// 依存の物と作った物のフォルダは、画面のファイルと文書の両方を外す。
export const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '__pycache__', '.next', '.nuxt', 'vendor', 'coverage', '.claude', ...RESULT_DIRS]);
// 画面が読み込まない見本とテストのフォルダは、画面のファイルだけを外し、文書の候補は探す。
export const UI_SKIP_DIRS = new Set(['mockups', 'mocks', '__mocks__', 'e2e', 'docs', 'tests', 'test', '__tests__', 'stories', '.storybook', 'storybook-static', 'fixtures']);
// このスキルの次のスキルが書くファイル。一覧に入れると、書いたあとに sha256 が合わなくなる。
export const OUTPUT_DOCS = new Set(['DESIGN.md', 'DESIGN.mdの決定の記録.json']);
const DOC_SKIP = /^(LICENSE|LICENCE|CHANGELOG|NOTICE)\b/i;
const UI_FILE_SKIP = /(\.(test|spec|stories)\.[^.]+|\.min\.(js|css)|\.d\.ts)$/i;

export function isSecret(name) {
  return /^\.env/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name) || /^id_(rsa|ed25519|ecdsa|dsa)/.test(name) || /^credentials/i.test(name);
}

// 作るスキル generating-design-md-and-system-html のスクリプトが持つ SKIP、listFiles、findCss と同じ中身。読む側と同じ順で読み込みの先を探すため、変えない。
// プロジェクトの中の、node_modules と .git と結果のフォルダを除くすべてのファイル(プロジェクトからの相対パス、名前の順)。
const SKIP = new Set(['node_modules', '.git', 'design-inventory-results', 'design-system-results']);
function listFiles(root, rel = '') {
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP.has(d.name) ? [] : listFiles(root, r);
    return d.isFile() ? [r] : [];
  });
}

// 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す。
export function findCss(project, from, to) {
  const target = String(to).replace(/[?#].*$/, '');
  const bare = target.replace(/^(?:\.\/|\/)+/, '');
  const inside = (p) => !path.relative(project, p).startsWith('..') && fs.existsSync(p) && fs.statSync(p).isFile();
  const direct = [path.join(project, path.dirname(String(from ?? '.')), target), path.join(project, bare)].find(inside);
  if (direct || !bare) return direct ?? null;
  const tail = listFiles(project).find((f) => `/${f}`.endsWith(`/${bare}`));
  return tail ? path.join(project, tail) : null;
}

export function classify(project) {
  const r = { 画面: [], 文書: [], css: [], 設定: [], 外したフォルダ: [], 画面だけ外したフォルダ: [] };
  const walk = (rel, skipped, uiSkipped) => {
    for (const d of fs.readdirSync(path.join(project, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (d.name === 'node_modules' || d.name === '.git' || RESULT_DIRS.has(d.name)) {
          if (!skipped) r.外したフォルダ.push(p);
          continue;
        }
        const skip = skipped || SKIP_DIRS.has(d.name);
        const uiSkip = uiSkipped || UI_SKIP_DIRS.has(d.name);
        if (skip && !skipped) r.外したフォルダ.push(p);
        else if (!skip && uiSkip && !uiSkipped) r.画面だけ外したフォルダ.push(p);
        walk(p, skip, uiSkip);
        continue;
      }
      if (!d.isFile() || isSecret(d.name)) continue;
      const ext = path.extname(d.name).toLowerCase();
      // 外したフォルダの css も、クラスの定義があるかを調べるために読む。
      if (CSS_EXTS.has(ext)) r.css.push(p);
      if (skipped) continue;
      if (DOC_EXTS.has(ext)) {
        if (!OUTPUT_DOCS.has(d.name) && !DOC_SKIP.test(d.name)) r.文書.push(p);
      } else if (!uiSkipped) {
        if (/^tailwind\.config\./.test(d.name) || (ext === '.json' && /token|theme/i.test(d.name))) r.設定.push(p);
        else if (UI_EXTS.has(ext) && !UI_FILE_SKIP.test(d.name)) r.画面.push(p);
      }
    }
  };
  walk('', false, false);
  return r;
}

function main(argv) {
  const stop = (reason) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: プロジェクトのフォルダの絶対パスを 1 つ渡して、もう一度実行する。\n`); return 2; };
  if (argv.length !== 1 || !fs.statSync(argv[0], { throwIfNoEntry: false })?.isDirectory()) return stop('project-files.mjs の引数が、あるフォルダ 1 つでない。');
  process.stdout.write(JSON.stringify(classify(path.resolve(argv[0]))) + '\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
