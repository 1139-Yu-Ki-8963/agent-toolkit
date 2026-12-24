#!/usr/bin/env node
// 目的: 承認の候補の一覧を、10 件までの組に分け、組の一覧.json に書き、組ごとの質問の文を決め、候補を組ごとに並べた、見るだけの HTML(入力欄と保存のボタンを持たない)を一時フォルダに書く。答えは、チャットで受ける。前の回がなく候補が 51 件以上のとき(欄「初回で多いか」が「はい」)は、候補が機能の順に並んでいる旨の案内を出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/承認の候補の一覧.json、../assets/answer-template.html、../assets/skill-output.css、../assets/skill-output-theme.js、../references/組の一覧.つながり.json、../references/承認の候補の一覧.schema.json、../references/組の一覧.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/組の一覧.json と <一時フォルダのパス>/承認の候補を見る.html。標準出力に、チャットへの表示の行(見出し「承認の候補を組に分けました」、見る HTML のパス、初回で多いときだけ案内の行。行の決まりは assets/手順の進め方/承認の候補を組に分けましたの表示.md)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は書いた。1 は承認の候補の一覧を読めないか形に合わないか、候補が 0 件か、作った組の一覧が形に合わないか、Ajv 一式を読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LedgerError, guard, isMain } from './ledger-db.mjs';
import { ANSWER_HELP } from './decide-ask-mode.mjs';
import { checkShape, writeShaped } from './shape-guard.mjs';
import { checkGroupNumbers } from './check-group-numbers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GROUP_SIZE = 10;
const TEMPLATE = path.join(HERE, '..', 'assets', 'answer-template.html');
export const GUIDE = '初回で承認の候補が多いため、候補を機能の順に並べて、組ごとに答えを受けます。';
// HTML の文に埋め込む値の、& < > " を置き換えて、候補の文が HTML の記号として読まれないようにするため
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 候補を、番号の順に 10 件ずつの組にする
export function makeGroups(cands) {
  const chunks = [];
  for (let i = 0; i < cands.length; i += GROUP_SIZE) chunks.push(cands.slice(i, i + GROUP_SIZE));
  return chunks.map((cs, i) => {
    const nos = cs.map((c) => c.候補の番号);
    const range = nos.length === 1 ? String(nos[0]) : `${nos[0]} から ${nos.at(-1)}`;
    return { 組の番号: i + 1, 候補の番号の範囲: range, 候補の番号: nos, 質問の文: `組 ${i + 1}(候補 ${range}。全 ${chunks.length} 組)の承認の候補です。${ANSWER_HELP}\n${cs.map((c) => `${c.候補の番号}. [${c.種類}] ${c.質問の文}`).join('\n')}` };
  });
}

export function renderAnswerHtml(groups, cands, css, themeJs) {
  const byNo = new Map(cands.map((c) => [c.候補の番号, c]));
  const body = groups.map((g) => `<h2>組 ${g.組の番号}(候補 ${esc(g.候補の番号の範囲)})</h2>\n<div class="wrap"><table class="so-table"><tr><th>番号</th><th>種類</th><th>上流の記載</th><th>下流の記載</th><th>質問</th></tr>${g.候補の番号.map((n) => { const c = byNo.get(n); return `<tr><td>${n}</td><td>${esc(c.種類)}</td><td>${esc(c.上流の記載)}</td><td>${esc(c.下流の記載)}</td><td>${esc(c.質問の文)}</td></tr>`; }).join('')}</table></div>`).join('\n');
  const values = { CSS: css, THEME_JS: themeJs, BODY: body };
  // 置き換える値の中の「$」や印の文字が、置き換えの指定として読まれないように、関数で 1 回だけ置き換える
  return fs.readFileSync(TEMPLATE, 'utf8').replace(/\{\{(CSS|THEME_JS|BODY)\}\}/g, (_, k) => values[k]);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 見る HTML を作るスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/make-answer-html.mjs" "<一時フォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const tmp = args[0];
  let list;
  try { list = JSON.parse(fs.readFileSync(path.join(tmp, '承認の候補の一覧.json'), 'utf8')); } catch (e) { throw new LedgerError(1, `承認の候補の一覧を読めない(${String(e.message).split('\n')[0]})`, '承認の候補を集める step を行ってから、もう一度実行する'); }
  const shape = checkShape('承認の候補の一覧', list);
  if (shape.length > 0) throw new LedgerError(1, `承認の候補の一覧が形に合わない(${shape.join('、')})`, '承認の候補を集める step を行ってから、もう一度実行する');
  if (!Array.isArray(list.候補) || list.候補.length === 0) throw new LedgerError(1, '承認の候補が 0 件', '承認の候補を集める step を行ってから、もう一度実行する');
  const many = list.初回で多いか === 'はい';
  const groups = makeGroups(list.候補);
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
  const themeJs = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
  const htmlPath = path.join(tmp, '承認の候補を見る.html');
  fs.writeFileSync(htmlPath, renderAnswerHtml(groups, list.候補, css, themeJs));
  const groupsJson = { 組の一覧: groups };
  const written = [...writeShaped('組の一覧', path.join(tmp, '組の一覧.json'), groupsJson), ...checkGroupNumbers(groupsJson, tmp)];
  if (written.length > 0) throw new LedgerError(1, `組の一覧が形かつながりに合わない(${written.join('、')})`, '承認の候補の一覧の中身を確かめてから、もう一度実行する');
  console.log(['**承認の候補を組に分けました**', `- 見る HTML: ${htmlPath}`, ...(many ? [`- 案内: ${GUIDE}`] : [])].join('\n'));
}
if (isMain(import.meta.url)) guard(main);
