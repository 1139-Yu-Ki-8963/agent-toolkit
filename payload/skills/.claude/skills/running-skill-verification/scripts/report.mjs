#!/usr/bin/env node
// 目的: 検証の報告の HTML を組み立て、assets/ の型を埋める部品
// 引数: なし
// 読むもの: assets/検証の報告の型.html と 採点の型.md(呼んだスクリプトが指す型)、assets/skill-output.css と skill-output-theme.js
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { latestStatus } from './plan.mjs';

// 読んだ文が HTML のタグや属性にならないように、記号を置き換える
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mark = { 合格: 'ok', 外れ: 'fix', 未了: 'warn' };
const badge = (text) => '<span class="badge ' + (mark[text] ?? (text === 'はい' ? 'ok' : 'fix')) + '">' + esc(text) + '</span>';
const table = (heads, rows) => '<div class="scroll"><table><thead><tr>' + heads.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
  + rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
// 型の {{名前}} を 1 回の置き換えで埋める。埋めた中身の中の {{ }} は置き換えない
export const fillTemplate = (file, values) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', file), 'utf8').replace(/\{\{([^{}]+)\}\}/g, (m, name) => (name in values ? values[name] : m));

export const readCss = () => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'skill-output.css'), 'utf8');
// 明るい表示と暗い表示の切り替えのボタンを作る JS。共通の CSS と同じく、写しを読んで <head> の中に入れる
export const readThemeJs = () => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'skill-output-theme.js'), 'utf8');

export function renderReport(plan, state, css) {
  const stages = latestStatus(plan, state);
  const passed = stages.every((s) => s.合否 === '合格');
  const stopped = stages.find((s) => s.合否 !== '合格');
  const conclusion = passed ? '合格' : '不合格。止まった段階: ' + stopped.段階 + '(' + stopped.skill.join('、') + ')';
  const stageBlocks = stages.map((s) => {
    const runs = state.回.filter((r) => r.キー === s.キー);
    const rows = runs.flatMap((r) => plan.条件.filter((c) => c.キー === s.キー).map((c) => [
      esc(r.番号 + (r.有効 ? '' : '(直す前)')), esc(c.番号), esc(c.期待値),
      r.結果 ? badge(r.結果.条件[c.番号]) : '採点なし', esc(r.根拠?.[c.番号] ?? 'なし'),
    ]));
    const stops = runs.flatMap((r) => (r.結果?.止まりの外れ ?? []).map((t) => '<li>回 ' + esc(r.番号) + ': ' + esc(t) + '</li>')).join('');
    const moves = runs.flatMap((r) => r.手順と違う動き.map((t) => '<li>回 ' + esc(r.番号) + ': ' + esc(t) + '</li>')).join('');
    return '<h3>段階 ' + esc(s.段階) + '(' + esc(s.skill.join('、')) + ') ' + badge(s.合否) + '</h3><p>範囲: ' + esc(s.範囲) + '。流した回数: ' + runs.length + '</p>'
      + (rows.length ? table(['回', '番号', '期待値', '合否', '根拠'], rows) : '<p>流していない。</p>')
      + (stops ? '<p>止まり方の外れ:</p><ul>' + stops + '</ul>' : '') + (moves ? '<p>手順と違う動き:</p><ul>' + moves + '</ul>' : '');
  }).join('');
  const fixes = state.直し.length ? state.直し.map((f) => '<h3>回 ' + esc(f.回) + ' の外れの直し</h3><p>原因: ' + esc(f.原因.map((c) => '番号 ' + c.番号 + ' は ' + c.原因).join('、')) + '</p>'
    + f.直し.map((d) => '<p>' + esc(d.理由) + '</p><details><summary>詳しい記録</summary><code class="so-code">' + esc(d.ファイル) + '</code></details><p>前の文</p><pre>' + esc(d.前の文) + '</pre><p>後の文</p><pre>' + esc(d.後の文) + '</pre>').join('')).join('') : '<p>なし</p>';
  const list = (items) => (items.length ? '<ul>' + items.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '<p>なし</p>');
  return fillTemplate('検証の報告の型.html', {
    共通のCSS: css,
    切り替えのJS: readThemeJs(),
    結論: badge(passed ? '合格' : '外れ') + ' ' + esc(conclusion),
    止めた理由: state.止めた理由 ? '<p>止めた理由: ' + esc(state.止めた理由) + '</p>' : '',
    回の数: state.回.length,
    直しの数: state.直し.length,
    段階: stageBlocks,
    直し: fixes,
    決まりの直しの案: list(state.決まりの直しの案),
    残ったもの: list([
      ...(state.残ったコピー ?? []).map((dir) => '消せなかったコピーしたskill ' + dir),
      ...state.残った流す担当.map((id) => '選択肢の質問で止まった流す担当 ' + id),
    ]),
  });
}
