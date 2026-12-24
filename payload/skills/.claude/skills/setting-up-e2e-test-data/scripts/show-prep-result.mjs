#!/usr/bin/env node
// 目的: step 6-4 の「準備の検査の結果」の表示を、手順の進め方の値と、info/準備情報.json から作って標準出力に出す。表示の行の決まりは assets/手順の進め方/結果の表示.md
// 引数: "<一時フォルダのパス>" [--set <値の名前>=<値>]...(--set は、手順の進め方の値に無い、実行者が持つ値を渡す。値が [ か { で始まるときは JSON として読む。値のファイルは書き換えない)
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json(アプリのリポジトリのパス、書く先の比べた結果、準備の検査のコマンドの終了コード、利用者の確かめの結果、e2e、雛形から書いた準備のファイルの結果)、--set の値(利用者の追加の仕方の返り値、前の形の一式の移す手順、伏せ漏れ)、<e2e>/info/準備情報.json の欄「プロジェクトが持つ部品」、このスクリプトの 1 つ上の assets/e2e-layout.json の renamed(scripts/e2e-layout.mjs から)
// 書くもの: なし(標準出力に表示の行)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、値のファイルを読めないか、要る値がない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { layout } from './e2e-layout.mjs';
import { heldMap } from './test-cases.mjs';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp) stop('show-prep-result.mjs の引数が足りない', '"<一時フォルダのパス>" を渡して、もう一度実行する。');
let v;
try { v = JSON.parse(fs.readFileSync(path.join(tmp, '手順の進め方の値.json'), 'utf8')); } catch { stop(`${tmp}/手順の進め方の値.json を読めない`, '手順の進め方の next.mjs を step 6-1 まで実行してから、もう一度実行する。'); }
for (let i = 0; i < rest.length; i++) {
  if (rest[i] !== '--set' || !rest[i + 1] || !rest[i + 1].includes('=')) stop(`引数 ${rest[i]} を読めない`, '--set <値の名前>=<値> の形で渡す。');
  const [k, ...val] = rest[++i].split('=');
  const s = val.join('=');
  // --set の値が [ か { で始まるかを見分け、JSON として読む値を選ぶため
  if (/^[[{]/.test(s)) { try { v[k] = JSON.parse(s); } catch { stop(`--set ${k} の値が [ か { で始まるのに、JSON として読めない`, `--set ${k}=<JSON> の形で渡し直す。`); } } else v[k] = s;
}
const repo = v['アプリのリポジトリのパス'];
const checks = v['準備の検査のコマンドの終了コード'];
if (!repo || !checks) stop('手順の進め方の値に、アプリのリポジトリのパスか、準備の検査のコマンドの終了コードがない', '手順の進め方の next.mjs で step 6-1 を実行してから、もう一度実行する。');
const e2e = v.e2e ?? path.join(repo, 'e2e');
const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const out = [];

// 書いたファイルとフォルダは、「書く先の比べた結果」で「この実行で書いた」の印を持つパス
const results = { ...(v['書く先の比べた結果'] ?? {}) };
// SKILL.md の step(記録を書く step 6-2 など)が書いたパスは、--set 書く先の比べた結果に加える=<JSON> で受けて追加する
for (const [pth, st] of Object.entries(v['書く先の比べた結果に加える'] ?? {})) results[pth] = { ...(results[pth] ?? {}), ...(st === 'この実行で書いた' ? { この実行で書いた: true } : { 結果: st }) };
const written = Object.entries(results).filter(([, r]) => r && r['この実行で書いた']).map(([p]) => p);
out.push('準備の検査の結果');
out.push(`- 書いたファイルとフォルダ: ${written.length ? written.join('、') : 'なし'}`);
out.push(`- 準備の検査: ${list(checks.checks).map((c) => `${c.name} ${c.exitCode}`).join('、')}`);

// 部品は、準備情報の欄「プロジェクトが持つ部品」の 1 件ごと
let info = {};
try { info = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8')); } catch { /* 準備情報がないときは、部品の行を出さない */ }
for (const p of list(info['プロジェクトが持つ部品'])) out.push(`- プロジェクトが持つ部品: ${p.file}(雛形 ${p.template} ${p.version}。${p.wrote}。最後に確かめた結果: ${p.lastCheck})`);
// 雛形が新しいファイルは、write-prep-templates.mjs が {file, lines} で出す。lines の 1 行目が「雛形が新しい: 」の行で、残りが差分の行
for (const t of list(v['雛形から書いた準備のファイルの結果']?.templateNewer)) {
  const ls = list(t?.lines).map(String);
  // 表示の行で同じ語が重ならないように、行の頭の「雛形が新しい:」を外すため
  const head = (ls[0] ?? String(t?.file ?? '')).replace(/^雛形が新しい:\s*/, '');
  const plus = ls.slice(1).filter((l) => l.startsWith('+')).length;
  const minus = ls.slice(1).filter((l) => l.startsWith('-')).length;
  out.push(`- 雛形の直す提案: ${head}(このスキルは上書きしない。+ の行を、改造を残して入れる提案: + ${plus} 行、- ${minus} 行)`);
}
const ret = String(v['利用者の追加の仕方の返り値'] ?? '');
// 返り値に「結果: 越えられない」で始まる行があるかを見分け、用意してもらうものの行は頭の語を外すため
if (/^結果: 越えられない/m.test(ret)) for (const l of ret.split('\n').filter((x) => x.startsWith('用意してもらうもの:'))) out.push(`- プロジェクトが用意するもの: ${l.replace(/^用意してもらうもの:\s*/, '')}(スキルでは越えられないので、ユーザーが用意してから、このスキルをもう一度呼ぶ)`);

// 利用者の行は、名前と呼び名と数だけを出す
const users = v['利用者の確かめの結果'] ?? {};
for (const ex of list(users.excluded)) {
  // 除いた利用者の行から、利用者の名前と足りない行の字を取り出すため
  const m = String(ex).match(/除いた利用者: (.+?)。足りない行: (.+)$/);
  out.push(`- 除いた利用者: ${m ? m[1] : ex}(3 行がそろわないので、このスキルは使わない。ユーザーが、${e2e}/secrets/users.env に、${m ? m[2] : '足りない行'}を追加し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする。値は、このスキルに見せない)`);
}
const fixUsers = (prob) => `- users.env の直し方: ${prob}(ユーザーが、${e2e}/secrets/users.env を、利用者ごとに E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行の形に直し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする)`;
if (users.usersFile === 'ない') out.push(fixUsers('secrets/users.env がない'));
for (const pr of list(users.problems)) out.push(fixUsers(pr));
const legacy = v['前の形の一式の移す手順'];
// 古い名前のファイルの移す手順は、移す前のパスが renamed の from の行とする
const renamedFrom = new Set((layout.renamed ?? []).map((r) => r.from));
// 移す手順の頭の語を外し、「 を 」の前の移す前のパスが古い名前かを見分けるため
const isRenamed = (s) => renamedFrom.has(String(s).replace(/^移す手順:\s*/, '').split(' を ')[0]);
if (legacy && legacy['古い名前のファイル'] === 'ある') {
  // 表示の行の頭で「移す手順:」が 2 回にならないように、元の頭の語を外すため
  for (const s of list(legacy['移す手順']).filter(isRenamed)) out.push(`- 移す手順: ${String(s).replace(/^移す手順:\s*/, '')}(ユーザーが移す。このスキルは、古い名前のファイルを消さず、動かさない。lib の古い名前の準備の確かめは、lib/準備の確かめ.e2e.ts と同じ群を持つので、移すときは消してよい)`);
}
if (legacy && legacy['前の形の一式'] === 'ある') {
  // 表示の行の頭で「移す手順:」が 2 回にならないように、元の頭の語を外すため
  for (const s of list(legacy['移す手順']).filter((x) => !isRenamed(x))) out.push(`- 移す手順: ${String(s).replace(/^移す手順:\s*/, '')}(ユーザーが移す。このスキルは、前の形のファイルを消さず、動かさない。移したあとに、ユーザーが \`e2e.config.ts\` の読み込みを、新しい置き場に合わせて書き直す: \`tests\` を \`['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts']\`、\`output\` を \`'work/.e2e'\`、サービスを \`./lib/services/\` から、補助の設定ファイルを \`./lib/\` から読む形にする)`);
  out.push(`- 前のパスワードのファイル: リポジトリの外に置いた前のパスワードのファイル(1 行に 1 つ \`E2E_USER_<名前>_PASSWORD=<値>\`)があるときは、ユーザーが、利用者ごとに \`_ID\`、\`_ROLE\`、\`_PASSWORD\` の 3 行の形に書き直して ${e2e}/secrets/users.env に置く(このスキルは、そのファイルを読まず、動かさない)`);
}
// 呼び名の対応が無い呼び名は、対応のファイル e2e/info/利用者の呼び名.json に足す行を出す(このスキルは、このファイルを書かない)
for (const l of list(users.roleMapLines)) out.push(`- 呼び名の対応が無い: ${l}(ユーザーが、${e2e}/info/利用者の呼び名.json の欄「対応」に、この行を追加してから、このスキルをもう一度呼ぶ。このファイルはプロジェクトが持つので、このスキルは書かない)`);
// 保留にした行は、テストデータの計画の欄「保留にした行」の 1 件ごとに、ID と理由を出す
let stageName = v['工程'];
try { stageName ||= JSON.parse(fs.readFileSync(path.join(tmp, '調べた結果.json'), 'utf8')).工程; } catch { /* 工程が決まらないときは、保留にした行の行を出さない */ }
const planPath = stageName ? path.join(e2e, 'cases', String(stageName), 'テストデータの計画.json') : null;
let plan = null;
try { if (planPath) plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { /* 計画がないときは、保留にした行の行を出さない */ }
for (const [id, why] of heldMap(plan)) out.push(`- 保留にした行: ${id}(${why})`);
// 表示の行の頭で「伏せ漏れ:」が 2 回にならないように、元の頭の語を外すため
for (const l of list(v['伏せ漏れ'])) out.push(`- 伏せ漏れ: ${String(l).replace(/^伏せ漏れ:\s*/, '')}`);

out.push(`- 次に使うスキル: テストケースの JSON ができたら、テストケースの JSON のパスとアプリのリポジトリのパス ${repo} を添えて、setting-up-e2e-test-data を呼ぶ(場所のファイル、テストデータの計画、突き合わせ、行ごとの準備の確かめを作り、準備情報に requiredData と caseScreens の行を追加して、E2E テスト準備情報を作り直す)`);
console.log(out.join('\n'));
