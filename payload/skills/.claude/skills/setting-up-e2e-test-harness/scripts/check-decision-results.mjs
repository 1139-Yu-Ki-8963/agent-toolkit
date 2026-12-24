#!/usr/bin/env node
// 目的: SKILL.md の決める手順(起動済みの環境の使い方の答え、利用者の確かめ方、追加する利用者とデータの決定、ログインが書く表の決定、準備のファイルの決定、前の版の data.ts の移し方、ブラウザの置き場、実行の方法の確認の決定、準備の確かめの結果の決定)が書いた結果の JSON を、形、選択肢、根拠の行の引用、件数、結果の間の食い違いで確かめる
// 引数: <running か find か add か rows か prep か move か browsers か trial か status> "<アプリのリポジトリのパス>" "<結果の JSON>"(running は 4 つ目に、準備情報の下書き <一時フォルダのパス>/準備情報.json を渡す)
// 読むもの: 結果の JSON、references/ の形のファイルとつながりの一覧と Ajv 一式、結果の根拠が指すファイル、running は準備情報の下書き(JSON として読めることだけ)、<アプリのリポジトリのパス>/e2e の下のファイル(prep は、結果の欄「中身」にないファイルだけ。status は work/results/setup/report.json と work/results/prep/report.json と lib/users.mjs。move は lib/data.ts と lib/services/app-data.ts。rows は、結果の JSON と同じフォルダの 手順の進め方の値.json。find と add は secrets/users.env と secrets/generated.env を check-users-env.mjs の関数 inspectSecrets で読み、値を出さない)
// 書くもの: なし(外れた箇所を、直す箇所と直し方を添えて標準エラーに出し、外れたときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行も標準エラーに出す)
// 終了コード: 0 は合格。1 は外れた箇所があるか、結果が「決まらない」を持つ。2 は呼び出しの誤りか、読むファイルがない
// 結果の形は、種類ごとの references/<形の名前>.schema.json(定数 FORMS)が決め、欄の間の食い違いと、根拠の引用と、ファイルとの食い違いを、このファイルの関数が確かめる。選択肢の一覧は、形のファイルと定数 SHAPES とリファレンス references/決めた結果の JSON の形.md が同じものを持つ(テストが一致を確かめる)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectSecrets } from './check-users-env.mjs';
import { formErrors } from './form-errors.mjs';

// 決める step が、値を決められないときに書く語。結果がこの語を 1 つでも持つと、確かめる step が中止する
export const UNDECIDED = '決まらない';
// 結果の形を 1 か所で決め、SKILL.md の step と、このスクリプトのテストが同じ形を使うため。閉じた選択肢は、決められないときの語を持つ
// 種類ごとの、形のファイルの名前(references/ の <名前>.schema.json)
export const FORMS = { running: '起動済みの環境の使い方の答え', find: '利用者の確かめ方', add: '追加する利用者とデータの決定', rows: 'ログインが書く表の決定', prep: '準備のファイルの決定', move: '前の版の data.ts の移し方', browsers: 'ブラウザの置き場', trial: '実行の方法の確認の決定', status: '準備の確かめの結果の決定' };
export const SHAPES = {
  add: {
    種類: ['既にある利用者', '追加した利用者'],
    手段: ['アプリの管理の画面', '初期データの仕組み', 'データベース', '追加できない', UNDECIDED],
  },
  running: { 答え: ['使う', '使わない', '聞く', '聞けない', UNDECIDED], 引用の要る答え: ['使う', '使わない'] },
  prep: {},
  find: {},
  rows: { 決めたか: ['決めた', '決めない', UNDECIDED] },
  move: {},
  browsers: {},
  trial: {},
  status: {
    合格: ['はい', 'いいえ', UNDECIDED],
    確認の状態: ['できている', 'まだ', UNDECIDED],
    確認の行: ['アプリが応答する', 'ログインできる', 'DB の操作ができる'],
    委任: ['要る', '要らない', UNDECIDED],
    DBの群: '[準備] テスト用の DB の操作',
  },
};
// ログインの setup と準備の確かめの report.json の、e2e/ からのパス。status が、決めた合否をこの 2 つの report.json と比べる
export const REPORTS = { setup: 'work/results/setup/report.json', prep: 'work/results/prep/report.json' };
// 前の版の lib/data.ts の、汎用の DB の操作の範囲を囲む 2 行。write-db-crud.mjs は import すると実行されるので、同じ字をここにも持つ(テストが一致を確かめる)
export const OLD_MARKS = ['// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──', '// ── 汎用の DB の操作、ここまで ──'];
const PASSWORD_MARK = '<パスワードの字>';

// 外れたときに標準エラーに出す中止の 2 行の中身(種類ごとの、確かめた結果の名前と、ユーザーが確かめるもの)。running は、答えの扱いが違うので別に出す
const ABORTS = {
  add: ['追加する利用者とデータの決定', 'secrets/users.env の利用者か、アプリの seed のファイル'],
  find: ['利用者の確かめ方', 'secrets/users.env の利用者か、準備情報の データ.kinds の読む手段'],
  rows: ['ログインが書く表の決定', '準備情報の データ.cleanupRows と、アプリのログインの処理'],
  prep: ['準備のファイルの決定', '準備のファイル'],
  move: ['前の版の data.ts の移し方', 'lib/data.ts と lib/services/app-data.ts'],
  browsers: ['ブラウザの置き場', 'アプリの標準の文書か依頼の文の、ブラウザの置き場'],
  trial: ['実行の方法の確認の決定', '準備情報の ログイン.urls.homeUrl と lib/users.mjs の利用者'],
  status: ['準備の確かめの結果の決定', 'work/results/setup/ と work/results/prep/ の report.json と trace.md'],
};
// 呼び出しの誤りも、中止の表示に写せるように「理由: 」「ユーザーが次にすること: 」の 2 行で出す
const usage = (m, fix) => { console.error(`理由: 呼び出しの誤り: ${m}。`); console.error(`ユーザーが次にすること: ${fix}。`); process.exit(2); };
const exists = (p) => fs.existsSync(p);

// 外れた箇所の 1 行を追加する。where は直す箇所(結果の JSON の欄か行)、what は外れた中身、fix は直し方
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);

// 根拠 { file, line, quote } の行が、quote の文字を持つかを確かめる。伏せた字を含む引用は、伏せた字で分けた部分がすべて行にあればよい
function checkEvidence(ev, baseDir, where, errors) {
  if (!ev || typeof ev !== 'object' || !ev.file || !Number.isInteger(ev.line) || !ev.quote) {
    ng(errors, where, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(整数)と、その行にある字 quote の 3 つにする');
    return;
  }
  const full = path.resolve(baseDir, ev.file);
  if (!exists(full)) { ng(errors, where, `根拠のファイル ${ev.file} がない`, `file を、${baseDir} からのパスで、あるファイルにする`); return; }
  // 改行が CRLF でも LF でも行に分け、根拠の行番号の行を取り出すため
  const text = fs.readFileSync(full, 'utf8').split(/\r?\n/)[ev.line - 1];
  if (text === undefined) { ng(errors, where, `${ev.file} に ${ev.line} 行目がない`, `line を、${ev.file} の行の数以下にする`); return; }
  const parts = ev.quote.split(PASSWORD_MARK).filter((s) => s !== '');
  if (!parts.every((s) => text.includes(s))) ng(errors, where, `${ev.file} の ${ev.line} 行目が、引用「${ev.quote}」を持たない`, `quote を、${ev.file} の ${ev.line} 行目にある字にするか、line を、引用がある行にする`);
}

// 引用を持つ欄は references/<形の名前>.つながり.json が決める。その一覧の配列の 1 件ごとに、根拠の引用が、指すファイルの行にあるかを確かめる。
// 共通の check-links.mjs は、伏せた字を含む引用を行と比べられないので、同じ一覧をここで読む。needless は、根拠を持たなくてよい件を選ぶ
function checkLinkedEvidence(kind, r, repo, errors, needless) {
  const list = JSON.parse(fs.readFileSync(new URL(`../references/${FORMS[kind]}.つながり.json`, import.meta.url), 'utf8')).つながり;
  for (const link of list) {
    const name = link.配列.slice(1);
    const [holder, ...fields] = [link.ファイルの欄, link.行の欄, link.引用の欄].flatMap((v, i) => (i === 0 ? v.split('/') : v.split('/').slice(1)));
    (r[name] ?? []).forEach((x, i) => {
      if (needless(x)) return;
      const ev = x[holder];
      checkEvidence(ev && typeof ev === 'object' ? { file: ev[fields[0]], line: ev[fields[1]], quote: ev[fields[2]] } : null, repo, `${name}[${i}] の${holder}`, errors);
    });
  }
}

// 起動済みの環境の使い方の答えを、閉じた選択肢と、「使う」「使わない」の引用で確かめる
function checkRunning(r, errors) {
  const S = SHAPES.running;
  const choices = S.答え.filter((k) => k !== UNDECIDED);
  for (const k of Object.keys(r)) if (!['答え', '引用'].includes(k)) ng(errors, k, `決まっていない欄 ${k} がある`, `欄 ${k} を消し、欄「答え」と欄「引用」だけにする`);
  if (!S.答え.includes(r.答え)) { ng(errors, '答え', `答えが ${choices.join('、')} のどれでもない`, `答えを、${choices.join('、')} のどれか 1 つにする`); return; }
  const needQuote = S.引用の要る答え.includes(r.答え);
  if (needQuote && !(typeof r.引用 === 'string' && r.引用.trim().length >= 2)) ng(errors, '引用', `答えが「${r.答え}」なのに、引用がない`, '引用に、依頼の文か会話の、その答えを書いた文の字そのまま(2 字以上)を書く');
  if (!needQuote && r.引用 !== undefined) ng(errors, '引用', `答えが「${r.答え}」なのに、引用がある`, '引用を消す(引用は、答えが「使う」か「使わない」のときだけ書く)');
}

// コマンドはシェルを通さずに起動するので、シェルの記号を引数に持つと、書いたとおりに動かない
function checkArgv(argv, where, errors) {
  for (const a of argv) if (['|', '<', '>', '>>', '&&', '||', ';'].includes(a)) ng(errors, where, `シェルの記号「${a}」を引数に持つ`, 'コマンドの名前と引数だけを並べる(標準入力に渡すファイルは、欄「標準入力のファイル」に書く)');
}

// 利用者の確かめ方を、secrets の 2 つのファイルの利用者と、欄の間の食い違いで確かめる
function checkFind(r, repo, errors) {
  const found = inspectSecrets(path.join(repo, 'e2e'));
  for (const n of r.確かめる利用者) if (![...found.users, ...found.generated].includes(n)) ng(errors, '確かめる利用者', `利用者 ${n} が、secrets の 2 つのファイルにない`, '「利用者の確かめの結果」の users か generated の <名前> にする');
  if ((r.確かめる利用者.length > 0) !== (r.読むコマンド.length > 0)) ng(errors, '読むコマンド', '確かめる利用者と、読むコマンドの、片方だけがある', '確かめる利用者があるときだけ、利用者の表の ID を出すコマンドを書く');
  checkArgv(r.読むコマンド, '読むコマンド', errors);
}

// ログインが書く表の決定を、手順の進め方の値の件数の差と比べる
function checkRows(r, valuesFile, errors) {
  const values = JSON.parse(fs.readFileSync(valuesFile, 'utf8'));
  const measured = values['ログインの前とあとの件数'];
  const could = measured?.ログイン === 'できた';
  if ((r.決めたか === '決めた') !== could) { ng(errors, '決めたか', `「${r.決めたか}」が、ログインの前とあとの件数(${could ? 'ログインできた' : 'ないか、ログインできなかった'})と食い違う`, `「${could ? '決めた' : '決めない'}」にする`); return; }
  if (could !== (r.理由 === 'なし')) ng(errors, '理由', '決めた値と理由が食い違う', '決めたときは「なし」、決めないときは理由を書く');
  const want = could ? Object.keys(measured.増えた表).sort() : [];
  const got = r.cleanupRows.map((x) => x.name).sort();
  if (JSON.stringify(want) !== JSON.stringify(got)) ng(errors, 'cleanupRows', `表(${got.join('、') || 'なし'})が、件数の増えた表(${want.join('、') || 'なし'})と違う`, '増えた表ごとに 1 件だけを書く');
  if ((values['利用者の確かめの結果']?.users ?? []).length > 0) r.cleanupRows.forEach((x, i) => { if (!x.value.includes('secrets/users.env の利用者')) ng(errors, `cleanupRows[${i}]`, '条件が、既にある利用者の行の消し方を持たない', '「secrets/users.env の利用者」の行のうち、件数を数えるサービスの起動の時刻より後の行も、条件に書く'); });
}

// 前の版の data.ts の移し方を、印の外の関数が移す先にそろうかで確かめる
function checkMove(r, repo, errors) {
  const e2e = path.join(repo, 'e2e');
  // 改行が CRLF でも LF でも行に分けるため
  const lines = fs.readFileSync(path.join(e2e, 'lib', 'data.ts'), 'utf8').split(/\r?\n/);
  const [from, to] = OLD_MARKS.map((m) => lines.findIndex((l) => l.trim() === m));
  const outside = lines.filter((_, i) => from < 0 || i < from || (to >= 0 && i > to)).join('\n');
  // 「export function 名前」と「export const 名前」の、関数の名前を取り出すため
  const names = (s) => [...s.matchAll(/^export (?:async )?(?:function|const) ([\w$]+)/gmu)].map((m) => m[1]);
  // 利用者の関数は、名前を変えて lib/users.mjs が持つので、移す関数から除く
  const want = names(outside).filter((n) => !['addTestUsers', 'removeTestUsers'].includes(n)).sort();
  if (JSON.stringify(want) !== JSON.stringify([...r.移す関数].sort())) ng(errors, '移す関数', `移す関数(${r.移す関数.join('、') || 'なし'})が、lib/data.ts の範囲の外の関数(${want.join('、') || 'なし'})と違う`, '範囲の外の関数の名前を、すべて並べる');
  const appFile = path.join(e2e, 'lib', 'services', 'app-data.ts');
  const app = r.中身['lib/services/app-data.ts'] ?? (exists(appFile) ? fs.readFileSync(appFile, 'utf8') : '');
  for (const n of want) if (!names(app).includes(n)) ng(errors, '中身', `lib/services/app-data.ts が、移す関数 ${n} を持たない`, `${n} を export する全文を、中身の lib/services/app-data.ts に書く`);
  for (const [f, s] of Object.entries(r.中身)) {
    if (f.split('/').includes('..')) ng(errors, '中身', `パス ${f} が lib/ の外を指す`, 'lib/ の下のパスにする');
    // 前の版の利用者の関数の名前が、呼び出しにも残らないことを確かめるため
    if (/\b(?:addTestUsers|removeTestUsers)\b/u.test(s)) ng(errors, '中身', `${f} が、前の版の利用者の関数の名前を持つ`, 'addTestUsers を addUser に、removeTestUsers を removeUsers にする');
  }
}

// ブラウザの置き場を、引用がその置き場を含むかと、フォルダがあるかで確かめる
function checkBrowsers(r, errors) {
  const none = r.置き場 === '示さない';
  if (none !== (r.引用 === 'なし')) ng(errors, '引用', '置き場と引用が食い違う', '置き場が「示さない」のときだけ、引用を「なし」にする');
  if (none) return;
  if (!path.isAbsolute(r.置き場) || !exists(r.置き場)) ng(errors, '置き場', `${r.置き場} が、あるフォルダの絶対パスでない`, '文書か依頼の文が示す置き場の絶対パスにするか、ないときは「示さない」にする');
}

// 実行の方法の確認の 3 つのファイルが、e2e/ の設定と setup を読み、決まった題名のテストを持つかを確かめる
function checkTrial(r, errors) {
  for (const [f, s, why] of [
    ['e2e.config.ts', '../../e2e.config.ts', 'e2e/ の設定を読み込む行'],
    ['tests/auth.setup.e2e.ts', '../../../lib/auth.setup.e2e.ts', 'ログインの setup を読み込む行'],
    ['tests/試し-最初の画面.e2e.ts', 'ログインのあとの最初の画面を開ける', '題名「ログインのあとの最初の画面を開ける」のテスト'],
    ['tests/試し-最初の画面.e2e.ts', 'toHaveURL', '開いた画面の URL の確かめ'],
  ]) if (!r.中身[f].includes(s)) ng(errors, `中身の ${f}`, `${why}がない`, `「${s}」を持つ${why}を書く`);
}

// 追加する利用者とデータの決定を、secrets の 2 つのファイルの利用者と、根拠の引用で確かめる
function checkAdd(r, repo, errors) {
  const S = SHAPES.add;
  for (const k of ['追加する利用者', '追加しない役割', '追加するもの']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (errors.length > 0) return;
  // 利用者の名前は、結果の JSON の写しでなく、secrets の 2 つのファイルから確かめる
  const found = inspectSecrets(path.join(repo, 'e2e'));
  if (r.追加する利用者.length > 0) ng(errors, '追加する利用者', 'このスキルは追加しないのに、追加する利用者がある', '追加する利用者を空の配列にする');
  r.追加しない役割.forEach((x, i) => {
    const where = `追加しない役割[${i}]`;
    if (!text(x.呼び名)) ng(errors, where, '呼び名が空', '呼び名を、追加しない役割の呼び名にする');
    if (!text(x.理由)) ng(errors, where, '理由が空か「なし」', '理由に、追加しない理由を書く');
  });
  const kinds = S.種類;
  const ways = S.手段.filter((k) => k !== UNDECIDED);
  r.追加するもの.forEach((x, i) => {
    const where = `追加するもの[${i}]`;
    if (!kinds.includes(x.種類)) { ng(errors, where, `種類が ${kinds.join('か')} でない`, `種類を ${kinds.join('か')} にする`); return; }
    if (!S.手段.includes(x.手段)) { ng(errors, where, `手段が ${ways.join('、')} のどれでもない`, `手段を ${ways.join('、')} のどれかにする`); return; }
    if (!Array.isArray(x.ID) || x.ID.length > 0) ng(errors, where, '欄「ID」が空の配列でない', '欄「ID」を空の配列にする');
    if (x.種類 === '既にある利用者') {
      if (!found.users.includes(x.中身)) ng(errors, where, `既にある利用者 ${x.中身} が、secrets/users.env の利用者にない`, '中身を、secrets/users.env の利用者の <名前> にする');
      if (x.手段 !== '初期データの仕組み' && x.手段 !== '追加できない') ng(errors, where, `既にある利用者を、パスワードを書く手段「${x.手段}」で追加する`, '手段を「初期データの仕組み」(seed のファイルをそのまま流す)か「追加できない」にする');
    } else if (!found.generated.includes(x.中身)) ng(errors, where, `追加した利用者 ${x.中身} が、secrets/generated.env の利用者にない`, '中身を、secrets/generated.env の利用者の <名前> にする');
    if (x.手段 === '追加できない') { if (!text(x.理由)) ng(errors, where, '手段が「追加できない」なのに、理由が空か「なし」', '理由に、3 つの手段のどれでも追加できない理由を書く'); return; }
    if (!Array.isArray(x.コマンド) || x.コマンド.length === 0) ng(errors, where, 'コマンドが空か、配列でない', 'コマンドに、追加する手段で実行するコマンドの名前と引数を、1 つずつ並べる');
    else checkArgv(x.コマンド, `${where} のコマンド`, errors);
    if (x.標準入力のファイル !== undefined && !exists(path.resolve(repo, x.標準入力のファイル))) ng(errors, where, `標準入力のファイル ${x.標準入力のファイル} がない`, '標準入力のファイルを、リポジトリのいちばん上からのパスにする');
  });
  checkLinkedEvidence('add', r, repo, errors, (x) => x.手段 === '追加できない' || !kinds.includes(x.種類) || !S.手段.includes(x.手段));
}

// 準備のファイルは、決めたあとに書くので、決めた中身(欄「中身」)があるファイルはその中身を、ないファイルは e2e/ の今の中身を読む
function checkPrep(r, repo, errors) {
  const e2e = path.join(repo, 'e2e');
  const decided = r.中身 && typeof r.中身 === 'object' && !Array.isArray(r.中身) ? r.中身 : null;
  if (!decided) ng(errors, '中身', '中身が、パスごとの全文のオブジェクトでない', '中身を、決めたファイルの e2e/ からのパスごとに、書く全文を値にしたオブジェクトにする');
  const textOf = (rel) => (decided && typeof decided[rel] === 'string' ? decided[rel] : exists(path.join(e2e, rel)) ? fs.readFileSync(path.join(e2e, rel), 'utf8') : undefined);
  if (!Array.isArray(r.決めたファイル) || r.決めたファイル.length === 0) ng(errors, '決めたファイル', '決めたファイルが空', '決めたファイルを、e2e/ からのパスの配列にする');
  else for (const f of r.決めたファイル) if (textOf(f) === undefined) ng(errors, '決めたファイル', `決めたファイル ${f} の中身が、欄「中身」にも e2e/ にもない`, `${f} の決めた全文を欄「中身」に入れる`);
  if (typeof r.addedInTest !== 'boolean') ng(errors, 'addedInTest', 'addedInTest が真偽でない', 'addedInTest を、lib/users.mjs の ADDED_IN_TEST と同じ true か false にする');
  const loc = r.locale;
  if (!loc || !loc.value) ng(errors, 'locale', 'locale の値がない', 'locale の value に、e2e.config.ts の web の locale の値を書く');
  else {
    const text = textOf(String(loc.file));
    // 改行が CRLF でも LF でも行に分け、locale の根拠の行を取り出すため
    const line = text === undefined || !Number.isInteger(loc.line) ? undefined : text.split(/\r?\n/)[loc.line - 1];
    if (!loc.file || !loc.quote || !Number.isInteger(loc.line)) ng(errors, 'locale の根拠', '根拠が { file, line, quote } の形でない', 'locale の file、line(整数)、quote を書く');
    else if (text === undefined) ng(errors, 'locale の根拠', `${loc.file} の中身が、欄「中身」にも e2e/ にもない`, 'file を、決めたファイルのパスにする');
    else if (line === undefined || !loc.quote.split(PASSWORD_MARK).filter((x) => x !== '').every((x) => line.includes(x))) ng(errors, 'locale の根拠', `${loc.file} の ${loc.line} 行目が、引用「${loc.quote}」を持たない`, 'quote を、その行にある字にするか、line を、引用がある行にする');
    if (loc.quote && !loc.quote.includes(loc.value)) ng(errors, 'locale', 'locale の引用が、値を持たない', 'quote を、value を含む行の字にする');
  }
  const users = textOf('lib/users.mjs');
  if (users !== undefined && typeof r.addedInTest === 'boolean') {
    // lib/users.mjs の ADDED_IN_TEST の宣言から true か false を読むため
    const m = users.match(/const ADDED_IN_TEST = (true|false);/);
    if (!m) ng(errors, 'lib/users.mjs', 'lib/users.mjs に「const ADDED_IN_TEST = true か false;」の行がない', 'lib/users.mjs に、その行を書く');
    else if ((m[1] === 'true') !== r.addedInTest) ng(errors, 'addedInTest', `addedInTest が lib/users.mjs の ADDED_IN_TEST(${m[1]})と違う`, `addedInTest を ${m[1]} にするか、lib/users.mjs の ADDED_IN_TEST を直す`);
  }
}

// report.json の選んだテストを読む(check-e2e-setup.mjs の results と同じ形: run.results の selected のもの)。ないか読めないときは空の配列
function reportTests(file) {
  try { return (JSON.parse(fs.readFileSync(file, 'utf8')).run?.results ?? []).filter((x) => x.selected && Array.isArray(x.titlePath)); } catch { return []; }
}
const lastTitle = (x) => x.titlePath[x.titlePath.length - 1];
const allPassed = (xs) => xs.length > 0 && xs.every((x) => x.status === 'passed');
const text = (v) => typeof v === 'string' && v !== '' && v !== 'なし';

// 準備の確かめの結果の決定を、2 つの report.json と、結果の欄の間の食い違いで確かめる
function checkStatus(r, repo, errors) {
  const S = SHAPES.status;
  for (const k of ['利用者', '要るデータの行', '環境の不足', '準備の確かめの違反']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (errors.length > 0) return;
  const tests = [...reportTests(path.join(repo, 'e2e', REPORTS.setup)), ...reportTests(path.join(repo, 'e2e', REPORTS.prep))];
  // ADDED_IN_TEST が true のアプリは、ログインの setup が users.env の利用者だけでログインするので、generated の利用者(E2E_ で始まる名前)を欄「利用者」に持たない
  let inTest = false;
  // lib/users.mjs が、テストの中で利用者を作るアプリ(ADDED_IN_TEST が true)かを見分けるため
  try { inTest = /const ADDED_IN_TEST = true;/.test(fs.readFileSync(path.join(repo, 'e2e', 'lib', 'users.mjs'), 'utf8')); } catch { inTest = false; }
  r.利用者.forEach((u, i) => {
    const where = `利用者[${i}]`;
    // 利用者の名前が、環境変数の名前に使える英大文字と数字と _ だけかを確かめるため
    if (typeof u.名前 !== 'string' || !/^[A-Z0-9_]+$/.test(u.名前)) { ng(errors, where, `名前「${u.名前}」が英大文字と数字と _ の字でない`, '名前を、利用者の <名前> にする'); return; }
    if (inTest && u.名前.startsWith('E2E_')) ng(errors, where, `lib/users.mjs の ADDED_IN_TEST が true なのに、テストの中で作る利用者 ${u.名前} を持つ`, `${u.名前} を欄「利用者」から消す(ログインの setup は、users.env の利用者だけでログインする)`);
    // テストの題名の形に合わせ、利用者の名前の _ を - に置き換えるため
    const title = `${u.名前.toLowerCase().replace(/_/g, '-')} でログインする`;
    if (u.テスト !== title) ng(errors, where, `テストが「${title}」でない`, `テストを「${title}」にする`);
    if (!S.合格.includes(u.合格)) { ng(errors, where, '合格が「はい」か「いいえ」でない', '合格を「はい」か「いいえ」にする'); return; }
    const passed = allPassed(tests.filter((x) => lastTitle(x) === title));
    if ((u.合格 === 'はい') !== passed) ng(errors, where, `合格「${u.合格}」が、report.json の「${title}」の結果(${passed ? 'すべて合格' : '合格していないかテストがない'})と違う`, `合格を「${passed ? 'はい' : 'いいえ'}」にする`);
  });
  if (r.要るデータの行.length > 0) ng(errors, '要るデータの行', 'このスキルは確かめないのに、要るデータの行がある', '要るデータの行を空の配列にする');
  const dbTests = tests.filter((x) => x.titlePath[0] === S.DBの群);
  const dbPassed = dbTests.length >= 5 && allPassed(dbTests);
  if (!S.合格.includes(r['DB の操作'])) ng(errors, 'DB の操作', 'DB の操作が「はい」か「いいえ」でない', 'DB の操作を「はい」か「いいえ」にする');
  else if ((r['DB の操作'] === 'はい') !== dbPassed) ng(errors, 'DB の操作', `DB の操作「${r['DB の操作']}」が、report.json の群「${S.DBの群}」の結果と違う`, `DB の操作を「${dbPassed ? 'はい' : 'いいえ'}」にする(「はい」は、群の 5 つ以上のテストがすべて合格したとき)`);
  const c = r.確認の方法;
  if (!c || typeof c !== 'object') ng(errors, '確認の方法', '確認の方法がオブジェクトでない', `確認の方法を、${S.確認の行.join('、')}ごとの状態にする`);
  else {
    for (const k of S.確認の行) if (!S.確認の状態.includes(c[k])) ng(errors, `確認の方法.${k}`, '状態が「できている」か「まだ」でない', '状態を「できている」か「まだ」にする');
    const login = r.利用者.length > 0 && r.利用者.every((u) => u.合格 === 'はい');
    if (S.確認の状態.includes(c.ログインできる) && (c.ログインできる === 'できている') !== login) ng(errors, '確認の方法.ログインできる', 'ログインできるの状態が、欄「利用者」の合格と食い違う', `ログインできるを「${login ? 'できている' : 'まだ'}」にする(「できている」は、利用者が 1 件以上あり、すべての合格が「はい」のとき)`);
    if (S.確認の状態.includes(c['DB の操作ができる']) && (c['DB の操作ができる'] === 'できている') !== (r['DB の操作'] === 'はい')) ng(errors, '確認の方法.DB の操作ができる', 'DB の操作ができるの状態が、欄「DB の操作」と食い違う', `DB の操作ができるを「${r['DB の操作'] === 'はい' ? 'できている' : 'まだ'}」にする`);
  }
  if (!S.委任.includes(r.利用者の追加の仕方の委任が要るか)) ng(errors, '利用者の追加の仕方の委任が要るか', '値が「要る」か「要らない」でない', '値を「要る」か「要らない」にする');
  else if (r.利用者の追加の仕方の委任が要るか === '要る' && !r.利用者.some((u) => String(u.名前).startsWith('E2E_') && u.合格 === 'いいえ')) ng(errors, '利用者の追加の仕方の委任が要るか', '「要る」なのに、名前が E2E_ で始まる利用者のログインが落ちていない', '値を「要らない」にするか、落ちた E2E_ の利用者の合格を「いいえ」にする');
  r.環境の不足.forEach((x, i) => {
    const where = `環境の不足[${i}]`;
    const names = r.利用者.map((u) => u.名前);
    if (!names.includes(x.ID)) ng(errors, where, `ID ${x.ID} が、利用者の名前でない`, 'ID を、欄「利用者」の名前にする');
    if (!text(x.理由)) ng(errors, where, '理由が空か「なし」', '理由に、ない利用者かデータを書く');
  });
  r.準備の確かめの違反.forEach((x, i) => {
    const where = `準備の確かめの違反[${i}]`;
    if (typeof x.ファイル !== 'string' || x.ファイル === '' || path.isAbsolute(x.ファイル)) ng(errors, where, 'ファイルが、e2e/ からのパスでない', 'ファイルを、直す準備のファイルの e2e/ からのパスにする');
    if (!text(x.理由)) ng(errors, where, '理由が空か「なし」', '理由に、落ちた理由を書く');
  });
  checkLinkedEvidence('status', r, repo, errors, (x) => x.根拠 === 'なし');
  const failed = r.利用者.some((u) => u.合格 === 'いいえ') || r['DB の操作'] === 'いいえ';
  if (failed && r.環境の不足.length === 0 && r.準備の確かめの違反.length === 0 && r.利用者の追加の仕方の委任が要るか !== '要る') ng(errors, '準備の確かめの違反', '合格が「いいえ」のテストがあるのに、環境の不足も準備の確かめの違反もなく、委任も「要らない」', '落ちたテストを、環境の不足か準備の確かめの違反に入れるか、委任を「要る」にする');
}

// 結果の中で、値が「決まらない」の箇所を集める(欄の名前の道筋を where に持つ)
function findUndecided(v, where, out) {
  if (v === UNDECIDED) out.push(where);
  else if (Array.isArray(v)) v.forEach((x, i) => findUndecided(x, `${where}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) findUndecided(x, where ? `${where}.${k}` : k, out);
}

export function check(kind, repo, result, valuesFile) {
  const errors = [];
  const undecided = [];
  findUndecided(result, '', undecided);
  if (undecided.length > 0) {
    for (const w of undecided) ng(errors, w, `値が「${UNDECIDED}」で、決めていない`, '決めるのに要る材料(アプリのコード、アプリの文書)を追加して、決める step からやり直す');
    return errors;
  }
  const forms = formErrors(FORMS[kind], result);
  try {
    if (kind === 'running') checkRunning(result, errors);
    else if (kind === 'add') checkAdd(result, repo, errors);
    else if (kind === 'find') checkFind(result, repo, errors);
    else if (kind === 'rows') checkRows(result, valuesFile, errors);
    else if (kind === 'prep') checkPrep(result, repo, errors);
    else if (kind === 'move') checkMove(result, repo, errors);
    else if (kind === 'browsers') checkBrowsers(result, errors);
    else if (kind === 'trial') checkTrial(result, errors);
    else checkStatus(result, repo, errors);
  } catch (e) {
    // 形が違う値で中身の確かめが止まったときは、形の外れだけを出す。形が合うのに止まったときは、このスクリプトの誤りなので隠さない
    if (forms.length === 0) throw e;
  }
  return [...errors, ...forms];
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [kind, repo, jsonPath, draftPath, ...extra] = process.argv.slice(2);
  const form = 'node check-decision-results.mjs <running か find か add か rows か prep か move か browsers か trial か status> "<アプリのリポジトリのパス>" "<結果の JSON>" の形で実行し直す(running は、4 つ目に準備情報の下書きを渡す)';
  if (!Object.keys(SHAPES).includes(kind) || !repo || !jsonPath || extra.length > 0 || (kind !== 'running' && draftPath !== undefined)) usage('引数の数か、結果の種類が違う', form);
  let result;
  try { result = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { usage(`結果の JSON を読めない: ${jsonPath}(${e.message})`, '結果の JSON を、リファレンス「決めた結果の JSON の形」の形で書き直して、パスを渡し直す'); }
  // running の 4 つ目の引数は、準備情報の下書き
  if (kind === 'running') {
    if (!draftPath) usage('running は準備情報の下書きが要る', '4 つ目の引数に <一時フォルダのパス>/準備情報.json を渡して実行し直す');
    try { JSON.parse(fs.readFileSync(draftPath, 'utf8')); } catch { usage(`準備情報の下書きを読めない: ${draftPath}`, '準備情報の下書きのパスを直して実行し直す'); }
  }
  // rows は、next.mjs が同じ一時フォルダに書いた件数と比べる
  const valuesFile = path.join(path.dirname(jsonPath), '手順の進め方の値.json');
  if (kind === 'rows' && !exists(valuesFile)) usage(`手順の進め方の値がない: ${valuesFile}`, '結果の JSON を、next.mjs に渡す一時フォルダに書いて実行し直す');
  if (kind === 'move' && !exists(path.join(repo, 'e2e', 'lib', 'data.ts'))) usage(`前の版の lib/data.ts がない: ${repo}`, 'アプリのリポジトリのパスを直して実行し直す');
  const errors = check(kind, path.resolve(repo), result, valuesFile);
  for (const m of errors) console.error(m);
  if (kind === 'running' && errors.length > 0) {
    // 中止の表示に写す 2 行を出す
    console.error(`理由: 起動済みの環境の使い方の答えが確かめに合わない(${errors.join('、')})。`);
    console.error('ユーザーが次にすること: 依頼の文に、その環境をテストに使ってよいかを書いて、もう一度依頼する。');
    process.exit(1);
  }
  if (errors.length > 0) {
    // 中止の表示に写す 2 行を出す。行の中身は、SKILL.md の決める step の中止の文
    const [what, next] = ABORTS[kind];
    console.error(`理由: ${what}が確かめに合わない(${errors.join('、')})。`);
    console.error(`ユーザーが次にすること: 標準エラーの行が指す、${next}を確かめてから、もう一度実行する。`);
    process.exit(1);
  }
  process.exit(0);
}
