#!/usr/bin/env node
// 目的: result.json から、違反と要確認を別の章に出す 1 ファイルの HTML を作り、出力先に結果の JSON と HTML を書く。出力先に中身の違う同名のファイルがあるときは、書かずに上書きの確認が要ると伝える。中身が同じファイルは書かない
// 引数: --tmp "<一時フォルダ>" [--check yes](書いたあとの確かめ。何も書かず、終了コード 0 は 2 ファイルとも同じ中身、1 はファイルがないか中身が違う) [--overwrite yes](中身の違う既存のファイルを上書きしてよいとユーザーが答えたときだけ付ける)
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/result.json、assets/検査結果の雛形.html、../共通/assets/skill-output.css、../共通/assets/skill-output-theme.js、出力先にある同名のファイル、references/検査の入力.schema.json、references/アクセシビリティの検査結果.schema.json、references/書いた結果の記録.schema.json
// 書くもの: <出力先>/アクセシビリティの検査結果.json、<出力先>/アクセシビリティの検査結果.html、<一時フォルダ>/write-status.json
// 終了コード: 0 は 1 つ以上のファイルを書いた。2 は呼び出しの誤りか、読めないか書けないファイルか、形に合わない JSON(標準エラーに「理由: 」と「ユーザーが次にすること: 」)。3 は、2 ファイルとも同じ中身で、出力先に書かなかった(write-status.json は書く)。4 は、中身の違う既存のファイルがあり、上書きの確認が要る(何も書かず、標準出力に、上書きするパスを 1 行に 1 つ出す)
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { esc } from '../../共通/scripts/build-report.mjs';
import { TempError, parseTmpArgs, receive, runMain, send } from './decide-inputs.mjs';
import スキル from '../../共通/scripts/スキル.js';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMPACT_LABEL = { critical: '致命的', serious: '重大', moderate: '中程度', minor: '軽微' };

// HTML に値を出すとき、値の中の記号がタグや属性として読まれないようにする
// script の中に </script> が出ても HTML が壊れないようにする
const safeScript = (s) => s.replace(/<\/script/gi, '<\\/script');

const TAG_CLASS = { error: 'so-tag so-tag-fix', warning: 'so-tag so-tag-warn', none: 'so-tag' };

function fill(template, values) {
  // 画面から取った値に {{ }} が入っていても雛形の欄と取り違えないように、1 回の置き換えで全部の欄を埋める
  const slot = /\{\{(.+?)\}\}/g;
  const has = [];
  template.replace(slot, (all, name) => { has.push(name in values); return all; });
  const stop = fieldStop(has);
  let at = 0;
  return template.replace(slot, (_, name) => {
    if (at++ === stop?.番号) throw new Error(stop.文.replace('\uE000', () => name));
    return String(values[name]);
  });
}

// 欄の有無の並びが同じなら結果は同じなので、指摘の数だけ DB を開かないように覚えておく
const fieldStops = new Map();
function fieldStop(has) {
  const key = has.join();
  if (!fieldStops.has(key)) fieldStops.set(key, judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/雛形の欄の確かめ.sql'), made: { 入力: { 有る: has } } }).出す物.止める);
  return fieldStops.get(key);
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
  const read = (name) => fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', name)), 'utf8');
  // 画面と指摘の数だけくり返す部品を、名前で選べるようにする。改行が CR と LF の環境で取り出しても部品が崩れないように、行末の CR も改行に含める
  const pieces = read('検査結果の雛形.html').split(/^<!-- 部品: (.+) -->\r?\n/m).slice(1);
  const parts = {};
  // 部品の最後の改行は、次の部品の行との区切りで、出力の中身ではないので除く
  for (let i = 0; i < pieces.length; i += 2) parts[pieces[i]] = pieces[i + 1].replace(/\r?\n$/, '');
  return { css: read('skill-output.css'), themeJs: read('skill-output-theme.js'), parts };
}

function main() {
  const args = parseTmpArgs(process.argv.slice(2), 'node scripts/write-outputs.mjs --tmp "<一時フォルダ>" [--overwrite yes] [--check yes]', ['--overwrite', '--check']);
  const source = path.join(args.tmp, 'result.json');
  const { inputs, result } = receive([{ 名: 'inputs', 形: '検査の入力', 道: path.join(args.tmp, 'inputs.json') }, { 名: 'result', 形: 'アクセシビリティの検査結果', 道: source }]);
  const targets = [
    { key: 'json', path: inputs.結果のJSON, text: fs.readFileSync(source, 'utf8') },
    { key: 'html', path: inputs.結果のHTML, text: renderHtml(result, readAssets()) },
  ];
  // --check yes のときは、出力先の 2 ファイルをまとめ.sql/検査の受け渡し.sql で確かめるだけで、何も書かない
  if (args.check === 'yes') return void receive([{ 名: 'json', 形: 'アクセシビリティの検査結果', 道: inputs.結果のJSON }], targets.map((t) => ({ 名: `書いた ${t.key.toUpperCase()} の中身`, 道: t.path, 文: t.text })));
  // 使う人が置いた中身を黙って消さないように、書く前に、出力先にある今の中身を読んで比べる
  for (const t of targets) {
    t.existing = fs.existsSync(t.path) ? fs.readFileSync(t.path, 'utf8') : null;
    t.status = t.existing === null ? '新しく書いた' : t.existing === t.text ? '変更なし' : '上書きした';
  }
  const { 止める } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/上書きの確認.sql'), made: { 入力: { 上書き: args.overwrite === 'yes', 状態: targets.map((t) => t.status) } } }).出す物;
  if (止める) {
    console.log(止める.番号.map((i) => targets[i].path).join('\n'));
    throw new TempError(止める.理由.replace(/[\uE000-\uF8FF]/g, (c) => targets[c.charCodeAt(0) - 0xE000].path), 止める.直し方, 止める.終了);
  }
  const changed = targets.filter((t) => t.status !== '変更なし');
  fs.mkdirSync(inputs.出力先, { recursive: true });
  for (const t of changed) fs.writeFileSync(t.path, t.text);
  send('書いた結果の記録', path.join(args.tmp, 'write-status.json'), Object.fromEntries(targets.map((t) => [t.key, { path: t.path, status: t.status }])));
  if (changed.length === 0) process.exit(3);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) runMain(main);
