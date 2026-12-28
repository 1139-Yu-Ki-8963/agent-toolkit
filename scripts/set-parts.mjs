// 目的: 目的.json の 1 件ごとに、画面に出すセットの名前と、公式のプラグインの案内と、規約のダウンロードを決める。zip を作る build-downloads.mjs と、一覧を作る build-skill-catalog.mjs が読む。
import fs from 'node:fs';
import path from 'node:path';
import { FOLDERS } from './download-sets.mjs';

// 画面では「<label>」のセットと呼ぶ。rules は、規約のファイルが 2 つ以上あるセットの、規約の zip の名前。
// ここにない目的は、目的の名前をそのままセットの名前にし、規約が 2 ファイル以上なら規約のダウンロードを出さない(公開は止めない)
export const SETS = {
  '設計書を AI に渡せるか確かめる': { label: '設計書チェック' },
  '設計書の仕様の引き継ぎを仕様のトレーサビリティで確かめる': { label: '仕様の引き継ぎ' },
  '機能を調べて設計してから作る': { label: '機能の開発' },
  'プロジェクトにデザインの仕組み(DESIGN.md と lint の hook)を入れる': { label: 'デザインの準備' },
  '画面を DESIGN.md で検査して直す': { label: 'デザインチェック' },
  '画面のアクセシビリティを axe-core で検査する': { label: 'アクセシビリティチェック' },
  '画面の見た目の差を前回の写真と比べて見つける': { label: '見た目の差チェック' },
  '繰り返し出た画面の指摘を DESIGN.md の規則に反映する仕組みを取り入れる': { label: 'デザインの規則の改善' },
  '変えたコードをレビューして、レビューの改善が効くかを計測する': { label: 'コードレビュー' },
  'テストケースを作る': { label: 'テストケース' },
  'E2E テストを流す': { label: 'E2E テスト' },
  '画面を悪いデータで壊して、崩れを見る': { label: '画面の崩れチェック' },
  '画面の部品の並びのずれを測って直す': { label: '並びのずれチェック' },
  'コミットと PR を作る': { label: 'コミットと PR' },
  'スキルを作る': { label: 'スキルファクトリー' },
  'スキルの案内を作る': { label: 'スキルの案内', rules: 'skill-guide-rules' },
  'AI の書く文を読みやすく揃える': { label: '文章チェック' },
  'AI の回答と作業の進め方をそろえる': { label: 'AI の進め方' },
  'hook を書く': { label: 'hook 作成', rules: 'hook-writing-rules' },
  'スキルの重なりと危険を調べる': { label: 'スキルの点検' },
  '作り終えたスキルを題材で流して確かめる': { label: 'スキルの試し流し', rules: 'skill-run-rules' },
  '並行するセッションを見回る': { label: 'セッションの見回り' },
  '本日の成果を報告する': { label: '日報' },
  'Mermaid の図を読める HTML にする': { label: 'Mermaid の図' },
  'スライドを作る': { label: 'スライド作成', rules: 'slide-writing-rules' },
  'プロジェクトへ渡すフォルダの説明を作る': { label: '引き渡しの説明' },
  '変えたコードの脆弱性をレビューする': { label: '脆弱性チェック' },
};
export const labelOf = (goal) => SETS[goal]?.label ?? goal;

// 流れにある公式のプラグイン。items は 物.json の items
export const pluginsOf = (goal, items) => goal.flow.map((x) => (typeof x === 'string' ? x : x.s))
  .map((s) => items.find((it) => it.id === s && it.src === '公式')).filter(Boolean)
  .map((it) => ({ id: it.id, ja: it.ja, install: `/plugin install ${it.id}@claude-plugins-official`, url: `https://github.com/anthropics/claude-plugins-official/tree/main/plugins/${it.id}` }));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// 目的が挙げる規約のダウンロード。folders は skill-catalog.json の folders。
// 1 ファイルなら md をそのまま、2 ファイル以上なら、規約のフォルダ(雛形を含む)を 1 つの zip にする。案内の guide.html は AI が読まないので除く
export function rulesOf(goal, folders, payload) {
  // フォルダを丸ごと配るセットの規約は、そのフォルダの .claude/rules/ にある
  if (FOLDERS.some((f) => f.goal === goal.name)) return null;
  const names = goal.rules ?? [];
  const found = names.map((n) => folders.flatMap((f) => (f.rules ?? []).map((r) => ({ ...r, dir: f.dir }))).find((r) => r.name === n)).filter(Boolean);
  if (!found.length) return null;
  const files = new Map();
  for (const r of found) {
    const root = path.join(payload, r.dir, '.claude/rules');
    for (const top of new Set(r.docs.map((d) => d.split('/')[0]))) for (const f of walk(path.join(root, top)).filter((x) => /\.(md|json)$/.test(x))) files.set(path.relative(root, f).normalize('NFC'), f);
  }
  const ja = found.map((r) => r.ja);
  if (files.size === 1) {
    const [rel, abs] = [...files][0]; const file = path.basename(rel);
    return { ja, file, href: path.relative(payload, abs), mac: `mkdir -p ~/.claude/rules && cp ~/Downloads/${file} ~/.claude/rules/`, win: `mkdir -Force "$HOME\\.claude\\rules" | Out-Null; Copy-Item -Force "$HOME\\Downloads\\${file}" "$HOME\\.claude\\rules\\"` };
  }
  const id = SETS[goal.name]?.rules;
  if (!id) return null;
  return {
    ja, id, file: `${id}.zip`, href: `downloads/${id}.zip`, files,
    // Safari は、保存した zip を自動で展開して zip を消すので、zip があれば展開してから写す
    mac: `cd ~/Downloads && if [ -f ${id}.zip ]; then unzip -oq ${id}.zip; fi && mkdir -p ~/.claude/rules && cp -R ${id}/. ~/.claude/rules/`,
    win: `cd "$HOME\\Downloads"; Expand-Archive -Force ${id}.zip .; mkdir -Force "$HOME\\.claude\\rules" | Out-Null; Copy-Item -Recurse -Force ${id}\\* "$HOME\\.claude\\rules\\"`,
  };
}
