#!/usr/bin/env node
// 目的: result.json から、違反と要確認を別の章に出す 1 ファイルの HTML を作り、出力先に結果の JSON と HTML を書く。出力先に中身の違う同名のファイルがあるときは、書かずに上書きの確認が要ると伝える。中身が同じファイルは書かない
// 引数: --tmp "<一時フォルダ>" [--overwrite yes](中身の違う既存のファイルを上書きしてよいとユーザーが答えたときだけ付ける)
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/result.json、assets/検査結果の雛形.html、assets/skill-output.css、assets/skill-output-theme.js、出力先にある同名のファイル、references/検査の入力.schema.json、references/アクセシビリティの検査結果.schema.json、references/書いた結果の記録.schema.json
// 書くもの: <出力先>/アクセシビリティの検査結果.json、<出力先>/アクセシビリティの検査結果.html、<一時フォルダ>/write-status.json
// 終了コード: 0 は 1 つ以上のファイルを書いた。2 は呼び出しの誤りか、読めないか書けないファイルか、形に合わない JSON(標準エラーに「理由: 」と「ユーザーが次にすること: 」)。3 は、2 ファイルとも同じ中身で、出力先に書かなかった(write-status.json は書く)。4 は、中身の違う既存のファイルがあり、上書きの確認が要る(何も書かず、標準出力に、上書きするパスを 1 行に 1 つ出す)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TempError, parseTmpArgs, readChecked, runMain, writeChecked } from './temp-json.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMPACT_LABEL = { critical: '致命的', serious: '重大', moderate: '中程度', minor: '軽微' };

// HTML に値を出すとき、値の中の記号がタグや属性として読まれないようにする
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// script の中に </script> が出ても HTML が壊れないようにする
const safeScript = (s) => s.replace(/<\/script/gi, '<\\/script');

const TAG_CLASS = { error: 'so-tag so-tag-fix', warning: 'so-tag so-tag-warn', none: 'so-tag' };

function fill(template, values) {
  // 画面から取った値に {{ }} が入っていても雛形の欄と取り違えないように、1 回の置き換えで全部の欄を埋める
  return template.replace(/\{\{(.+?)\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`雛形の {{${name}}} に入れる値がない`);
    return String(values[name]);
  });
}

function card(r, rulesById, parts) {
  const p = r.properties;
  return fill(parts.指摘, {
    指摘の番号: esc(p.number),
    重さの見た目: TAG_CLASS[r.level],
    重さ: esc(IMPACT_LABEL[p.impact] ?? '重さ不明'),
    指摘の文: esc(rulesById.get(r.ruleId).shortDescription.text),
    '規則の説明の URL': esc(rulesById.get(r.ruleId).helpUri),
    規則: esc(r.ruleId),
    達成基準: esc(p.達成基準.length ? `WCAG ${p.達成基準.join('、')}` : 'WCAG の達成基準なし'),
    要素の対象: esc(r.locations[0].logicalLocations[0].fullyQualifiedName),
    '要素の html': esc(p.html),
    'axe-core の指摘': esc(r.message.text),
  });
}

export function renderHtml(result, { css, themeJs, parts }) {
  const run = result.runs[0];
  const rulesById = new Map(run.tool.driver.rules.map((x) => [x.id, x]));
  const c = run.properties.件数;
  const screens = run.properties.画面;
  const sections = screens.map((s) => {
    const head = { 画面の番号: esc(s.id), ページの題名: esc(s.ページの題名 ?? s.url), URL: esc(s.url) };
    if (!s.開けた) return fill(parts.開けなかった画面, { ...head, 理由: esc(s.理由) });
    const cards = (kind) => run.results.filter((r) => r.kind === kind && r.properties.画面 === s.id).map((r) => card(r, rulesById, parts)).join('\n') || parts.指摘なし;
    return fill(parts.開けた画面, {
      ...head,
      実行した規則の数: s.実行した規則の数,
      違反の件数: s.違反の数,
      要確認の件数: s.要確認の数,
      移った先: s.最終のURL && s.最終のURL !== s.url ? fill(parts.移った先, { '最終の URL': esc(s.最終のURL) }) : '',
      違反の一覧: cards('fail'),
      要確認の一覧: cards('review'),
    });
  });
  return `${fill(parts.全体, {
    共通の見た目: css,
    テーマの切り替え: safeScript(themeJs),
    'axe-core の版': esc(run.tool.driver.version),
    検査したタグ: esc(run.properties.検査したタグ.join('、')),
    違反の件数: c.違反,
    要確認の件数: c.要確認,
    開けなかった画面の件数: c.開けなかった画面,
    画面の件数: screens.length,
    画面へのリンク: screens.map((s) => fill(parts.画面へのリンク, { 画面の番号: esc(s.id), URL: esc(s.url) })).join('\n'),
    画面ごとの章: sections.join('\n'),
  })}\n`;
}

export function readAssets() {
  const read = (name) => fs.readFileSync(path.join(HERE, '..', 'assets', name), 'utf8');
  // 画面と指摘の数だけくり返す部品を、名前で選べるようにする。改行が CR と LF の環境で取り出しても部品が崩れないように、行末の CR も改行に含める
  const pieces = read('検査結果の雛形.html').split(/^<!-- 部品: (.+) -->\r?\n/m).slice(1);
  const parts = {};
  // 部品の最後の改行は、次の部品の行との区切りで、出力の中身ではないので除く
  for (let i = 0; i < pieces.length; i += 2) parts[pieces[i]] = pieces[i + 1].replace(/\r?\n$/, '');
  return { css: read('skill-output.css'), themeJs: read('skill-output-theme.js'), parts };
}

function main() {
  const args = parseTmpArgs(process.argv.slice(2), 'node scripts/write-outputs.mjs --tmp "<一時フォルダ>" [--overwrite yes]', ['--overwrite']);
  const inputs = readChecked('検査の入力', path.join(args.tmp, 'inputs.json'));
  const source = path.join(args.tmp, 'result.json');
  const result = readChecked('アクセシビリティの検査結果', source);
  const targets = [
    { key: 'json', path: inputs.結果のJSON, text: fs.readFileSync(source, 'utf8') },
    { key: 'html', path: inputs.結果のHTML, text: renderHtml(result, readAssets()) },
  ];
  // 使う人が置いた中身を黙って消さないように、書く前に、出力先にある今の中身を読んで比べる
  for (const t of targets) {
    t.existing = fs.existsSync(t.path) ? fs.readFileSync(t.path, 'utf8') : null;
    t.status = t.existing === null ? '新しく書いた' : t.existing === t.text ? '変更なし' : '上書きした';
  }
  const needConfirm = targets.filter((t) => t.status === '上書きした').map((t) => t.path);
  if (needConfirm.length > 0 && args.overwrite !== 'yes') {
    console.log(needConfirm.join('\n'));
    throw new TempError(`出力先に中身の違う同名のファイルがある(${needConfirm.join('、')})`, '上書きしてよいかを答える', 4);
  }
  const changed = targets.filter((t) => t.status !== '変更なし');
  fs.mkdirSync(inputs.出力先, { recursive: true });
  for (const t of changed) fs.writeFileSync(t.path, t.text);
  writeChecked('書いた結果の記録', path.join(args.tmp, 'write-status.json'), Object.fromEntries(targets.map((t) => [t.key, { path: t.path, status: t.status }])));
  if (changed.length === 0) process.exit(3);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main);
