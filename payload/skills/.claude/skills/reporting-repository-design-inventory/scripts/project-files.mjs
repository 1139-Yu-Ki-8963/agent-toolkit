#!/usr/bin/env node
// 目的: step 3-1 が使う部品として、プロジェクトの中の画面のファイル、文書の候補のファイル、クラスの定義を読む css のファイル、値を決める設定ファイル、外したフォルダを決め、読み込みの先のファイルを探す
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ> の下のファイルの一覧(秘密の情報のファイルとシンボリックリンクは入れない)と、references/画面のファイルの書き方.schema.json と assets/画面のファイルの書き方.json(read-asset.mjs 経由。画面のファイルの拡張子、外すフォルダ、見本とテストのファイルの名前の形、値を決める設定のファイルの名前の形。parse-markup.mjs、parse-css.mjs、find-candidate-places.mjs、collect-inventory.mjs も、この JSON から作った値をここから読み込む)
// 書くもの: なし(標準出力に {"画面", "文書", "css", "設定", "外したフォルダ", "画面だけ外したフォルダ"} の 1 行の JSON。パスはプロジェクトからの相対パスで、区切りは /)
// 終了コード: 0 は出した。2 は呼び出しの誤りか、プロジェクトのフォルダがないか、設定の JSON が形のファイルに合わないか確かめられない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssetError, once, readAsset } from './read-asset.mjs';

// 画面のファイルの書き方(拡張子、フォルダ、ファイルの名前の形、属性と関数の名前、区切り)は、assets/画面のファイルの書き方.json から読む。名前の形の文字列は new RegExp で使う。
export const NOTATION = once(() => readAsset('画面のファイルの書き方'));
const EXT = once(() => NOTATION()['画面のファイルの拡張子']);
// 拡張子の分類の名前(マークアップ、部品、スクリプト、スタイル、テンプレート)を受け取り、その拡張子の和を返す。
export const extsOf = (...kinds) => new Set(kinds.flatMap((k) => EXT()[k]));
// 正規表現の中で、文字をそのままの意味で使う。
export const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 名前の形の一覧から、名前がどれかに合うかを返す関数を作る。flags の i は、大文字と小文字を区別しない。
export const anyOf = (patterns, flags = '') => {
  // 名前の形は、設定の JSON が正規表現の文字列で持つので、正規表現に変える。
  const res = patterns.map((x) => new RegExp(x, flags));
  return (name) => res.some((re) => re.test(name));
};
// 区切りの組([開き, 閉じ])の一覧から、開きから閉じまでのどれかに合う正規表現の文字列を作る(一覧の順に試す)。
export const pairsSource = (pairs) => pairs.map(([o, c]) => `${escapeRegExp(o)}[\\s\\S]*?${escapeRegExp(c)}`).join('|');
export const TEMPLATE_PAIRS = once(() => NOTATION()['テンプレートの区切り']);
// テンプレートの区切りの開きと、値を組み立てる「${」「#{」のどれかに合う正規表現の文字列。
export const TEMPLATE_OPEN_SOURCE = once(() => [...TEMPLATE_PAIRS().map(([o]) => escapeRegExp(o)), '\\$\\{', '#\\{'].join('|'));

export const UI_EXTS = once(() => extsOf(...Object.keys(EXT())));
export const CSS_EXTS = once(() => extsOf('スタイル'));
export const DOC_EXTS = new Set(['.md', '.mdx', '.txt', '.adoc', '.rst']);
export const RESULT_DIRS = new Set(['design-inventory-results', 'design-system-results', 'design-md-results', 'design-decision-results', 'ui-check-results']);
// 依存の物と作った物のフォルダは、画面のファイルと文書の両方を外す。
export const SKIP_DIRS = once(() => new Set([...NOTATION()['依存と作った物のフォルダ'], ...RESULT_DIRS]));
// 画面が読み込まない見本とテストのフォルダは、画面のファイルだけを外し、文書の候補は探す。
export const UI_SKIP_DIRS = once(() => new Set(NOTATION()['見本とテストのフォルダ']));
// このスキルの次のスキルが書くファイル。一覧に入れると、書いたあとに sha256 が合わなくなる。
export const OUTPUT_DOCS = new Set(['DESIGN.md', 'DESIGN.mdの決定の記録.json']);
// ライセンスや変更の履歴は、デザインの決まりを持たないので、文書の候補から外す。
const DOC_SKIP = /^(LICENSE|LICENCE|CHANGELOG|NOTICE)\b/i;
const isUiFileSkip = once(() => anyOf(NOTATION()['見本とテストのファイルの名前の形'], 'i'));
const isValueConfig = once(() => anyOf(NOTATION()['値を決める設定のファイルの名前の形']));

export function isSecret(name) {
  // 秘密の値を読まないため、環境変数、鍵、認証情報のファイルを名前で見分けて外す。
  return /^\.env/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name) || /^id_(rsa|ed25519|ecdsa|dsa)/.test(name) || /^credentials/i.test(name);
}

// 作るスキル generating-design-md-and-system-html のスクリプトが持つ SKIP、listFiles、findCss と同じ中身。読む側と同じ順で読み込みの先を探すため、変えない。
// プロジェクトの中の、node_modules と .git と結果のフォルダを除くすべてのファイル(プロジェクトからの相対パス、名前の順)。
const SKIP = new Set(['node_modules', '.git', 'design-inventory-results', 'design-system-results']);
function listFiles(root, rel = '') {
  // 同じ末尾のファイルが 2 つ以上あるときも、毎回同じ 1 つを選ぶように、名前の順に並べる。
  return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((d) => {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return SKIP.has(d.name) ? [] : listFiles(root, r);
    return d.isFile() ? [r] : [];
  });
}

// 読み込みの先(? と # の後ろを除く)のファイルを、読み込んだファイルのフォルダから、プロジェクトのフォルダから、パスの末尾の一致の順に探す。
export function findCss(project, from, to) {
  // 「?」と「#」の後ろは、ファイルの名前でないので除く。
  const target = String(to).replace(/[?#].*$/, '');
  // 頭の「./」と「/」は、プロジェクトのフォルダからの相対パスと比べるために除く。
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
    // 同じプロジェクトを何度実行しても同じ順になるように、名前の順に並べる。
    for (const d of fs.readdirSync(path.join(project, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (d.name === 'node_modules' || d.name === '.git' || RESULT_DIRS.has(d.name)) {
          if (!skipped) r.外したフォルダ.push(p);
          continue;
        }
        const skip = skipped || SKIP_DIRS().has(d.name);
        const uiSkip = uiSkipped || UI_SKIP_DIRS().has(d.name);
        if (skip && !skipped) r.外したフォルダ.push(p);
        else if (!skip && uiSkip && !uiSkipped) r.画面だけ外したフォルダ.push(p);
        walk(p, skip, uiSkip);
        continue;
      }
      if (!d.isFile() || isSecret(d.name)) continue;
      const ext = path.extname(d.name).toLowerCase();
      // 外したフォルダの css も、クラスの定義があるかを調べるために読む。
      if (CSS_EXTS().has(ext)) r.css.push(p);
      if (skipped) continue;
      if (DOC_EXTS.has(ext)) {
        if (!OUTPUT_DOCS.has(d.name) && !DOC_SKIP.test(d.name)) r.文書.push(p);
      } else if (!uiSkipped) {
        // 名前に token か theme を持つ JSON は、画面の値を決めるファイルなので、設定に入れる。
        if (isValueConfig()(d.name) || (ext === '.json' && /token|theme/i.test(d.name))) r.設定.push(p);
        else if (UI_EXTS().has(ext) && !isUiFileSkip()(d.name)) r.画面.push(p);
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

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof AssetError)) throw e;
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    process.exitCode = 2;
  }
}
