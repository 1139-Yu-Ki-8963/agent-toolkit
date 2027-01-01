#!/usr/bin/env node
// 目的: テストデータの準備で、テストケースの JSON を調べ、工程ごとのファイルを書き、追加する利用者の秘密の値のファイルを書き、試しのテストを片づける 1 本。動作の名前で分かれる
// 引数: <動作> [動作ごとの引数]...
// 読むもの: 動作ごと(下の各動作の行と、そのあとの「読むもの」の行)
// 書くもの: 動作ごと(下の各動作の行と、そのあとの「書くもの」の行)
// 終了コード: 動作ごと(下の各動作の「終了コード」の行)。知らない動作は 2
// 2 つ以上の step が使う理由: 引数の違い
// 動作ごとの引数と終了コード:
//   inspect: テストケースの JSON を読み、shared/まとめ.sql/テストケース.sql で形を確かめ、工程、行の ID、元の JSON の絶対パス、場所の JSON のパス、テストベースを JSON で出す。テストケースの JSON は書き換えない
//     引数: "<テストケースの JSON のパス>" "<アプリのリポジトリのパス>"
//     終了コード: 0 は進めてよい。1 は形が shared/まとめ.sql/テストケース.sql の決めた形と違うか、行が 0 行。2 は呼び出しの誤り(JSON のパスが「なし」のときを含む)か、読めないか、アプリのリポジトリが git のリポジトリでない
//   place: 元のテストケースの JSON の形を確かめ、違反がないときだけ、元の JSON の絶対パスを持つ場所の JSON を e2e のフォルダに書く。--compare のときは、書かずに今の中身と比べた結果を出す。--ask のときは、中身が同じなら書かず、ないなら書き、この実行の前からあり中身が違うときは、書かずに「上書きするファイル: <パス>」を出して終了コード 4 で終わる
//     引数: [--compare か --ask] "<元のテストケースの JSON のパス>" "<e2e のフォルダ>"(引数なしの形は、上書きしてよいと決まったあとに書く)
//     終了コード: 0 は違反なし(--ask では、同じで書かなかったか、なかったので書いた)。1 は違反あり。2 は呼び出しの誤りか、読めないか書けない。4 は --ask で、場所の JSON がこの実行の前からあり中身が違う(書いていない)
//   generated-env: secrets/generated.env に、追加する利用者ごとの E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を、乱数のパスワードで追加する。使う人が実行する。値は画面に出さない
//     引数: "<e2e のフォルダ>" <名前> <呼び名> [<名前> <呼び名> ...]
//     終了コード: 0 は書けた。2 は呼び出しの誤りか、書けない
//   finish-try: 試しのテストを最後に全件実行し、件数のファイル work/logs/counts.json を work/results/try/counts.json に写し、cases/<工程>/ の試しのテストのファイルを、import のパスの頭を ../../../lib/ に書き直して work/.e2e/try-files/ の今の中身と比べて書き、cases/<工程>/ の試しのテストのファイルを消す。この実行の前からあり中身が違う try-files のファイルがあるときは、書かずに止める
//     引数: "<e2e のフォルダ>" <工程> [--write] [--written "<e2e のフォルダからの try-files のパス>"]...(--write は、全件の実行と件数の写しをせずに、比べて書いて消すだけを、上書きするファイルがあっても行う。--written は、この実行で既に書いた try-files のパスで、上書きするファイルに数えない)
//     終了コード: 0 は書いて消した(中身が同じファイルは書かない)。4 はこの実行の前からあり中身が違う try-files のファイルがある(書かず、消さず、標準出力の JSON の欄「上書きするファイル」にパスの一覧)。1 は report.json か counts.json がないか、書けないか消せない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。2 は呼び出しの誤り
//   matching: 突き合わせの決定の JSON から突き合わせの JSON を作り、前の突き合わせの写しの承認を書き込み、references/ の形と決まりで確かめて、cases/<工程>/突き合わせ.json の今の中身と比べて、中身が違うときだけ書く。この実行の前からあり中身が違うときは、書かずに止める
//     引数: "<e2e のフォルダ>" <工程> "<突き合わせの決定の JSON>" "<元のテストケースの JSON>" [--yes] [--written](--yes は、上書きしてよいとユーザーが答えたあとに書く。--written は、突き合わせをこの実行で既に書いたので、上書きに数えない)
//     終了コード: 0 は書いたか、中身が同じで書かなかった。4 はこの実行の前からあり中身が違う突き合わせがある(書かず、標準出力の JSON の欄「上書きするファイル」にパス)。1 は前の写しか元の JSON か突き合わせを読めないか、書けないか、作った突き合わせが決まった形でない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。2 は呼び出しの誤りか、JSON を読めないか形が違う
// 読むもの: 動作ごと(各動作の前の行)
// 書くもの: 動作ごと(各動作の前の行)。generated-env は秘密の値を画面に出さない
// 終了コード: 動作ごと(上の行)。知らない動作は 2
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJsonFile, validateCases, matchingTables, APPROVAL_NONE, PROPOSAL_HEAD } from '../../共通/scripts/test-cases-json.mjs';
import { linkProblems } from '../../共通/scripts/test-cases.mjs';
import { judgeSync, 一時の置き場で消す, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
// node:util の parseEnv がない版でも版の確かめまで進めるように、名前を指して import せず、使うときに引く
import util from 'node:util';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { tryFileOwner, tryUnknown } from '../../共通/scripts/e2e-layout.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

// 準備の JSON の、形の外れと行をまたぐ外れ。同じ決まりを、人が打つときは 確かめる.mjs に渡す
const setupErrors = (name, obj) => judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/準備の外れ.sql', import.meta.url)), inputs: { 中身: { 中身: obj }, 形: { 値: fileURLToPath(new URL(`../references/${encodeURIComponent(name)}.schema.json`, import.meta.url)) } } }).問題.map((p) => {
  if (p.終了 === 2) throw new Error(p.理由);
  return p.場所 === null ? p.理由 : `${p.場所}: ${p.理由}`;
});

// NUL と片方だけのサロゲートは SQL を通すと変わるので、text と other にない私用領域の字に替えて渡し、戻す
function 替える(text, other) {
  const { 替える: send, 戻す } = 字を替える([text, other]);
  return { sent: send(text), 戻す };
}

// 突き合わせの決定の JSON を使えるかを references/まとめ.sql/突き合わせの決定.sql に決めさせる。使えないときは {終了, 理由, 直し方} を返す
function decisionStop(file, value, error) {
  const { sent, 戻す } = 替える(error, file);
  // 深い入れ子で SQL の JSON の読み取りが止まらないように、最上位の欄の型が分かる値だけを渡す
  const shallow = () => Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [k, v === null || typeof v !== 'object' ? v : Array.isArray(v) ? [] : {}]));
  const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/突き合わせの決定.sql', import.meta.url)), inputs: { 道: { 値: file }, ...(error === undefined ? { 決定: { 中身: shallow() } } : { 誤り: { 値: sent } }) } }).問題;
  return p ? { ...p, 理由: 戻す(p.理由) } : null;
}

// 上書きの前に聞くものを references/まとめ.sql/上書きの確認.sql に決めさせ、比べた のうち当たる件を返す
const toAsk = (compared, written, noAsk) => judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/上書きの確認.sql', import.meta.url)), inputs: { 比べ: { 中身: { 比べた: compared.map((x) => ({ パス: JSON.stringify(x.パス), 結果: x.結果 })), 聞かない: written.map((w) => JSON.stringify(w)), 聞かず: noAsk } } } }).出す物.聞く.map((i) => compared[i]);

// ── inspect ──
// 読むもの: <テストケースの JSON のパス>
// 書くもの: なし(JSON を標準出力に出し、中止するときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す)
function inspect(argv) {
  const [jsonPath, appPath] = argv;
  // 中止の表示の「理由」と「ユーザーが次にすること」を、実行者が写せる 2 行で出すため
  const abort = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };
  // 引数と、読めたかと git の結果の合否は references/まとめ.sql/元を調べる前.sql が決める
  const check = (more, 戻す = (s) => s) => {
    const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/元を調べる前.sql', import.meta.url)), inputs: { 道: { 値: jsonPath ?? '' }, アプリ: { 値: appPath ?? '' }, ...more } }).問題;
    if (!p) return;
    if (p.場所 !== '呼び出し') abort(p.終了, 戻す(p.理由), p.直し方);
    console.error(`呼び出しの誤り: ${p.理由}。直し方: ${p.直し方}`);
    process.exit(p.終了);
  };
  check({});
  let obj, readError;
  try { obj = readJsonFile(jsonPath); } catch (e) { readError = e.message; }
  if (readError !== undefined) {
    const { sent, 戻す } = 替える(readError, jsonPath + appPath);
    check({ 読めない: { 値: sent } }, 戻す);
  }
  check({ git: { 値: String(spawnSync('git', ['-C', appPath, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status) } });

  const problems = validateCases(obj);
  // 形が合ったときだけ、節「テストベースへの指摘」の引用が、テストベースのファイルの行にあるかを確かめる
  if (problems.length === 0) problems.push(...linkProblems(jsonPath, obj));
  const absPath = fs.realpathSync(jsonPath);
  // 結果の欄と、中止するかとその理由は references/まとめ.sql/元を調べた後.sql が決める
  const { 結果 } = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/元を調べた後.sql', import.meta.url)), inputs: { 元: { 中身: obj }, 外れ: { 中身: problems }, 道: { 中身: jsonPath } } }).出す物;
  const { 工程, ID: ids, テストベース, 中止 } = 結果;
  const placePath = path.join(path.resolve(appPath), 'e2e', 'cases', 工程, 'テストケースの場所.json');

  console.log(JSON.stringify({ 工程, 形の問題: 結果.形の問題, 行の数: ids.length, '行の ID': ids, '外れの件数': problems.length, '元の JSON の絶対パス': absPath, 場所のファイルのパス: placePath, テストベース }, null, 2));
  for (const p of problems) console.error(p);
  if (中止 !== null) abort(1, 中止.理由, 中止.次);
  process.exit(0);
}

// ── place ──
// 読むもの: <元のテストケースの JSON のパス>(読むだけで、書き換えず、写しも作らない)、<e2e のフォルダ>/cases/<工程>/テストケースの場所.json
// 書くもの: <e2e のフォルダ>/cases/<工程>/テストケースの場所.json(--compare のときと、--ask で「同じ」か「違う」のときは書かない)。標準出力に「提案: 」の行と、「同じ: <パス>」「違う: <パス>」「ない: <パス>」「書いた: <パス>」「上書きするファイル: <パス>」の行を出す
// 元の JSON は読むだけで、書き換えず、写しも作らない。場所の JSON は {"テストケースの JSON": "<絶対パス>"} の 1 欄だけを持つ。
// テストケースの JSON の形は、designing-black-box-test-cases と同じ字の shared/まとめ.sql/テストケース.sql で確かめる。前提条件が前の行を指す行は、人が承認した元の文なので違反にせず、「提案: 」で始まる行で出す。
function place(argv) {
  // --compare は、書く前に比べる step が、形を確かめ、書かずに比べた結果だけを得るため
  const compare = argv[0] === '--compare';
  // --ask は、比べて書く step が、上書きの前だけユーザーに聞くため
  const ask = argv[0] === '--ask';
  const [srcPath, e2eDir, ...extra] = argv.slice(compare || ask ? 1 : 0);
  // 中止の表示の「理由」と「ユーザーが次にすること」を、実行者が写せる 2 行で出すため(--compare は、ほかのスクリプトの部品として使うので出さない)
  // 出す文は references/まとめ.sql/場所の止まる文.sql が選び、空欄の所に道と詳しい文を入れる
  const reason = (code, detail) => {
    const 材料 = { 場所: path.join(e2eDir ?? '', 'cases', '<工程>', 'テストケースの場所.json'), 詳しい: detail, e2e: e2eDir, 元: srcPath };
    const { 文 } = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/場所の止まる文.sql', import.meta.url)), inputs: { 事実: { 中身: { 比べるだけ: compare, 聞く: ask, 終了: code } } } }).出す物;
    for (const line of 文) console.error(line.replace(/\{(場所|詳しい|e2e|元)\}/g, (_, k) => String(材料[k])));
  };
  const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); reason(2, m); process.exit(2); };
  if (!srcPath || !e2eDir || extra.length > 0) stop('引数の数が違う', 'node test-data.mjs place [--compare か --ask] "<元のテストケースの JSON のパス>" "<e2e のフォルダ>" の形で実行し直す');
  const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`, 'パスと読み取りの権限を直して実行し直す'); } };
  const text = readText(srcPath);
  let obj;
  try { obj = readJsonFile(srcPath); } catch (e) {
    // 止まる理由と直し方は references/まとめ.sql/元が読めない.sql が決める
    const { sent, 戻す } = 替える(e.message, srcPath);
    const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/元が読めない.sql', import.meta.url)), inputs: { 誤り: { 値: sent } } }).問題;
    stop(戻す(p.理由), p.直し方);
  }

  const errors = validateCases(obj);
  // 欄「工程」の合否と、前の行を指す行は references/まとめ.sql/場所を書く前.sql が決める
  const 前 = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/場所を書く前.sql', import.meta.url)), inputs: { 元: { 中身: obj } } });
  if (前.問題.length > 0) stop(前.問題[0].理由, 前.問題[0].直し方);
  const stage = obj.工程;
  const { 文, 行 } = 前.出す物.前の行;
  const notes = 行.map((i) => `提案: ${obj.テストケース[i].ID}: ${文}`);

  // 違反がないときだけ、元の JSON の絶対パスを場所の JSON に書き、読み直して確かめる。元の JSON が書き換わっていないことも確かめる。
  const place = path.join(e2eDir, 'cases', stage, 'テストケースの場所.json');
  const body = () => `${JSON.stringify({ 'テストケースの JSON': fs.realpathSync(srcPath) }, null, 2)}\n`;
  let askResult = null;
  // 比べるか、上書きを聞くか、書くかは references/まとめ.sql/場所を書くか.sql が決める
  const gate = () => judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/場所を書くか.sql', import.meta.url)), inputs: { 事実: { 中身: { 外れ: errors.length, 比べるだけ: compare, 聞く: ask, 比べた結果: askResult } } } }).出す物.結果;
  if (gate().比べる) {
    askResult = !fs.existsSync(place) ? 'ない' : readText(place) === body() ? '同じ' : '違う';
    console.log(`${askResult}: ${place}`);
  }
  const { 上書きを聞く, 書く } = gate();
  if (上書きを聞く) console.log(`上書きするファイル: ${place}`);
  if (書く) {
    try {
      fs.mkdirSync(path.dirname(place), { recursive: true });
      fs.writeFileSync(place, body());
    } catch (e) { stop(`書けない: ${place}(${e.message})`, 'e2e のフォルダの書き込みの権限を直して実行し直す'); }
    const written = readText(place);
    // 比べる 4 つは JSON の字にして渡す(片方だけのサロゲートが SQL で別の字と同じにならないように)
    const values = { 場所: place, 書いた: JSON.stringify(written), 期待: JSON.stringify(body()), 元: srcPath, 前: JSON.stringify(text), 後: JSON.stringify(readText(srcPath)) };
    const { 外れ } = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/場所を書いた後.sql', import.meta.url)), inputs: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { 値: v }])) }).出す物;
    if (外れ.中身 !== null) errors.push(外れ.中身);
    else setupErrors('テストケースの場所', JSON.parse(written)).forEach((e) => errors.push(`${place}: ${e}`));
    if (外れ.元 !== null) errors.push(外れ.元);
    if (errors.length === 0) console.log(`${ask ? '書いた' : '場所の JSON'}: ${place}`);
  }
  // 失敗の文は標準エラーに、提案の行と結果の行は標準出力に出すため
  for (const e of errors) console.error(e);
  for (const n of notes) console.log(n);
  const { 結果 } = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/場所の結果.sql', import.meta.url)), inputs: { 外れ: { 値: String(errors.length) }, 提案: { 値: String(notes.length) }, 比べ: { 値: askResult ?? '' }, 聞く: { 値: ask ? '1' : '0' } } }).出す物;
  if (結果.誤り !== null) console.error(結果.誤り);
  else console.log(結果.文);
  if (結果.終了 === 1) reason(1, errors.slice(0, 3).join('、'));
  process.exit(結果.終了);
}

// ── generated-env ──
// 読むもの: <e2e のフォルダ>/secrets/users.env と secrets/generated.env(<名前> だけを見る)
// 書くもの: <e2e のフォルダ>/secrets/generated.env(権限 600)
// <名前> は E2E_ で始まる英大文字と数字と _ の字。ID は e2e- と、<名前> の E2E_ のあとを英小文字にし _ を - にした字。_ROLE は呼び名の字のまま。
// generated.env にすでにある <名前> は書かない。users.env にある <名前> を渡したときは、どの行も書かずに止める(2 つのファイルに同じ <名前> を置かない)。
// 引数は <名前> と呼び名だけを受ける。「=」を含む引数は、パスワードの字を渡す呼び出しの誤りで、その引数を画面に出さずに止める。
function generatedEnv(argv) {
  const [dir, ...pairs] = argv;
  const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
  // 引数と、users.env にある <名前> との重なりの合否は references/まとめ.sql/追加する利用者の引数.sql が決める
  const check = (more) => {
    const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/追加する利用者の引数.sql', import.meta.url)), inputs: { フォルダ: { 値: dir ?? '' }, 引数: { 中身: pairs }, ...more } }).問題;
    if (p) stop(p.理由, p.直し方);
  };
  check({});
  const want = [];
  // 引数を <名前> と呼び名の組ごとに読むため
  for (let i = 0; i < pairs.length; i += 2) {
    const [key, role] = [pairs[i], pairs[i + 1].trim()];
    if (!want.some((w) => w.key === key)) want.push({ key, role });
  }
  const file = path.join(dir, 'secrets', 'generated.env');
  // 2 つのファイルにある利用者を、_ID の変数の名前から <名前> だけで知るため
  const keysIn = (p) => (fs.existsSync(p) ? Object.keys(util.parseEnv(fs.readFileSync(p, 'utf8'))).map((k) => k.match(/^E2E_USER_([A-Za-z0-9_]+)_ID$/)?.[1]).filter(Boolean) : []);
  try {
    check({ 使用中: { 中身: keysIn(path.join(dir, 'secrets', 'users.env')) } });
    const have = new Set(keysIn(file));
    const add = want.filter((w) => !have.has(w.key));
    // 空白か #、一重引用符、逆引用符を持つ呼び名を、parseEnv が同じ字で読めるようにするため
    const quote = (v) => (/[\s#'`]/.test(v) ? `"${v}"` : v);
    const lines = add.flatMap(({ key, role }) => [
      // アプリの中で、追加した利用者を ID で見分けられるようにするため(slice(4) で E2E_ を除く)
      `E2E_USER_${key}_ID=e2e-${key.slice(4).toLowerCase().replaceAll('_', '-')}`,
      `E2E_USER_${key}_ROLE=${quote(role)}`,
      // 英大文字と英小文字と数字と記号を持つ、推し量れないパスワードにするため(12 バイトの乱数の base64url)
      `E2E_USER_${key}_PASSWORD=E2e-${randomBytes(12).toString('base64url')}`,
    ]);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    // 前からある行を変えずに、ほかの利用者に読ませない権限 600 で追加するため
    if (lines.length > 0) fs.appendFileSync(file, (now === '' || now.endsWith('\n') ? '' : '\n') + lines.join('\n') + '\n', { mode: 0o600 });
    if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
    console.log(`書いた利用者の数: ${add.length}`);
    console.log(`前からあった利用者の数: ${want.length - add.length}`);
  } catch (e) {
    stop(`書けない: ${file}(${e.code ?? e.message})`, 'secrets/ のフォルダの書き込みの権限を確かめ、使う人が同じコマンドを実行し直す');
  }
}

// ── finish-try ──
// 読むもの: <e2e のフォルダ>/work/results/try/report.json(あるかだけ)、<e2e のフォルダ>/work/logs/counts.json、<e2e のフォルダ>/cases/<工程>/試し-*、<e2e のフォルダ>/work/.e2e/try-files/ の 試し-<工程>-<ID> と 試し-<ID> のファイル
// 書くもの: この工程の旧い名前の try-files のファイル(試し-<ID>)は、新しい名前に置き換えて消す。e2e の実行が書く <e2e のフォルダ>/work/results/try/ と work/.e2e/ と work/logs/、<e2e のフォルダ>/work/results/try/counts.json、<e2e のフォルダ>/work/.e2e/try-files/試し-<工程>-*。<e2e のフォルダ>/cases/<工程>/試し-* を消す。標準出力に、比べた結果(パスごとの「同じ」「違う」「ない」)と、書いたパスと、消したパスの JSON(工程が決まらない試しのファイルがあるときは、欄「工程が決まらない試しのファイル」と、標準エラーの「案内: 」の行も出す)
// 試しのテストが 0 本のときは、work/.e2e/try-files/ を空でも作り、全件の実行を、タグ try の代わりにタグ prep の準備の確かめにする
function finishTry(argv) {
  const stop = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };
  const [e2e, stage] = argv;
  const write = argv.includes('--write');
  const written = argv.flatMap((a, i) => (a === '--written' && argv[i + 1] ? [argv[i + 1]] : []));
  if (!e2e || !stage || e2e.startsWith('--') || stage.startsWith('--')) stop(2, '引数が足りない', 'node test-data.mjs finish-try "<e2e のフォルダ>" <工程> [--write] [--written "<パス>"] の形で実行し直す');

  // npm を、シェルを通さずに起動するため。Windows の npm は .cmd なので、node の隣の npm-cli.js を node で起動する。テストは環境変数で偽の npm に差し替える
  function npm(args, cwd) {
    const fake = process.env.SETTING_UP_E2E_NPM_CLI;
    if (fake) return spawnSync(process.execPath, [fake, ...args], { cwd, encoding: 'utf8' });
    if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], { cwd, encoding: 'utf8' });
    return spawnSync('npm', args, { cwd, encoding: 'utf8' });
  }
  const lastLine = (r) => (`${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`).trim().split('\n').pop() || '出力なし';

  const casesDir = path.join(e2e, 'cases', stage);
  // 名前が「試し-」で始まるファイルを選び、名前の順に処理するために並べ替える
  const names = fs.existsSync(casesDir) ? fs.readdirSync(casesDir).filter((f) => f.startsWith('試し-')).sort() : [];
  // work/.e2e/try-files/ は、試しのテストが 0 本でも作る
  try { fs.mkdirSync(path.join(e2e, 'work', '.e2e', 'try-files'), { recursive: true }); } catch (e) { stop(1, `work/.e2e/try-files/ を作れない(${e.message})`, `${e2e}/work/.e2e/ に書けるかを確かめてから、もう一度依頼する`); }

  if (!write) {
    // 試しのテストが 0 本のときは、タグ try の代わりに、タグ prep の準備の確かめを同じ出力先で流す
    const tag = names.length === 0 ? 'prep' : 'try';
    // 落ちた試しがあると e2e の終了コードは 0 でないので、終了コードでは止めず、結果のファイルの有無で見る
    const run = npm(['run', 'e2e', '--', 'run', '--tag', tag, '--output', 'work/results/try', 'lib/', `cases/${stage}/`], e2e);
    if (!fs.existsSync(path.join(e2e, 'work', 'results', 'try', 'report.json'))) stop(1, `試しのテストの結果 work/results/try/report.json がない(${lastLine(run)})`, 'e2e のコマンドをサンドボックスの外で実行できるかを確かめてから、もう一度依頼する');
    const counts = path.join(e2e, 'work', 'logs', 'counts.json');
    if (!fs.existsSync(counts)) stop(1, `件数を数えるサービスが work/logs/counts.json を書いていない(${lastLine(run)})`, 'e2e のコマンドをサンドボックスの外で実行できるかと、件数を数えるサービスが起動するかを確かめてから、もう一度依頼する');
    // 準備の検査の counts は、起動の時刻がこの実行の中かを見るので、中身を変えずにそのまま写す
    try { fs.mkdirSync(path.join(e2e, 'work', 'results', 'try'), { recursive: true }); fs.copyFileSync(counts, path.join(e2e, 'work', 'results', 'try', 'counts.json')); } catch (e) { stop(1, `work/results/try/counts.json を書けない(${e.message})`, `${e2e}/work/results/ に書けるかを確かめてから、もう一度依頼する`); }
  }

  // cases/<工程>/ から 1 段深い work/.e2e/try-files/ に移すので、引用符の直後の ../../lib/ を ../../../lib/ に直す
  const moved = (s) => s.replace(/(['"])\.\.\/\.\.\/lib\//g, (m, q) => `${q}../../../lib/`);
  const compared = [];
  const bodies = new Map();
  try {
    for (const f of names) {
      // try-files の名前は工程を持つ。ほかの工程の同じ ID のファイルを上書きしないため
      const rel = `work/.e2e/try-files/${f.replace(/^試し-/u, `試し-${stage}-`)}`;
      const body = moved(fs.readFileSync(path.join(casesDir, f), 'utf8'));
      const target = path.join(e2e, rel);
      const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
      compared.push({ パス: rel, 結果: now === null ? 'ない' : now === body ? '同じ' : '違う' });
      bodies.set(rel, body);
      // この工程の旧い名前のファイルは、新しい名前のファイルに置き換える。中身が違うときは、置き換えてよいかを先に聞く。
      const oldRel = `work/.e2e/try-files/${f}`;
      const oldFile = path.join(e2e, oldRel);
      const old = fs.existsSync(oldFile) ? fs.readFileSync(oldFile, 'utf8') : null;
      if (old !== null && tryFileOwner(f, old)?.stage === stage) compared.push({ パス: oldRel, 結果: old === body ? '同じ' : '違う', 旧い名前: true });
    }
  } catch (e) { stop(1, `試しのテストのファイルを try-files の今の中身と比べられない(${e.message})`, `${casesDir}/ と work/.e2e/try-files/ を読めるかを確かめてから、もう一度依頼する`); }

  // 工程が決まらない旧い名前のファイルは、書き換えも消しもせず、ここで知らせる
  const tryDir = path.join(e2e, 'work', '.e2e', 'try-files');
  const unknown = fs.readdirSync(tryDir, { withFileTypes: true })
    // try-files の中で、名前が試しのテストの形で、持ち主の工程が決まらないファイルを選ぶため
    .filter((d) => d.isFile() && /^試し-.+\.e2e\.[a-z]+$/u.test(d.name) && !tryFileOwner(d.name, fs.readFileSync(path.join(tryDir, d.name), 'utf8')))
    // 知らせるパスの順が実行のたびに変わらないように、名前の順に並べ替える
    .map((d) => `work/.e2e/try-files/${d.name}`).sort();
  if (unknown.length > 0) { const text = tryUnknown(); for (const p of unknown) console.error(`案内: ${p}: ${text}`); }
  const notice = unknown.length > 0 ? { 工程が決まらない試しのファイル: unknown } : {};

  const overwrite = toAsk(compared, written, write).map((x) => x.パス);
  if (overwrite.length > 0) {
    console.log(JSON.stringify({ 上書きするファイル: overwrite, 比べた結果: compared, ...notice }, null, 2));
    process.exit(4);
  }
  const wrote = [];
  try {
    for (const x of compared) {
      if (x.旧い名前 || x.結果 === '同じ') continue;
      fs.mkdirSync(path.join(e2e, 'work', '.e2e', 'try-files'), { recursive: true });
      fs.writeFileSync(path.join(e2e, x.パス), bodies.get(x.パス));
      wrote.push(x.パス);
    }
  } catch (e) { stop(1, `試しのテストのファイルを work/.e2e/try-files/ に書けない(${e.message})`, `${e2e}/work/.e2e/ に書けるかを確かめてから、もう一度依頼する`); }
  const removed = [];
  try {
    for (const x of compared.filter((c) => c.旧い名前)) { 一時の置き場で消す(path.join(e2e, x.パス)); removed.push(x.パス); }
    for (const f of names) { 一時の置き場で消す(path.join(casesDir, f)); removed.push(`cases/${stage}/${f}`); }
  } catch (e) { stop(1, `${casesDir}/ の試しのテストのファイルを消せない(${e.message})`, `${casesDir}/ の、名前が「試し-」で始まるファイルを消せるかを確かめてから、もう一度依頼する`); }
  console.log(JSON.stringify({ 比べた結果: compared, 書いた: wrote, 消した: removed, ...notice }, null, 2));
}

// ── matching ──
// 読むもの: <突き合わせの決定の JSON>、<e2e のフォルダ>/work/.e2e/突き合わせ-<工程>.前.json、<元のテストケースの JSON>(読むだけ)、<e2e のフォルダ>/cases/<工程>/突き合わせ.json(あるときだけ)
// 書くもの: <e2e のフォルダ>/cases/<工程>/突き合わせ.json。標準出力に、比べた結果(「同じ」「違う」「ない」)と、書いたかと、突き合わせの全文の JSON
// 承認の値は 未承認、する、しない の 3 つで、このスクリプトが作った行は 未承認 で書く。承認を「する」か「しない」にするのは、automating-e2e-test-execution が、ユーザーの答えを受けて書き換える
function matching(argv) {
  const stop = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };
  const [e2e, stage, jsonPath, casesPath] = argv;
  const yes = argv.includes('--yes');
  const already = argv.includes('--written');
  if (!e2e || !stage || !jsonPath || !casesPath || [e2e, stage, jsonPath, casesPath].some((a) => a.startsWith('--'))) stop(2, '引数が足りない', 'node test-data.mjs matching "<e2e のフォルダ>" <工程> "<突き合わせの決定の JSON>" "<元のテストケースの JSON>" [--yes] [--written] の形で実行し直す');

  let r, readError;
  try { r = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { readError = e.message; }
  const bad = decisionStop(jsonPath, r, readError);
  if (bad) stop(bad.終了, bad.理由, bad.直し方);
  const readJson = (file) => {
    try { return readJsonFile(file); } catch (e) {
      // 理由、次にすること、終了コードは references/まとめ.sql/元が読めない.sql が決める
      const { sent, 戻す } = 替える(e.message, e2e);
      const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/元が読めない.sql', import.meta.url)), inputs: { 誤り: { 値: sent }, 突き合わせのe2e: { 値: e2e } } }).問題;
      return stop(p.終了, 戻す(p.理由), 戻す(p.直し方));
    }
  };
  const prevPath = path.join(e2e, 'work', '.e2e', `突き合わせ-${stage}.前.json`);
  const prev = readJson(prevPath);
  const cases = readJson(casesPath);
  const target = path.join(e2e, 'cases', stage, '突き合わせ.json');
  const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;

  const prevProposals = Array.isArray(prev?.[PROPOSAL_HEAD]) ? prev[PROPOSAL_HEAD] : [];
  // 元の JSON で片づいた提案(元の文が元の JSON の同じ ID の行にない前の行と、画面の URL が決まった前の行)は、承認を写す元にしない。決めるのは references/まとめ.sql/承認を写す元.sql
  const sources = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/承認を写す元.sql', import.meta.url)), inputs: { 元: { 中身: cases }, 前: { 中身: prev } } }).出す物.写す元;
  const prevRows = prevProposals.filter((x, i) => sources.includes(i));

  const rows = r.提案.map((x) => ({ ID: String(x.ID ?? ''), 元の文: String(x.元の文 ?? ''), 直す案: String(x.直す案 ?? ''), 根拠: String(x.根拠 ?? ''), 承認: APPROVAL_NONE }));
  // ID、元の文、直す案の 3 つが同じ前の行の承認は、ユーザーが答えたものなので残す。どの行が同じかは references/まとめ.sql/承認を引き継ぐ行.sql が決める
  const three = (y) => [y.ID, y.元の文, y.直す案].map((v) => JSON.stringify(v) ?? null);
  const { 同じ行 } = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/承認を引き継ぐ行.sql', import.meta.url)), inputs: { 事実: { 中身: { 提案: rows.map(three), 前: prevRows.map(three) } } } }).出す物;
  const kept = [];
  const proposals = rows.map((row, i) => {
    if (同じ行[i] !== null) row.承認 = prevRows[同じ行[i]].承認;
    if (row.承認 !== APPROVAL_NONE) kept.push(row.ID);
    return row;
  });
  const out = {
    工程: stage,
    行: r.行.map((x) => Object.fromEntries(['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'].map((k) => [k, String(x[k] ?? '')]))),
    [PROPOSAL_HEAD]: proposals,
  };
  const problems = setupErrors('突き合わせ', out);
  if (problems.length > 0) { console.error(problems.join('\n')); stop(1, `作った突き合わせが、決まった形でない(${problems.length} 件。最初の外れ: ${problems[0]})`, '突き合わせの決定の JSON を、リファレンスの「突き合わせの決定の JSON の形」の章の形で書き直してから、もう一度実行する'); }
  const body = `${JSON.stringify(out, null, 2)}\n`;

  const rel = `cases/${stage}/突き合わせ.json`;
  const result = now === null ? 'ない' : now === body ? '同じ' : '違う';
  if (toAsk([{ パス: rel, 結果: result }], [], yes || already).length > 0) {
    console.log(JSON.stringify({ 上書きするファイル: [rel], 比べた結果: result }, null, 2));
    process.exit(4);
  }
  if (result !== '同じ') {
    try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body); } catch { stop(1, `${target} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する`); }
  }
  console.log(JSON.stringify({ パス: rel, 比べた結果: result, 書いた: result !== '同じ', 承認を残した提案: kept, 中身: body }, null, 2));
}

const ACTIONS = { 'inspect': inspect, 'place': place, 'generated-env': generatedEnv, 'finish-try': finishTry, 'matching': matching };
const [action, ...rest] = process.argv.slice(2);
if (Object.hasOwn(ACTIONS, action ?? '')) ACTIONS[action](rest);
else {
  console.error(止まる文('test-data.mjs の動作の名前が違う。', 'node test-data.mjs <inspect か place か generated-env か finish-try か matching> ... の形で実行し直す。'));
  process.exit(2);
}
