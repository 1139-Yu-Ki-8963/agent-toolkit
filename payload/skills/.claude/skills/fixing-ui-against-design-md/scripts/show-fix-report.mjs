#!/usr/bin/env node
// 目的: 直しの案の JSON と確かめのコマンドの結果から、step 3-7 の直しの報告(成果物の表示)を作って標準出力に出す。表示の行の決まりは assets/進め役/直しの報告.md
// 引数: "<一時フォルダのパス>" --checks '<確かめのコマンドの結果の JSON の配列>'(配列の要素は {"command": "<コマンド>", "code": <終了コード>}。実行しなかったときは [])
// 読むもの: <一時フォルダのパス>/直しの案.json
// 書くもの: なし(標準出力に直しの報告の行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、直しの案の JSON を読めないか、形が違う
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/show-fix-report.mjs" "<一時フォルダのパス>" --checks \'<JSON の配列>\' の形で、もう一度実行する。';
const argv = process.argv.slice(2);
if (argv.length !== 3 || argv[1] !== '--checks') stop(2, 'show-fix-report.mjs の引数が、一時フォルダのパスと --checks の値の形でない。', USAGE);
const [tmp, , checksText] = argv;
let checks;
try { checks = JSON.parse(checksText); } catch { checks = null; }
if (!Array.isArray(checks) || checks.some((c) => !c || typeof c.command !== 'string' || !Number.isInteger(c.code))) stop(2, '--checks の値が、command と code を持つ要素の JSON の配列でない。', USAGE);
const planPath = path.join(tmp, '直しの案.json');
let p;
try { p = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
const arr = (x) => (Array.isArray(x) ? x : []);
if (!p || typeof p.folder !== 'string' || typeof p.project !== 'string' || !Array.isArray(p.files) || !Array.isArray(p.unresolved)) stop(2, `${planPath} が、folder、project、files、unresolved を持つ直しの案の JSON の形でない。`, 'step 3-2 から、もう一度返事をする。');
// 一覧の値は、読点で区切り、0 件のときは「なし」と書く(全スキル共通の決まりの「2. チャットへの表示の書式」)。
const join = (xs) => (xs.length ? xs.join('、') : 'なし');
const fixes = p.files.flatMap((f) => arr(f.fixes).map((x) => ({ ...x, file: f.file, guessed: f.guessed === true })));
const out = [];
out.push(fixes.length ? `${fixes.map((x) => x.number).join('、')} を直しました。` : '直した指摘は 0 件です。');
for (const x of fixes) out.push(`${x.number}. ${x.file}:${x.line} ${x.change}${x.guessed ? '(推し量ったファイル)' : ''}`);
if (arr(p.no_recommended).length) out.push(`勧める案が指摘の一覧にないため案 1 で直した指摘: ${join(arr(p.no_recommended))}`);
out.push(`変更なし(直し済み)のファイル: ${join(p.files.filter((f) => f.status === '変更なし').map((f) => f.path))}`);
out.push(`確かめのコマンド: ${join(checks.map((c) => `\`${c.command}\`(終了コード ${c.code})`))}`);
out.push(`直さないと決めた箇所の一覧に入れた指摘: ${join(arr(p.skip))}`);
// 調べ直しを頼む 4 行は、checking-ui-against-design-md が読む依頼の文なので、直したファイルが 0 件のときも出す。
out.push('調べ直すときは、次の文で頼んでください。');
out.push(`${p.folder} を調べ直して。`);
out.push(`プロジェクトのフォルダ: ${p.project}`);
out.push(`直したファイル: ${join(p.files.filter((f) => f.status === '書く').map((f) => f.path))}`);
if (p.unresolved.length) {
  out.push('画面のファイルを決められず、直していない指摘があります。');
  for (const u of p.unresolved) out.push(`${u.number}. ${u.url}(幅 ${join(arr(u.width))})の ${u.where}。推し量ったファイル: ${u.guessed_file}。理由: ${u.reason}`);
  const first = Math.min(...p.unresolved.map((u) => u.number));
  out.push(`直すときは、画面のファイルを決めて直してください。直さないときは、「${first} は直さない(理由)」の形で、番号と理由を返事に書いてください。`);
}
console.log(out.join('\n'));
process.exit(0);
