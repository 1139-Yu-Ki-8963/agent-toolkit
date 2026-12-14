#!/usr/bin/env node
// 目的: step 9-4 の「準備の検査の結果」の表示を、進め役の値と、info/準備情報.json と、突き合わせから作って標準出力に出す。表示の行の決まりは assets/進め役/結果の表示.md
// 引数: "<一時フォルダのパス>" [--set <値の名前>=<値>]...(--set は、進め役の値に無い、実行者が持つ値を渡す。値が [ か { で始まるときは JSON として読む。値のファイルは書き換えない)
// 読むもの: <一時フォルダのパス>/進め役の値.json(アプリのリポジトリのパス、工程、書く先の比べた結果、準備の検査のコマンドの終了コード、利用者の確かめの結果、e2e、足す利用者の一覧、雛形から書いた準備のファイルの結果、形に合わない前提条件の行)、--set の値(利用者の足し方の返り値、前の形の一式の移す手順(前の形の一式と古い名前のファイルの移す手順)、伏せ漏れ)、assets/e2e-layout.json の renamed(scripts/e2e-layout.mjs から)、一時フォルダの 足す利用者とデータの決定.json と 要る利用者とデータの決定.json、<e2e>/info/準備情報.json の欄「プロジェクトが持つ部品」、<e2e>/cases/<工程>/突き合わせ.md の表「テストケースの修正の提案」
// 書くもの: なし(標準出力に表示の行)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、値のファイルを読めないか、要る値がない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { layout } from './e2e-layout.mjs';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp) stop('show-prep-result.mjs の引数が足りない', '"<一時フォルダのパス>" を渡して、もう一度実行する。');
let v;
try { v = JSON.parse(fs.readFileSync(path.join(tmp, '進め役の値.json'), 'utf8')); } catch { stop(`${tmp}/進め役の値.json を読めない`, '進め役の next.mjs を step 9-1 まで実行してから、もう一度実行する。'); }
for (let i = 0; i < rest.length; i++) {
  if (rest[i] !== '--set' || !rest[i + 1] || !rest[i + 1].includes('=')) stop(`引数 ${rest[i]} を読めない`, '--set <値の名前>=<値> の形で渡す。');
  const [k, ...val] = rest[++i].split('=');
  const s = val.join('=');
  if (/^[[{]/.test(s)) { try { v[k] = JSON.parse(s); } catch { stop(`--set ${k} の値が [ か { で始まるのに、JSON として読めない`, `--set ${k}=<JSON> の形で渡し直す。`); } } else v[k] = s;
}
const repo = v['アプリのリポジトリのパス'];
const checks = v['準備の検査のコマンドの終了コード'];
if (!repo || !checks) stop('進め役の値に、アプリのリポジトリのパスか、準備の検査のコマンドの終了コードがない', '進め役の next.mjs で step 9-1 を実行してから、もう一度実行する。');
const e2e = v.e2e ?? path.join(repo, 'e2e');
const proc = v['工程'] ?? checks.process;
const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const out = [];

// 書いたファイルとフォルダは、「書く先の比べた結果」で「この実行で書いた」の印を持つパス
const results = { ...(v['書く先の比べた結果'] ?? {}) };
// SKILL.md の step(記録を書く step 9-2 など)が書いたパスは、--set 書く先の比べた結果に加える=<JSON> で受けて足す
for (const [pth, st] of Object.entries(v['書く先の比べた結果に加える'] ?? {})) results[pth] = { ...(results[pth] ?? {}), ...(st === 'この実行で書いた' ? { この実行で書いた: true } : { 結果: st }) };
const written = Object.entries(results).filter(([, r]) => r && r['この実行で書いた']).map(([p]) => p);
out.push('準備の検査の結果');
out.push(`- 書いたファイルとフォルダ: ${written.length ? written.join('、') : 'なし'}`);
out.push(`- 準備の検査: ${list(checks.checks).map((c) => `${c.name} ${c.exitCode}`).join('、')}`);
out.push('- 権限の設定に足す 1 行: `Read(./e2e/secrets/**)`(ユーザーが、Claude Code の権限の設定の読み取り禁止に足す。このスキルは、権限の設定を書き換えない)');

// 部品は、準備情報の欄「プロジェクトが持つ部品」の 1 件ごと
let info = {};
try { info = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8')); } catch { /* 準備情報がないときは、部品の行を出さない */ }
for (const p of list(info['プロジェクトが持つ部品'])) out.push(`- プロジェクトが持つ部品: ${p.file}(雛形 ${p.template} ${p.version}。${p.wrote}。最後に確かめた結果: ${p.lastCheck})`);
// 雛形が新しいファイルは、write-prep-templates.mjs が {file, lines} で出す。lines の 1 行目が「雛形が新しい: 」の行で、残りが差分の行
for (const t of list(v['雛形から書いた準備のファイルの結果']?.templateNewer)) {
  const ls = list(t?.lines).map(String);
  const head = (ls[0] ?? String(t?.file ?? '')).replace(/^雛形が新しい:\s*/, '');
  const plus = ls.slice(1).filter((l) => l.startsWith('+')).length;
  const minus = ls.slice(1).filter((l) => l.startsWith('-')).length;
  out.push(`- 雛形の直す提案: ${head}(このスキルは上書きしない。+ の行を、改造を残して入れる提案: + ${plus} 行、- ${minus} 行)`);
}
const ret = String(v['利用者の足し方の返り値'] ?? '');
if (/^結果: 越えられない/m.test(ret)) for (const l of ret.split('\n').filter((x) => x.startsWith('用意してもらうもの:'))) out.push(`- プロジェクトが用意するもの: ${l.replace(/^用意してもらうもの:\s*/, '')}(スキルでは越えられないので、ユーザーが用意してから、このスキルをもう一度呼ぶ)`);

// 利用者の行は、名前と呼び名と数だけを出す
const users = v['利用者の確かめの結果'] ?? {};
for (const ex of list(users.excluded)) {
  const m = String(ex).match(/除いた利用者: (.+?)。足りない行: (.+)$/);
  out.push(`- 除いた利用者: ${m ? m[1] : ex}(3 行がそろわないので、このスキルは使わない。ユーザーが、${e2e}/secrets/users.env に、${m ? m[2] : '足りない行'}を足し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする。値は、このスキルに見せない)`);
}
const fixUsers = (prob) => `- users.env の直し方: ${prob}(ユーザーが、${e2e}/secrets/users.env を、利用者ごとに E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行の形に直し、_ROLE をテストケースの「だれ:」の呼び名にしてから、このスキルをもう一度呼ぶ。パスワードは 6 字以上にする)`;
if (users.usersFile === 'ない') out.push(fixUsers('secrets/users.env がない'));
for (const pr of list(users.problems)) out.push(fixUsers(pr));
for (const [role, near] of Object.entries(users.widthByRole ?? {})) out.push(`- 利用者のいない呼び名: ${role}(括弧の全角と半角だけが違う _ROLE の利用者が ${list(near).join('、')} にいるので、利用者は足さない。ユーザーが、${e2e}/secrets/ の該当の _ROLE の括弧をこの呼び名の字に直してから、このスキルをもう一度呼ぶ)`);
{
  // 足さない役割は、足す利用者とデータの決定(step 5-10)の欄「足さない役割」。使うテストケースの ID は、要る利用者とデータの決定(step 4-1)の同じ呼び名の行から引く
  const readTmp = (n) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, n), 'utf8')); } catch { return {}; } };
  const add = v['足す利用者の一覧'] && !Array.isArray(v['足す利用者の一覧']) ? v['足す利用者の一覧'] : readTmp('足す利用者とデータの決定.json');
  const needs = list(readTmp('要る利用者とデータの決定.json').利用者);
  for (const r of list(add.足さない役割)) {
    const ids = [...new Set(needs.filter((n) => n.呼び名 === r.呼び名).flatMap((n) => list(n.ID)))];
    out.push(`- 利用者のいない呼び名: ${r.呼び名}(${r.理由}。ユーザーが secrets/users.env に、_ROLE をこの呼び名にした利用者を置いてから、このスキルをもう一度呼ぶ。使うテストケースの ID: ${ids.length ? ids.join('、') : 'なし'})`);
  }
}
const legacy = v['前の形の一式の移す手順'];
// 古い名前のファイルの移す手順は、assets/e2e-layout.json の renamed の from で始まる行
const renamedFrom = list(layout.renamed).map((r) => `${r.from} を `);
const moves = list(legacy?.['移す手順']).map((x) => String(x).replace(/^移す手順:\s*/, ''));
if (legacy && legacy['古い名前のファイル'] === 'ある') {
  for (const s of moves.filter((m) => renamedFrom.some((r) => m.startsWith(r)))) out.push(`- 移す手順: ${s}(ユーザーが移す。このスキルは、古い名前のファイルを消さず、動かさない。新しい名前のファイルが同じ役目を持つので、移すときは古い名前のファイルを消してよい)`);
}
if (legacy && legacy['前の形の一式'] === 'ある') {
  for (const s of moves.filter((m) => !renamedFrom.some((r) => m.startsWith(r)))) out.push(`- 移す手順: ${String(s).replace(/^移す手順:\s*/, '')}(ユーザーが移す。このスキルは、前の形のファイルを消さず、動かさない。移したあとに、ユーザーが \`e2e.config.ts\` の読み込みを、新しい置き場に合わせて書き直す: \`tests\` を \`['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts']\`、\`output\` を \`'work/.e2e'\`、サービスを \`./lib/services/\` から、補助の設定ファイルを \`./lib/\` から読む形にする)`);
  out.push(`- 前のパスワードのファイル: リポジトリの外に置いた前のパスワードのファイル(1 行に 1 つ \`E2E_USER_<名前>_PASSWORD=<値>\`)があるときは、ユーザーが、利用者ごとに \`_ID\`、\`_ROLE\`、\`_PASSWORD\` の 3 行の形に書き直して ${e2e}/secrets/users.env に置く(このスキルは、そのファイルを読まず、動かさない)`);
}
for (const l of list(v['伏せ漏れ'])) out.push(`- 伏せ漏れ: ${String(l).replace(/^伏せ漏れ:\s*/, '')}`);

{
  // 表「テストケースの修正の提案」は、突き合わせの見出し「テストケースの修正の提案」のあとの表
  const mPath = path.join(e2e, 'cases', proc, '突き合わせ.md');
  let rows = [];
  try {
    const lines = fs.readFileSync(mPath, 'utf8').split('\n');
    const h = lines.findIndex((l) => /^#+ .*テストケースの修正の提案/.test(l));
    if (h >= 0) {
      const tbl = [];
      for (let i = h + 1; i < lines.length && !/^#/.test(lines[i]); i++) if (lines[i].startsWith('|')) tbl.push(lines[i]);
      const cells = (l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
      const head = cells(tbl[0] ?? '|');
      rows = tbl.slice(2).map((l) => Object.fromEntries(head.map((k, j) => [k, cells(l)[j] ?? ''])));
    }
  } catch { /* 突き合わせがないときは、0 件として出す */ }
  const rel = path.relative(repo, mPath);
  out.push(`- テストケースの修正の提案: ${rel}(${rows.length} 件)`);
  for (const r of rows) out.push(`- 提案 ${r.ID}: 「${r.元の文}」を「${r.直す案}」にする(根拠: ${r.根拠}。承認: ${r.承認 || '空'})`);
  for (const p of list(checks.proposals)) {
    const m = String(p).match(/^(承認が外れた提案|元の md で片づいた提案): (.+)$/);
    if (m) out.push(`- ${m[1]}: ${m[2]}`);
  }
  if (rows.length > 0) out.push(`- 次にすること: automating-e2e-test-execution を呼ぶ前に、${rel} の表「テストケースの修正の提案」の列「承認」に、行ごとに「する」か「しない」を書く(直す案が \`<決める値: …>\` を持つ行は、直す案を書き直してから承認を書く)。「する」と書いた行は、テストの側でどのファイルにも入れないので、designing-black-box-test-cases で元のテストケースの md に入れてユーザーが承認し直し、このスキルから実行し直す(automating-e2e-test-execution は、承認が「する」の提案があると中止する)`);
  const bad = list(v['形に合わない前提条件の行']).filter((x) => x && x !== 'なし');
  if (bad.length) out.push(`- 1 本目を実行し直す: 前提条件が形に合わない行 ${bad.map((x) => String(x).replace(/^提案: ([^:]+):.*$/, '$1')).join('、')}(designing-black-box-test-cases でテストケースの md を作り直す)`);
}
console.log(out.join('\n'));
