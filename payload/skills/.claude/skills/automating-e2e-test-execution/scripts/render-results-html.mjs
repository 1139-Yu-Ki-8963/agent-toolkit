#!/usr/bin/env node
// 目的: 結果のファイル、元のテストケースの md、仕分け、突き合わせの表「テストケースの修正の提案」、記録の最後の節から、7 つの画面を持つテスト結果のレポートの HTML を書く(step 7-5)
// 引数: <工程> <結果のファイルのパス>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: 結果のファイル、cases/<工程>/ のテストケースの場所.txt が指す元の md と仕分け.md と突き合わせ.md と記録.md、secrets/users.env と secrets/generated.env(値は HTML に書かずに伏せる)、assets/skill-output.css(スキルの出力の共通の見た目。HTML の <style> の先頭に入れる)
// 書くもの: reports/結果-<工程>-<番号>.html(番号は結果のファイルと同じ。既にあるときは書かない)。1 行目に書いたパスを標準出力に、呼び出しの誤りを標準エラーに出す。終了コードが 1 か 2 のときは、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す
// 終了コード: 0 は書けた、1 は同じ名前のファイルが既にある(上書きしない)、2 は呼び出しの誤りか、読むファイルがないか形が違うか、書けない。1 と 2 は中止する
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// スクリプトは、結果のファイルと、場所のファイルの 1 行目が指す元の md(確かめることと期待結果を ID でつないで引く)と、突き合わせの表「テストケースの修正の提案」、`cases/<工程>/仕分け.md`、`cases/<工程>/記録.md` の最後の見出し「E2E テストの作成と実行」の節を読み、`reports/結果-<工程>-<番号>.html`(番号は結果のファイルと同じ。人が見る HTML は `reports/` に置く)に、今回の結果、テストケースごとの結果、不合格(アプリの不具合の候補)、保留、テストケースの修正の提案、落ちたテストの仕分け、実行したコマンドの 7 つの画面を目次で切り替える 1 ファイルの HTML を書く。
// スクリプトは、保留の画面に、仕分けの同じ回の行にアプリの不具合の行を持つ行を、アプリの不具合の候補でもある行として判定の数とともに出し、次にすることを、提案の行の承認が空、「しない」、「する」(designing-black-box-test-cases で元の md を直して承認し、setting-up-e2e-test-data から実行し直す)、提案の行がない、設計書への質問がある、のそれぞれで別の文にする。
// 提案の画面は、突き合わせの表の 5 列のまま出す。
// スクリプトは、結果の値を、合格、不合格(アプリの不具合の候補)、保留(理由)の 3 つだけで出し、証跡のリンクを `reports/` から見た相対パスで作り、文字をすべて HTML のエスケープをする。
// スクリプトは、`secrets/users.env` と `secrets/generated.env` を node:util の parseEnv で読み、利用者の `_ID` と `_PASSWORD` の 4 文字以上の値を、HTML に書くすべての字(元の md の確かめることと期待結果、結果のファイル、仕分け、提案)で「<パスワードの字>」に伏せ、`secrets/` のファイルを読めないときは、終了コード 2 で止まる(ないファイルは読まない)。
// ── 確かめる中身の終わり ──
// 工程ごとのファイルは cases/<工程>/ に置く。元のテストケースの md のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.txt)の 1 行目とする。
// 元の md は読むだけで、書き換えない。
// 書く先: reports/結果-<工程>-<番号>.html(番号は結果のファイル cases/<工程>/結果-<番号>.md と同じ。人が見る HTML は reports/ に置く)。1 行目に書いたパスを出す。
// secrets/ の 2 つのファイルの利用者の _ID と _PASSWORD の値は、HTML に書くすべての字で「<パスワードの字>」に伏せる。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { e2ePath } from './e2e-layout.mjs';

// ── secrets の利用者の読み取り。check-preparation-gates.mjs、check-test-files.mjs、check-end-conditions.mjs、render-results-html.mjs に、ここから rolesOf までを同じ形で写す。──
// 秘密は secrets/ の 2 つのファイル(users.env は使う人が置く既にある利用者、generated.env はスクリプトが書く追加した利用者)だけに置き、スクリプトだけが読む。
// どちらも、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を持つ。<名前> は英大文字と数字と _、_ROLE はテストケースの「だれ:」の呼び名。
const SECRET_FILES = [e2ePath('.', 'secrets/users.env'), e2ePath('.', 'secrets/generated.env')];
// 変数の名前から利用者の <名前> と欄を取り出し、形の違う変数を見つけるため
const USER_VAR = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/;
// 2 つのファイルを node:util の parseEnv で読む。ないファイルは、利用者のいないファイルとする。読めないとき(EPERM ほか)は、ファイルと理由の符号を持つ誤りを投げる
// (呼ぶ側が終了コード 2 にし、サンドボックスの外で実行し直すため)。値は返すだけで、出さない。
// 戻り値: { files: [{ file, exists, pairs }](pairs は [変数の名前, 値] の配列)、users: [{ key, name, role, id, password, file }] }。
// users は users.env が先、ファイルの中は <名前> の順。name は <名前> を英小文字にし、_ を - にした利用者の名前(ログインの状態の名前)。
function readSecrets() {
  const files = [];
  const users = [];
  for (const file of SECRET_FILES) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { files.push({ file, exists: false, pairs: [] }); continue; }
      throw new Error(`${file} を読めない(${e.code})`);
    }
    const pairs = Object.entries(parseEnv(text));
    files.push({ file, exists: true, pairs });
    const get = (key, k) => pairs.find(([n]) => n === `E2E_USER_${key}_${k}`)?.[1] ?? '';
    // 利用者を、ファイルの中の <名前> の順に 1 人ずつ数えるため
    const keys = [...new Set(pairs.map(([n]) => n.match(USER_VAR)?.[1]).filter(Boolean))].sort();
    // ログインの状態の名前と、呼び名で利用者を引く lib/users.mjs と同じ名前にするため
    for (const key of keys) users.push({ key, name: key.toLowerCase().replaceAll('_', '-'), role: get(key, 'ROLE'), id: get(key, 'ID'), password: get(key, 'PASSWORD'), file });
  }
  return { files, users };
}
// 利用者の _ID と _PASSWORD の、min 文字以上の値を、長い順に返す(伏せる値は 4 文字以上、探す値は 6 文字以上)。
// 伏せる値(4 字以上)と探す値(6 字以上)を同じ関数で作り、長い値から先に伏せるため
const secretValues = (s, min) => [...new Set(s.users.flatMap((u) => [u.id, u.password]).filter((v) => v.length >= min))].sort((a, b) => b.length - a.length);
// 2 つのファイルの形の違反を、ファイルと <名前> と変数の名前だけで返す(値は出さない)。
// 変数は E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれかの形で、利用者ごとに 3 行が空でない値を持ち、同じ <名前> は 1 つのファイルだけにあり、パスワードは 6 字以上。
// generated.env の利用者は、<名前> が E2E_ で始まり、ID が e2e- で始まる。
function secretProblems(s) {
  const out = [];
  // secrets/ のファイルが、利用者ごとの 3 行の形だけを持つようにするため
  for (const { file, pairs } of s.files) for (const [n] of pairs) if (!USER_VAR.test(n)) out.push(`${file}: 変数 ${n} が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない`);
  const where = new Map();
  for (const u of s.users) {
    if (where.has(u.key) && where.get(u.key) !== u.file) out.push(`利用者 ${u.key}: ${where.get(u.key)} と ${u.file} の両方にある(1 つのファイルだけに置く)`);
    where.set(u.key, u.file);
    for (const k of ['ID', 'ROLE', 'PASSWORD']) if (!u[k.toLowerCase()]) out.push(`${u.file}: 利用者 ${u.key} の E2E_USER_${u.key}_${k} がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)`);
    if (u.password && u.password.length < 6) out.push(`${u.file}: 利用者 ${u.key} のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)`);
    if (u.file === SECRET_FILES[1] && (!u.key.startsWith('E2E_') || (u.id && !u.id.startsWith('e2e-')))) out.push(`${u.file}: 追加した利用者 ${u.key} の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない`);
  }
  return out;
}
// 呼び名ごとに、当たる利用者を引く役割の一覧を返す。_ROLE が呼び名と同じ利用者がいれば、呼び名だけ。いなくて、括弧(半角と全角)と鉤括弧の外の「か」で
// 2 つ以上に分かれ、分けた役割のどれかに _ROLE が同じ利用者がいる呼び名(「A か B」)は、分けた役割ごと。ほかは、呼び名だけ。
// 戻り値: [{ role, users }] の配列(users は _ROLE が role と同じ利用者。いないときは空)。
function rolesOf(name, users) {
  const has = (r) => users.filter((u) => u.role === r);
  if (has(name).length > 0) return [{ role: name, users: has(name) }];
  const parts = [''];
  let depth = 0;
  for (const c of name) {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === 'か' && depth === 0) parts.push(''); else parts[parts.length - 1] += c;
  }
  const roles = parts.map((x) => x.trim()).filter(Boolean);
  if (roles.length >= 2 && roles.some((r) => has(r).length > 0)) return roles.map((r) => ({ role: r, users: has(r) }));
  return [{ role: name, users: [] }];
}
// ── secrets の利用者の読み取り、ここまで ──

// 共通の見た目(assets/skill-output.css)と、このスキルの並びの CSS を、1 ファイルの出力の <style> に入れる
const SO_CSS = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'skill-output.css'), 'utf8');
const STYLE = SO_CSS + "\n\n\n\n*{box-sizing:border-box}\n\n.page{max-width:1180px;margin:0 auto;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:var(--so-space-xl)}\n.view{display:flex;flex-direction:column;gap:var(--so-space-xl)}.view[hidden]{display:none}\nh1{margin:0}h2{margin:0 0 var(--so-space-sm)}h3{margin:var(--so-space-md) 0 var(--so-space-sm)}\n.sub{color:var(--so-sub);font-size:var(--so-text-caption);line-height:var(--so-leading-caption)}.small{font-size:var(--so-text-caption)}.faint{color:var(--so-sub)}.dim{color:var(--so-sub)}.b{font-weight:var(--so-weight-h1);margin-bottom:var(--so-space-xs)}\n.lbl{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub);letter-spacing:.04em}.lbl.warn{color:var(--so-fix)}\n.mono{font-family:var(--so-mono);font-size:var(--so-text-caption);white-space:nowrap}\n.box,.card{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md)}.box{padding:var(--so-space-lg) var(--so-space-xl)}.card{overflow:hidden}\n.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--so-space-md) var(--so-space-3xl)}.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--so-space-sm) var(--so-space-2xl)}\n.tmp{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-accent-soft);color:var(--so-accent);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);white-space:nowrap}\n.off{font-size:var(--so-text-caption);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-xs);white-space:nowrap}\n.pill{display:inline-block;max-width:100%;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);line-height:var(--so-leading-h3);padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);border:1px solid var(--so-line);background:var(--so-th);color:var(--so-fg);white-space:nowrap}\n.pill.r-pass{background:var(--so-ok-bg);border-color:var(--so-ok-bg);color:var(--so-ok)}.pill.r-fail{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.pill.r-hold{background:var(--so-th);border-color:var(--so-accent);color:var(--so-accent)}.pill.r-none{background:var(--so-th);border-style:dashed;color:var(--so-sub)}\ndl dt{font-size:var(--so-text-caption);color:var(--so-sub)}dl dd{margin:var(--so-space-2xs) 0 0}\n.scroll{overflow-x:auto}\n.tbl{width:100%;border-collapse:collapse;font-size:var(--so-text-menu)}.tbl th{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);text-align:left;background:var(--so-th);padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line)}.tbl td{padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line);vertical-align:top;min-width:7em}\n.card header{display:flex;gap:var(--so-space-md);align-items:baseline;padding:var(--so-space-lg) var(--so-space-xl);border-bottom:1px solid var(--so-line)}.card h3{margin:0;flex:1}\n.card>dl{margin:0;padding:var(--so-space-lg) var(--so-space-xl)}\n.tmpbox{background:var(--so-th);border-top:1px solid var(--so-line);padding:var(--so-space-md) var(--so-space-xl);font-size:var(--so-text-menu)}.tmpbox ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-lg)}\n.res{border-top:1px dashed var(--so-line);font-size:var(--so-text-menu)}\n.num{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:var(--so-leading-h1)}.num small{font-size:var(--so-text-menu);font-weight:var(--so-weight-body);color:var(--so-sub)}.gone{color:var(--so-fg)}.new{color:var(--so-fix)}\n.note{font-size:var(--so-text-caption);color:var(--so-sub)}\n.mx{border-collapse:collapse;font-size:var(--so-text-menu);background:var(--so-surface);width:100%}.mx.wide{min-width:1000px}\n.mx th,.mx td{border:1px solid var(--so-line);padding:var(--so-space-sm) var(--so-space-md);vertical-align:top;text-align:left}.mx td{min-width:6em}.mx td.ln{min-width:0}.mx td.ids{min-width:18em}.mx thead th{background:var(--so-th);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub)}\n.ln{font-family:var(--so-mono);font-size:var(--so-text-caption);color:var(--so-sub);text-align:right}.src{font-family:var(--so-mono);font-size:var(--so-text-caption)}\n.k-rule{color:var(--so-fg);font-weight:var(--so-weight-h1)}.k-other{color:var(--so-accent)}.k-none{color:var(--so-sub)}\n.covered,.use{background:var(--so-accent-soft)}.nospec{background:var(--so-th);color:var(--so-sub)}.skip{color:var(--so-sub)}.offc{background:var(--so-th);color:var(--so-sub)}\n.miss{color:var(--so-fix);font-weight:var(--so-weight-h3)}\n@media (max-width:760px){.grid3,.grid4{grid-template-columns:minmax(0,1fr)}}";
const CSS_EXTRA = "\n.layout{display:grid;grid-template-columns:264px minmax(0,1fr);min-height:100vh}\n.side{position:sticky;top:0;height:100vh;overflow-y:auto;overflow-x:hidden;background:var(--so-surface);border-right:1px solid var(--so-line);padding:var(--so-space-xl) var(--so-space-md) var(--so-space-2xl) max(var(--so-space-md),env(safe-area-inset-left,0px))}\n.side[hidden]{display:none}.tocbtn{display:none}\n.stitle{font-size:var(--so-text-h2);font-weight:var(--so-weight-h1);padding:0 var(--so-space-sm)}.ssub{font-size:var(--so-text-caption);color:var(--so-sub);padding:var(--so-space-2xs) var(--so-space-sm) var(--so-space-md)}\n.swrow{display:flex;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);overflow:hidden;margin:0 var(--so-space-xs) var(--so-space-md)}.sw{flex:1;text-align:center;padding:var(--so-space-sm) 0;font-size:var(--so-text-menu);color:var(--so-sub);text-decoration:none}.sw.on{background:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}.sw.none{color:var(--so-sub)}\n.grp{font-size:var(--so-text-caption);color:var(--so-sub);letter-spacing:.04em;padding:var(--so-space-lg) var(--so-space-sm) var(--so-space-xs);font-weight:var(--so-weight-h3)}\n.item{display:flex;justify-content:space-between;gap:var(--so-space-sm);align-items:baseline;padding:var(--so-space-sm) var(--so-space-md);border-radius:var(--so-radius-sm);color:var(--so-fg);text-decoration:none;font-size:var(--so-text-menu)}.item>span:first-child{min-width:0}.item:hover{background:var(--so-th)}.item.on{background:var(--so-accent-soft);color:var(--so-accent);font-weight:var(--so-weight-h3)}\n.item .cnt{font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap}.item.sub2{padding-left:var(--so-space-2xl);font-size:var(--so-text-menu)}.item .ask{min-width:0;overflow-wrap:anywhere}\n.page{max-width:1120px;width:100%;margin:0;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) var(--so-space-3xl)}\n.view{gap:var(--so-space-md)}.view>p{margin:0}.crumb{font-size:var(--so-text-caption);color:var(--so-sub)}.view>h1{margin:0}.lead{color:var(--so-fg);font-size:var(--so-text-body)}\n.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--so-space-md)}.kpi{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-lg) var(--so-space-xl);min-width:0}.kpi.warn .num{color:var(--so-fix)}\n.diff{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);align-items:center;margin-top:var(--so-space-lg)}.dchip{background:var(--so-th);border-radius:var(--so-radius-sm);padding:var(--so-space-xs) var(--so-space-md);font-size:var(--so-text-caption)}.dchip.gone b{color:var(--so-fg)}.dchip.new b{color:var(--so-fix)}\n.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--so-space-md);margin-bottom:var(--so-space-md)}.grid2 ol{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-xl);font-size:var(--so-text-menu)}\n.rec{display:grid;gap:var(--so-space-md);margin:var(--so-space-md) 0 0}.rec>div{display:grid;grid-template-columns:12em minmax(0,1fr);gap:var(--so-space-md)}.baselist{margin:0;padding-left:var(--so-space-lg);max-height:24em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}\n@media (max-width:760px){.layout{display:block}.side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--so-line);padding:var(--so-space-md) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.tocbtn{display:block;width:100%;min-height:44px;padding:0 var(--so-space-xl);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);font-size:var(--so-text-body)}.side:not(.open) .sidebody{display:none}.side.open .sidebody{margin-top:var(--so-space-sm)}.page{padding:var(--so-space-lg) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.kpis,.grid2{grid-template-columns:repeat(2,minmax(0,1fr))}.rec>div{grid-template-columns:minmax(0,1fr);gap:var(--so-space-2xs)}}\n.side,.side *,.page,.page *{overflow-wrap:anywhere}\n.mono,.tmp,.off,.role,.chip,.kind{white-space:normal}\n.pill{white-space:nowrap}.tcl td.c-res{min-width:7em}.tcl td.c-date{min-width:8.5em}.tcl td.c-tester{min-width:9em}\n.view>.crumb,.view>.sub,.view>.note,.view>.small,.view>p,.view>h3{color:var(--so-fg)}\n.tbl td{background:var(--so-surface)}.filters{padding:var(--so-space-sm);background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md)}.tc-row:hover td{background:var(--so-accent-soft)}\n.mmeta dd.nw{white-space:nowrap}.sent{display:block;max-width:40em}.files{margin:0;padding:0;list-style:none;display:grid;gap:var(--so-space-xs)}.more>summary{cursor:pointer;font-size:var(--so-text-menu)}.more[open]>summary{margin-bottom:var(--so-space-md)}.more .msec{margin-bottom:var(--so-space-md)}\n.topnav nav{flex-wrap:wrap}.topnav nav[hidden]{display:none}.topnav a,.topnav span{white-space:nowrap}.topnav span.none{padding:var(--so-space-sm) var(--so-space-lg);color:var(--so-sub)}\n.bases summary{cursor:pointer}.bases ul{margin:var(--so-space-sm) 0 0;padding-left:var(--so-space-lg);max-height:16em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}\ntr.file th{background:var(--so-accent-soft);color:var(--so-accent);font-family:var(--so-mono);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3)}\n.mx.fx{min-width:1120px}\n.grid21{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:var(--so-space-md);font-size:var(--so-text-menu)}\n.col{display:flex;flex-direction:column;gap:var(--so-space-sm)}.row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:var(--so-space-sm)}\n.chips{display:flex;flex-wrap:wrap;gap:var(--so-space-xs)}.chip{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-th);border-radius:var(--so-radius-sm);padding:0 var(--so-space-sm);text-decoration:none;white-space:nowrap}\n.box ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-lg)}.num-r{text-align:right;white-space:nowrap}\n.kind{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md);white-space:nowrap}\n.k-欠落{background:var(--so-th);color:var(--so-fg)}.k-矛盾{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.k-曖昧{background:var(--so-surface);border-color:var(--so-accent);color:var(--so-accent)}\n.imp{margin-bottom:var(--so-space-xs)}.stg{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-2xs)}\ndetails.frow:target{outline:2px solid var(--so-accent)}\n.kpis.sum{grid-template-columns:repeat(7,minmax(0,1fr));gap:var(--so-space-sm)}.kpis.sum .kpi{padding:var(--so-space-md)}@media (max-width:1100px){.kpis.sum{grid-template-columns:repeat(4,minmax(0,1fr))}}@media (max-width:760px){.kpis.sum{grid-template-columns:repeat(2,minmax(0,1fr))}}\n.filters{display:flex;flex-wrap:wrap;gap:var(--so-space-sm)}.fbtn{font:inherit;font-size:var(--so-text-menu);min-height:44px;padding:0 var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);cursor:pointer}.fbtn[aria-pressed=\"true\"]{background:var(--so-accent);border-color:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}\n.tlist{max-height:70vh;overflow:auto;border:1px solid var(--so-line)}.tcl thead th{position:sticky;top:0}.tcl td.ck{min-width:14em}.tc-row{cursor:pointer}.tc-row:hover{background:var(--so-accent-soft)}\n.notrun{display:inline-block;margin-left:var(--so-space-xs);font-size:var(--so-text-caption);color:var(--so-warn);background:var(--so-warn-bg);border-radius:var(--so-radius-sm);padding:0 var(--so-space-sm)}\n.tcdlg{width:min(880px,calc(100vw - 24px));max-height:calc(100vh - 48px);padding:0;border:1px solid var(--so-line);border-radius:var(--so-radius-md);background:var(--so-surface);color:var(--so-fg);overflow:hidden}.tcdlg[open]{display:flex;flex-direction:column}.tcdlg::backdrop{background:rgba(0,0,0,.55)}\n.mbar{display:flex;gap:var(--so-space-sm);align-items:center;padding:var(--so-space-sm) var(--so-space-lg);border-bottom:1px solid var(--so-line);background:var(--so-th)}.mbar .pos{flex:1;font-size:var(--so-text-caption);color:var(--so-sub)}.mbar .fbtn:disabled{opacity:.4;cursor:default}\n.mbody{overflow:auto;min-height:0;padding:var(--so-space-lg) var(--so-space-xl);display:flex;flex-direction:column;gap:var(--so-space-lg);overflow-wrap:anywhere}.mbody>*{flex:none}.mbody h2,.mbody h3{margin:0}.mbody .tmpbox{border:1px solid var(--so-line);border-radius:var(--so-radius-sm)}\n.mmeta{display:grid;grid-template-columns:repeat(auto-fit,minmax(9em,1fr));gap:var(--so-space-sm) var(--so-space-lg);margin:var(--so-space-sm) 0 0}.msec{display:grid;gap:var(--so-space-md);margin:0}\n.hold{border:1px solid var(--so-accent);border-radius:var(--so-radius-sm);padding:var(--so-space-md) var(--so-space-lg)}.hold p{margin:var(--so-space-xs) 0 var(--so-space-md)}.prop{display:grid;gap:var(--so-space-xs);margin:var(--so-space-sm) 0 0;padding-top:var(--so-space-sm);border-top:1px dashed var(--so-line)}\n.full{grid-column:1/-1}\n.mx td.nw,.mx td.nw *{white-space:nowrap;overflow-wrap:normal}\n.path{display:inline-flex;max-width:100%;min-width:0;vertical-align:bottom;font-family:var(--so-mono);font-size:var(--so-text-caption)}.pdir{flex:0 100 auto;min-width:1.5em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pbase{flex:0 1 auto;min-width:0}\ndetails.tgroup{margin-top:var(--so-space-sm)}details.tgroup>summary{padding:var(--so-space-sm) var(--so-space-xs);cursor:pointer;font-size:var(--so-text-menu)}details.tgroup>summary .gt{font-weight:var(--so-weight-h1)}\ndetails.tmore>summary{padding:var(--so-space-sm) var(--so-space-xs);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu)}details.tmore:not([open])+.tclip tbody>tr:nth-child(n+41){display:none}\n.mono-w{font-family:var(--so-mono);font-size:var(--so-text-caption)}\n.cards-head{display:flex;flex-wrap:wrap;gap:var(--so-space-xs) var(--so-space-md);align-items:baseline}.cards-head h2{margin:0}\ndetails.tfile{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);margin-top:var(--so-space-sm)}details.tfile>summary{padding:var(--so-space-sm) var(--so-space-lg);cursor:pointer}\n.flist{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);overflow:hidden}\n.fhead,details.frow>summary{display:grid;grid-template-columns:5.5em 4em minmax(0,1.2fr) minmax(0,2fr) minmax(0,1fr);gap:var(--so-space-md);padding:var(--so-space-sm) var(--so-space-lg);align-items:baseline}\n.fhead{background:var(--so-th);font-size:var(--so-text-caption);color:var(--so-sub)}details.frow{border-top:1px solid var(--so-line)}details.frow>summary{cursor:pointer;list-style:none;font-size:var(--so-text-menu)}details.frow>summary::-webkit-details-marker{display:none}\n.fplace,.fprob,.fask{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fplace{color:var(--so-sub);font-size:var(--so-text-caption)}details.frow[open]>summary .fprob{white-space:normal}\n.fbody{margin:0;padding:var(--so-space-sm) var(--so-space-lg) var(--so-space-md);display:grid;gap:var(--so-space-sm);font-size:var(--so-text-menu);background:var(--so-th)}\n@media (max-width:760px){.fhead{display:none}details.frow>summary{grid-template-columns:5.5em minmax(0,1fr)}.fprob{grid-column:1/-1}.fplace,.fask{display:none}}\ndetails.fgroup{border-top:1px solid var(--so-line)}details.fgroup>summary{padding:var(--so-space-sm) var(--so-space-lg);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu);background:var(--so-th)}\n.empty{padding:var(--so-space-2xl);text-align:center}\n.hk{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md)}.hk-range{background:var(--so-th);color:var(--so-fg)}.hk-ref{background:var(--so-th);border-color:var(--so-th);color:var(--so-sub)}.hk-other{background:var(--so-surface);border-style:dashed;color:var(--so-sub)}\n@media (max-width:760px){.grid21{grid-template-columns:1fr}.topnav{flex-direction:column}.topnav nav{flex-wrap:nowrap}.topnav a,.topnav span.none{flex:1 1 auto;text-align:center;padding:var(--so-space-sm) var(--so-space-md);font-size:var(--so-text-menu)}}";
// 写した CSS にない、表の見出しを折り返さず、長い文、ID、パスの列に最小と最大の幅を持たせる決まり。
const CSS_REPORT = '\n.tbl th{white-space:nowrap}.tbl td.w{min-width:14em}.tbl td.id{min-width:10em;max-width:16em}.tbl td.p{min-width:12em;max-width:20em}';
const PROPOSAL = 'テストケースの修正の提案';
const RECORD = 'E2E テストの作成と実行';
const RESULT = '結果(合格、不合格、保留)';
// 期待結果の欄から、設計書の矛盾で外した項目の文を取り出すため。
const OMITTED = /外した項目: [^(]+\(設計書の矛盾。指摘-\d+\)/g;
// 結果の値を、合格、不合格(アプリの不具合の候補)、保留(理由)の 3 つの形だけにするため。
const VALUE = /^(合格|不合格\(アプリの不具合の候補\)|保留\((テストケースの修正の提案がある|設計書への質問がある|テストケースの修正の提案がある、設計書への質問がある)\))$/u;
const [stage, mdArg, ...extra] = process.argv.slice(2);
// 中止するときに、理由とユーザーが次にすることの 2 行を標準エラーに出す。<e2e のフォルダ> はカレントのフォルダ、<工程> は引数の値で埋める。
const abortLines = (why, next) => { console.error(`理由: ${why}`); console.error(`ユーザーが次にすること: ${next}`); };
const stop = (m) => {
  console.error(`呼び出しの誤り: ${m}`);
  abortLines(`テスト結果のレポートの HTML を書けないか、読むファイルの形が違う(${m})。`, `結果のファイル、場所のファイル \`${path.join(process.cwd(), 'cases', stage ?? '<工程>', 'テストケースの場所.txt')}\` が指す元の md、仕分け、突き合わせ、記録の列と節を、それぞれの雛形と比べ、\`${path.join(process.cwd(), 'secrets')}/\` のファイルを読めるかを確かめてから、もう一度依頼する。`);
  process.exit(2);
};
// 工程は / と \ を持たず . で始まらない名前とし、cases/ の外を指すパスを作らないため。
if (!stage || !mdArg || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('render-results-html.mjs <工程> <結果のファイルのパス>');
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のパスの末尾の / を外し、`${CASES}/<ファイルの名前>` の形でつなぐため。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const OUT_DIR = 'reports';
// 結果のファイルの名前 結果-<番号>.md から番号を取り、レポートの名前に同じ番号を付けるため。
const no = path.basename(mdArg).match(/^結果-(\d+)\.md$/)?.[1];
if (!no) stop(`結果のファイルの名前が 結果-<番号>.md の形でない: ${mdArg}`);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
// secrets/ の 2 つのファイルの利用者の _ID と _PASSWORD の 4 文字以上の値を、長い順に集める(ないファイルは読まない。読めないときは 2 で終える)。
// 元の md が字のまま書いたパスワードを、レポートに写さないため。
let hidden = [];
try { hidden = secretValues(readSecrets(), 4); } catch (e) { stop(e.message); }
// 集めた値は長い順なので、長い値から先に伏せ、パスワードの字を残さないため。
const mask = (s) => hidden.reduce((x, v) => x.split(v).join('<パスワードの字>'), s);
// 伏せてから & < > " ' をエスケープし、md の文字をタグとして読ませず、HTML に書くすべての字でパスワードの字を出さないため。
const esc = (s) => mask(String(s ?? '')).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// エスケープしていない | だけで区切り、\| を縦線の字に戻して、セルの値を画面に出す形で取り出すため。
const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

// md の表を、直前の見出しの文と見出しの深さとともに返す。コードの囲みの中は読まない。
function tables(text) {
  const lines = text.split('\n');
  const out = [];
  let title = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    // 見出しの文を控え、次の表がどの節のものかを知るため。
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { title = h[1].trim(); continue; }
    // 表の見出しの行と区切りの行の組を、表の始まりとするため。
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ title, cols: cells(lines[i]), rows: lines.slice(i + 2, j).map(cells), raw: lines.slice(i + 2, j) });
      i = j - 1;
    }
  }
  return out;
}
// 表の行を、列の名前を鍵にした組にする。
const objs = (t) => (t ? t.rows.map((r) => Object.fromEntries(t.cols.map((c, k) => [c, r[k] ?? '']))) : []);
function need(t, names, where) {
  for (const n of names) if (!t.cols.includes(n)) stop(`${where} に、列「${n}」がない`);
}

// 結果のファイル(ID と結果の 5 列)と、元のテストケースの md(確かめることと期待結果)を、ID でつなぐ。
const rt = tables(read(mdArg))[0];
if (!rt) stop(`${mdArg} に、結果の表がない`);
need(rt, ['ID', RESULT, '実際の結果', '証跡と不具合の番号'], mdArg);
const srcPath = read(`${CASES}/テストケースの場所.txt`).split('\n')[0].trim();
const src = tables(read(srcPath))[0];
if (!src) stop(`${srcPath} に、テストケースの表がない`);
need(src, ['ID', '確かめること', '期待結果'], srcPath);
const srcRows = new Map(objs(src).map((r) => [r.ID, r]));
const results = objs(rt);
// ID に現れない字でつないで 1 回で比べ、別の md の結果か、行の抜けた結果でレポートを書かないため。
if (results.map((r) => r.ID).join('\u0000') !== objs(src).map((r) => r.ID).join('\u0000')) stop(`${mdArg} の行の ID が、${srcPath} の行の ID と、同じ順で 1 行ずつ同じでない`);
const cases = results.map((r) => ({ ID: r.ID, 確かめること: srcRows.get(r.ID)['確かめること'], 期待結果: srcRows.get(r.ID)['期待結果'], [RESULT]: r[RESULT], 実際の結果: r['実際の結果'], 証跡と不具合の番号: r['証跡と不具合の番号'] }));
for (const c of cases) if (!VALUE.test(c[RESULT])) stop(`${mdArg}: ${c.ID} の結果「${c[RESULT]}」が、合格、不合格(アプリの不具合の候補)、保留(理由)のどれでもない`);
const matchPath = `${CASES}/突き合わせ.md`;
const pt = tables(read(matchPath)).find((x) => x.title === PROPOSAL);
if (!pt) stop(`${matchPath} に、見出し「${PROPOSAL}」の下の表がない`);
need(pt, ['ID', '元の文', '直す案', '根拠', '承認'], matchPath);
const proposals = objs(pt);
const sortPath = `${CASES}/仕分け.md`;
const st = tables(read(sortPath))[0];
if (!st) stop(`${sortPath} に、表がない`);
need(st, ['ID', '分類', '原因', '4 点の点検', '判定(はいの数/人数)', '根拠', '直したか'], sortPath);
const sorts = objs(st);
const lastSort = new Map(sorts.map((r) => [r.ID, r]));
// 同じ回の仕分けの行: ID ごとの最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行。
const roleOf = (r) => String(r['原因'] ?? '').match(/^役割 ([^:]+):/)?.[1];
function roundOf(id) {
  const last = sorts.map((r, k) => (r.ID === id ? k : -1)).filter((k) => k >= 0).pop();
  if (last === undefined) return [];
  const group = [sorts[last]];
  if (roleOf(sorts[last])) for (let k = last - 1; k >= 0 && sorts[k].ID === id && roleOf(sorts[k]) && !group.some((g) => roleOf(g) === roleOf(sorts[k])); k--) group.unshift(sorts[k]);
  return group;
}
// 記録は、同じ見出しの節が追加されていくので、最後の節だけを読む。
const recPath = `${CASES}/記録.md`;
const recText = read(recPath);
const at = recText.lastIndexOf(`\n## ${RECORD}`);
if (at < 0 && !recText.startsWith(`## ${RECORD}`)) stop(`${recPath} に、見出し「${RECORD}」の節がない`);
const recTables = tables(recText.slice(Math.max(at, 0)));
const logT = recTables.find((x) => x.title === '実行したコマンド');
if (!logT) stop(`${recPath} の最後の節に、節「実行したコマンド」の表がない`);
need(logT, ['時刻', 'コマンド'], `${recPath} の節「実行したコマンド」`);

// 証跡のリンクを、reports/ から見た相対パスで作る。ないファイルへのリンクは作らない。
// パスを字ごとにエスケープし、日本語や空白を持つパスでも、レポートを開いた場所からリンクをたどれるようにするため。
const rel = (p) => path.relative(path.resolve(OUT_DIR), path.resolve(p)).split(path.sep).map(encodeURIComponent).join('/');
// パスをフォルダの部分と名前の部分に分け、長いパスのフォルダの部分を「…」で切り、名前の部分を全部出すため。
const pathHtml = (p) => { const k = p.lastIndexOf('/') + 1; return `<span class="path"><span class="pdir">${esc(p.slice(0, k))}</span><span class="pbase">${esc(p.slice(k))}</span></span>`; };
const link = (p) => (fs.existsSync(p) ? `<a href="${esc(rel(p))}">${pathHtml(p)}</a>` : pathHtml(p));
function evidence(c) {
  // 列「証跡と不具合の番号」のバッククォートで囲んだ字を、report.json のパスとして取り出すため。
  const reps = [...c['証跡と不具合の番号'].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const traces = [];
  if (!c[RESULT].startsWith('合格')) {
    for (const r of reps) {
      // テストごとのフォルダは、report.json と同じフォルダの results/ の下にあるため。
      const d = path.join(path.dirname(r), 'results');
      let names = [];
      try { names = fs.readdirSync(d); } catch { /* 実行の結果のフォルダの下にテストのフォルダがないときは、trace.md を添えない */ }
      // 名前が <工程>-<ID> を含み、trace.md を持つフォルダを、落ちたテストの画面の記録とするため。
      for (const n of names) if (n.includes(`${stage}-${c.ID}`) && fs.existsSync(path.join(d, n, 'trace.md'))) traces.push(`${d}/${n}/trace.md`);
    }
  }
  return [...reps, ...traces].map(link).join('・') || 'なし';
}
// 結果の値ごとに札の色を変え、合格、不合格、保留を見分けられるようにするため。
const pill = (v) => `<span class="pill ${v === '合格' ? 'r-pass' : v.startsWith('不合格') ? 'r-fail' : 'r-hold'}">${esc(v)}</span>`;
const dd = (label, body, full = true) => `<div${full ? ' class="full"' : ''}><dt>${esc(label)}</dt><dd>${body}</dd></div>`;
const asks = (id) => proposals.filter((x) => x.ID === id);
// 仕分けの ID ごとの同じ回の行に、分類がアプリの不具合の行があれば、その行の判定と根拠を返す。ほかは null を返す。
function bugOf(id) {
  const s = roundOf(id).find((r) => r['分類'] === 'アプリの不具合');
  if (!s) return null;
  // 判定の値「<はいの数>/<人数>」を分け、いいえの数を人数から引いて出すため。
  const m = String(s['判定(はいの数/人数)'] ?? '').match(/^(\d+)\/(\d+)$/);
  return { vote: m ? `判定 ${m[1]} 対 ${m[2] - m[1]}` : '判定 なし', basis: s['根拠'] || 'なし' };
}
// 保留の行の次にすることを、提案の行の状態(承認が空、しない、する、行がない)と設計書への質問で分けて作る。このスキルは、提案をどのファイルにも入れない。
const NEXT = {
  empty: '突き合わせの表「テストケースの修正の提案」の列「承認」に「する」か「しない」を書く',
  no: '提案を採らないと決めた。テストケースの期待結果を正とし、アプリの担当者に、このアプリの動作が不具合かを確かめる',
  yes: 'designing-black-box-test-cases で元のテストケースの md を直して承認し、setting-up-e2e-test-data から実行し直す',
  none: '表「テストケースの修正の提案」に、この ID の承認を待つ行がない。仕分けの根拠から、提案の行を追加する',
};
function next(c) {
  const out = [];
  if (c[RESULT].includes('テストケースの修正の提案がある')) {
    const ps = asks(c.ID);
    // 提案の状態(承認が空、しない、する)ごとに、人がすることを 1 つに決めるため。ほかの値は null にして後で除く。
    for (const x of ps) out.push(x['承認'] === '' ? NEXT.empty : x['承認'] === 'しない' ? NEXT.no : x['承認'] === 'する' ? NEXT.yes : null);
    if (!out.some(Boolean)) out.push(NEXT.none);
  }
  // 期待結果の欄の 指摘-<番号> を集め、設計書の作成者に確かめる指摘を示すため。
  if (c[RESULT].includes('設計書への質問がある')) out.push(`${[...c['期待結果'].matchAll(/指摘-\d+/g)].map((m) => m[0]).join('、') || '仕分けの行'} を設計書の作成者に確かめる`);
  // 同じ文を 2 回出さないため。
  return [...new Set(out.filter(Boolean))].join('。');
}

// テストケースのカードを作る。合格の行は証跡だけを持ち、ほかの行は期待結果とアプリの動作も持つ。
function caseCard(c, i) {
  const v = c[RESULT];
  const body = [];
  if (v !== '合格') body.push(dd('期待結果(テストケースのまま)', esc(c['期待結果'])), dd('アプリの動作', esc(c['実際の結果'])));
  // 期待結果の欄から外した項目の文を集め、設計書への質問のもとを出すため。
  const om = [...c['期待結果'].matchAll(OMITTED)].map((m) => m[0].replace('外した項目: ', ''));
  if (om.length) body.push(dd('外した項目', esc(om.join('、'))));
  const ps = asks(c.ID);
  if (ps.length) body.push(dd('提案', ps.map((x) => `${esc(x['元の文'])} → ${esc(x['直す案'])}(承認: ${esc(x['承認'] || '空')})`).join('<br>')));
  const bug = v.startsWith('保留') ? bugOf(c.ID) : null;
  if (bug) body.push(dd('アプリの不具合の候補', `${esc(bug.vote)}。根拠: ${esc(bug.basis)}`));
  body.push(dd('証跡', evidence(c)));
  return `<details class="card" id="case-${i}"><summary><span class="mono">${esc(c.ID)}</span><span class="ck">${esc(c['確かめること'])}</span>${pill(v)}</summary><dl class="grid3">${body.join('')}</dl></details>`;
}
// 不合格のカードを作る。判定と 4 点の点検と根拠は、仕分けの ID ごとの最後の行から取る。
function failCard(c, i) {
  const s = lastSort.get(c.ID) ?? {};
  // 判定の値「<はいの数>/<人数>」を分け、いいえの数を人数から引いて出すため。
  const m = String(s['判定(はいの数/人数)'] ?? '').match(/^(\d+)\/(\d+)$/);
  const vote = m ? `判定 ${m[1]} 対 ${m[2] - m[1]}` : '判定 なし';
  // 最初のカードだけを開く。4 点の点検の区切りの「、」は、証跡の区切りと同じ「・」にそろえるため。
  return `<details class="card" id="fail-${i}"${i === 0 ? ' open' : ''}><summary><span class="mono">${esc(c.ID)}</span><span class="ck">${esc(c['確かめること'])}</span><span class="sub">${esc(vote)}</span></summary><dl class="grid3">${dd('期待結果(テストケースのまま)', esc(c['期待結果']), false)}${dd('アプリの動作', esc(c['実際の結果']), false)}${dd('根拠', esc(s['根拠'] ?? 'なし'), false)}${dd('4 点の点検', esc(String(s['4 点の点検'] ?? 'なし').replaceAll('、', '・')))}${dd('証跡', evidence(c))}</dl></details>`;
}
// カードが 50 枚を超えるときは、50 枚ごとの開け閉めできる組に分け、最初の組だけを開く。
function cardList(cards, ids) {
  if (cards.length === 0) return '<p class="box empty">当たるテストケースがない。</p>';
  if (cards.length <= 50) return `<div class="cardlist">${cards.join('')}</div>`;
  const out = [];
  // 1,000 件でも画面の高さが上限を超えないようにするため。
  for (let k = 0; k < cards.length; k += 50) out.push(`<details class="tgroup"${k === 0 ? ' open' : ''}><summary><span class="gt">${esc(ids[k])}〜${esc(ids[Math.min(k + 50, cards.length) - 1])}</span> ${Math.min(50, cards.length - k)} 件</summary><div class="cardlist">${cards.slice(k, k + 50).join('')}</div></details>`);
  return out.join('');
}
// 列の名前ごとの、セルの幅の種類(id は ID、w は長い文、p はパス)。
const KIND = { ID: 'id', 元の文: 'w', 直す案: 'w', 変えた文: 'w', 承認した提案: 'w', 次にすること: 'w', アプリの不具合の候補: 'w', 原因: 'w', '4 点の点検': 'w', 変える前の確かめる文: 'w', 変えた後の確かめる文: 'w', コマンド: 'w', 根拠: 'p', 直したファイル: 'p', 落ちた実行: 'p' };
// 表を作る。40 行を超えるときは、41 行目から先を、開くと出る形にする。
function table(cols, rows) {
  if (rows.length === 0) return '<p class="box empty">行がない。</p>';
  // 幅の広い表を横に動く枠に入れ、長い表でも画面の高さが上限を超えないようにするため。
  const body = `<div class="box scroll${rows.length > 40 ? ' tclip' : ''}" style="padding:0"><table class="tbl"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr class="r">${r.map((x, k) => `<td${KIND[cols[k]] ? ` class="${KIND[cols[k]]}"` : ''}>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return rows.length > 40 ? `<details class="tmore"><summary>41 行目から先の ${rows.length - 40} 行を出す</summary></details>${body}` : body;
}

const fails = cases.filter((c) => c[RESULT].startsWith('不合格'));
const holds = cases.filter((c) => c[RESULT].startsWith('保留'));
const holdAsk = holds.filter((c) => c[RESULT].includes('テストケースの修正の提案がある')).length;
const holdQ = holds.filter((c) => c[RESULT].includes('設計書への質問がある')).length;
const waiting = holds.filter((c) => asks(c.ID).some((x) => x['承認'] === '')).length;
const fixed = new Map();
// 仕分けの直したかが「はい」の行を ID ごとに控え、同じ ID を 1 件と数えるため。
for (const r of sorts) if (r['直したか'] === 'はい') fixed.set(r.ID, r['分類']);
const fixedBy = [...new Set(fixed.values())].map((k) => `${k} ${[...fixed.values()].filter((x) => x === k).length}`).join('・') || 'なし';
const counts = { cases: cases.length, pass: cases.filter((c) => c[RESULT] === '合格').length, fail: fails.length, hold: holds.length, prop: proposals.length, sort: sorts.length, log: logT.rows.length };
const idx = new Map(cases.map((c, i) => [c, i]));
const holdBug = holds.filter((c) => bugOf(c.ID)).length;
const kpi = (label, num, sub, ng = false) => `<div class="kpi"><div class="lbl">${esc(label)}</div><div class="num${ng ? ' new' : ''}">${num} <small>件</small></div><div class="sub">${esc(sub)}</div></div>`;
// 今回の結果のほかの画面は隠しておき、目次で切り替える 7 つの画面を同じ形で作るため。
const view = (id, crumb, title, lead, body) => `<section class="view" id="${id}"${id === 'now' ? '' : ' hidden'}><div class="crumb">${esc(crumb)}</div><h1>${esc(title)}</h1><p class="lead">${esc(lead)}</p>${body}</section>`;
const item = (v, label, cnt, unit, sub = false) => `<a class="item${sub ? ' sub2' : ''}" href="#${v}" data-v="${v}"${cnt == null ? '' : ` data-n="${cnt}"`}><span>${esc(label)}</span>${cnt == null ? '' : `<span class="cnt">${cnt} ${unit}</span>`}</a>`;

const views = [
  view('now', stage, '今回の結果', `${cases.length} 件のすべてを実行し、合格 ${counts.pass} 件、不合格(アプリの不具合の候補) ${counts.fail} 件、保留 ${counts.hold} 件に分かれた。保留のうち ${waiting} 件は、テストケースの修正の提案の承認を待ち、${holdBug} 件は、アプリの不具合の候補でもある。`,
    `<div class="kpis">${kpi('合格', counts.pass, `${cases.length} 件のうち`)}${kpi('不合格(アプリの不具合の候補)', counts.fail, '判定者の多数が「はい」', true)}${kpi('保留', counts.hold, `修正の提案 ${holdAsk}・設計書への質問 ${holdQ}(両方を持つ件は両方に数える)`)}${kpi('仕分けで直したテスト', fixed.size, fixedBy)}</div><p class="note">結果は 3 つだけ。合格、不合格(アプリの不具合の候補)、保留(テストケースの修正の提案がある、または設計書への質問がある)。コードの誤り、準備の不足、時々落ちるが 1 件でも直らないときは、結果もこのレポートも書かず、「未完了」としてチャットに報告する。</p>`),
  view('cases', stage, 'テストケースごとの結果', '1 行を押すと、期待結果、アプリの動作、証跡が開く。', cardList(cases.map(caseCard), cases.map((c) => c.ID))),
  view('fail', `${stage}・結果`, '不合格(アプリの不具合の候補)', '4 点の点検をすべて通り、判定者の多数がアプリの不具合と答えたテストケース。アプリの担当者に確かめる。', cardList(fails.map(failCard), fails.map((c) => c.ID))),
  view('hold', `${stage}・結果`, '保留', 'テストケースの修正の提案がある件と、設計書への質問がある件。合格にも不合格にもしない。列「アプリの不具合の候補」が「はい」の件は、判定者の多数がアプリの不具合と答えた件でもある。', table(['ID', '保留の理由', 'アプリの不具合の候補', '次にすること'], holds.map((c) => { const b = bugOf(c.ID); return [`<a class="mono" href="#case-${idx.get(c)}">${esc(c.ID)}</a>`, pill(c[RESULT]), b ? esc(`はい(${b.vote})`) : 'いいえ', esc(next(c))]; }))),
  view('prop', `${stage}・人が決めること`, 'テストケースの修正の提案', '突き合わせの表のまま。このスキルは、提案を元の md にもほかのファイルにも入れない。空と「しない」の提案は、元の文のまま実行し、結果を保留にする。列「承認」に「する」と書いた提案は、designing-black-box-test-cases で元の md を直して承認し、setting-up-e2e-test-data から実行し直す。', table(['ID', '元の文', '直す案', '根拠', '承認'], proposals.map((x) => [`<span class="mono">${esc(x.ID)}</span>`, esc(x['元の文']), esc(x['直す案']), pathHtml(x['根拠']), x['承認'] ? esc(x['承認']) : '<span class="faint">(空)</span>']))),
  view('sort', `${stage}・記録`, '落ちたテストの仕分け', '仕分けの md の行のまま。ID ごとの最後の行の分類が、アプリの不具合か保留になっている。', table(st.cols, st.rows.map((r) => r.map(esc)))),
  view('log', `${stage}・記録`, '実行したコマンド', '記録の最後の節「実行したコマンド」のまま。', table(logT.cols, logT.rows.map((r) => r.map(esc)))),
];
const side = `<nav class="side" aria-label="目次"><button type="button" class="tocbtn" aria-expanded="false">目次</button><div class="sidebody"><div class="stitle">E2E テストの結果</div><div class="ssub">${esc(`${stage}・${path.basename(mdArg)}・テストケース ${cases.length} 件`)}</div>${item('now', '今回の結果')}<div class="grp">結果</div>${item('cases', 'テストケースごとの結果', counts.cases, '件')}${item('fail', '不合格(アプリの不具合の候補)', counts.fail, '件', true)}${item('hold', '保留', counts.hold, '件', true)}<div class="grp">人が決めること</div>${item('prop', 'テストケースの修正の提案', counts.prop, '件')}<div class="grp">記録</div>${item('sort', '落ちたテストの仕分け', counts.sort, '行')}${item('log', '実行したコマンド', counts.log, '件')}</div></nav>`;
// 確かめのスクリプトが件数を読み、< を書き換えて、ページの中のスクリプトを閉じないようにするため。
const summary = JSON.stringify({ stage, no: +no, md: path.basename(mdArg), ...counts }).replace(/</g, '\\u003c');
// VIEWS の並びは views の配列と同じ 7 つの画面とし、ハッシュがほかの要素を指すときは、その要素を含む画面を開くため。
const script = "var VIEWS=['now','cases','fail','hold','prop','sort','log'];function show(){var h=decodeURIComponent(location.hash.slice(1)),v=h,t=null;if(VIEWS.indexOf(v)<0){var e=h?document.getElementById(h):null,s=e&&e.closest?e.closest('.view'):null;v=s?s.id:'now';t=s?e:null;}document.querySelectorAll('.view').forEach(function(x){x.hidden=x.id!==v;});document.querySelectorAll('.side .item').forEach(function(a){a.classList.toggle('on',a.dataset.v===v);});var sd=document.querySelector('.side');sd.classList.remove('open');sd.querySelector('.tocbtn').setAttribute('aria-expanded','false');if(t){for(var p=t;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;t.scrollIntoView();}else window.scrollTo(0,0);}document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.tocbtn');if(!b)return;var n=b.closest('.side');n.classList.toggle('open');b.setAttribute('aria-expanded',n.classList.contains('open')?'true':'false');});window.addEventListener('hashchange',show);show();";
const html = `<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(`E2E テストの結果 ${stage} ${no}`)}</title>\n<style>\n${STYLE}${CSS_EXTRA}${CSS_REPORT}\n</style></head><body>\n<div class="layout">\n${side}\n<main class="page">\n${views.join('\n')}\n</main></div>\n<script id="summary" type="application/json">${summary}</script>\n<script>${script}</script></body></html>\n`;

// reports/ を作り、同じ名前のファイルが既にあるときは、上書きせずに終了コード 1 で終える。
const out = `${OUT_DIR}/結果-${stage}-${no}.html`;
try { fs.mkdirSync(OUT_DIR, { recursive: true }); } catch (e) { stop(`フォルダを作れない: ${OUT_DIR}(${e.code})`); }
try { fs.writeFileSync(out, html, { flag: 'wx' }); } catch (e) {
  if (e.code === 'EEXIST') {
    console.log(`既にある: ${out}(上書きしない)`);
    abortLines(`${path.join(process.cwd(), out)} が既にあり、上書きしない。`, '前のレポートを別の場所に写して消してから、もう一度依頼する。');
    process.exit(1);
  }
  stop(`書けない: ${out}(${e.code})`);
}
console.log(out);
console.log(`テストケース ${counts.cases} 件(合格 ${counts.pass}、不合格 ${counts.fail}、保留 ${counts.hold})、提案 ${counts.prop} 件、仕分け ${counts.sort} 行、実行したコマンド ${counts.log} 件`);
