#!/usr/bin/env node
// 目的: 出力先のフォルダが、変換の下書きと 1 字も違わない一式、md と 1 字も違わない md のコピー、除くファイルを持たない Relearn のテーマ、空でない HTML を持つかを確かめ、md のコピーのリンク先と禁止語の外れを数える
// 引数: "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<出力先のフォルダ>"
// 読むもの: <md ファイルのパス> の md、<変換の下書きのフォルダ> と <出力先のフォルダ> の下のすべてのファイル、環境変数 TEXTLINT_JS の textlint と、環境変数 TEXTLINT_DIR の .textlintrc.json と ai-words-dict.json(あるときだけ)
// 書くもの: なし(欄「確かめたファイル」「ファイルがないリンク先」「禁止語」を持つ JSON を標準出力に、外れと、飛ばした検査を標準エラーに出す)
// 終了コード: 0 は外れなし(md のコピーのリンク先と禁止語の外れは、終了コードを変えない)。1 は外れあり。2 は引数の誤り。5 は変換の下書きか出力先のフォルダを読めない
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEME_DIR } from './build-site.mjs';
import { listEntries } from './compare-site.mjs';
import { StopError, reportStop, shownPath } from './resolve-input.mjs';

const read = (p) => {
  try {
    return fs.readFileSync(p);
  } catch {
    return null;
  }
};

// 外れを、起きたことと直し方の組の一覧で返す。
export function checkSite(md, draft, out) {
  const remake = `${out} の中身を確かめて消してから、もう一度実行する`;
  const wrong = [];
  const source = read(md);
  const copy = read(path.join(out, 'content', '_index.md'));
  if (!source) wrong.push([`${md} を読めない`, `${md} があるかを確かめてから、もう一度実行する`]);
  else if (!copy || !source.equals(copy)) wrong.push([`${path.join(out, 'content', '_index.md')} が ${md} と同じ中身でない`, `実行の間に md を書き換えていないかを確かめ、${remake}`]);
  const differ = listEntries(draft).filter((e) => !e.folder && e.rel !== 'content/_index.md').map((e) => e.rel).filter((rel) => {
    const got = read(path.join(out, rel));
    return !got || !got.equals(fs.readFileSync(path.join(draft, rel)));
  });
  for (const rel of differ) wrong.push([`${path.join(out, rel)} が、作った中身と同じでない`, remake]);
  const theme = path.join(out, THEME_DIR);
  if (!fs.existsSync(path.join(theme, 'theme.toml'))) wrong.push([`${theme} に Relearn のテーマの theme.toml がない`, `github.com に接続できるかを確かめ、${remake}`]);
  else if (fs.readdirSync(theme, { recursive: true }).some((f) => f === '.git' || f === '.claude' || path.basename(f) === 'CLAUDE.md')) wrong.push([`${theme} に、除くはずの .git か .claude か CLAUDE.md がある`, remake]);
  const html = read(path.join(out, 'public', 'index.html'));
  if (!html || html.length === 0) wrong.push([`${path.join(out, 'public', 'index.html')} がないか、空である`, `md 側を直し、${remake}`]);
  return wrong;
}

// リンク先の「#」以降を除き、空と、「<英字>:」か「/」で始まるものを除いた、相対パスのリンク先のうち、ファイルがないものを返す。
export function brokenLinks(file) {
  // 角括弧の文字列に、空白を含まない丸括弧のリンク先を続けた形を全件拾う。
  const targets = [...fs.readFileSync(file, 'utf8').matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1].split('#')[0]);
  return targets.filter((t) => t !== '' && !/^[a-z]+:/i.test(t) && !t.startsWith('/')).filter((t) => {
    let name = t;
    try {
      name = decodeURIComponent(t);
    } catch {
      // URL のエンコードの形でない「%」を持つリンク先は、書かれたままの名前で確かめる。
    }
    return !fs.existsSync(path.resolve(path.dirname(file), name));
  });
}

// 禁止語の辞書の語の件数を返す。確かめられないときは、件数の代わりに、理由(why)と、次に確かめられるようにする方法(next)を返す。
export function countBannedWords(file) {
  const { TEXTLINT_JS: bin, TEXTLINT_DIR: dir } = process.env;
  if (!bin || !dir || ![bin, path.join(dir, '.textlintrc.json'), path.join(dir, 'ai-words-dict.json')].every((f) => fs.existsSync(f))) return { why: '辞書か textlint がない', next: '環境変数 TEXTLINT_JS に textlint の JS のパスを、TEXTLINT_DIR に .textlintrc.json と ai-words-dict.json があるフォルダを入れる。' };
  const r = spawnSync(process.execPath, [bin, '--config', path.join(dir, '.textlintrc.json'), '--format', 'json', file], { cwd: dir, encoding: 'utf8' });
  try {
    return { count: JSON.parse(r.stdout).reduce((n, f) => n + f.messages.length, 0) };
  } catch {
    return { why: 'textlint が結果を返さなかった', next: `${bin} を ${dir} で実行できるかを確かめる。${r.stderr ?? ''}`.trim() };
  }
}

function main(argv) {
  try {
    if (argv.length !== 3 || argv.includes('')) throw new StopError(2, '引数の数か形が違う。', 'node scripts/check-site.mjs "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<出力先のフォルダ>" の形にしてから、もう一度実行する。');
    let wrong;
    try {
      wrong = checkSite(...argv);
    } catch (e) {
      throw new StopError(5, `変換の下書きか出力先のフォルダを読めない。${e.message}。`, `${argv[2]} の権限を確かめてから、もう一度実行する。`);
    }
    // 同じ直し方の外れが 2 件以上あるときは、直し方を 1 回だけ出す。
    if (wrong.length > 0) throw new StopError(1, `${wrong.map((w) => w[0]).join('、')}。`, `${[...new Set(wrong.map((w) => w[1]))].join('。')}。`);
    const copy = path.join(argv[2], 'content', '_index.md');
    const links = brokenLinks(copy);
    const words = countBannedWords(copy);
    if (words.why) console.error(`検査を飛ばした: 禁止語(${words.why})。${words.next}`);
    console.log(JSON.stringify({
      確かめたファイル: shownPath(copy),
      ファイルがないリンク先: `${links.length} 件${links.length > 0 ? `(${links.join('、')})` : ''}`,
      禁止語: words.why ? `確かめていない(${words.why})` : `${words.count} 件`,
    }, null, 2));
    return 0;
  } catch (e) {
    return reportStop(e);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
