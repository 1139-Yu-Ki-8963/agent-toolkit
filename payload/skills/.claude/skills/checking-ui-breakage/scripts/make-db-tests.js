#!/usr/bin/env node
// 目的: DB に入れる点検の道の、点検用の設定とテストのファイルを、雛形から値を入れて準備の一式の work/worst-case/ に書く。実行者はコードを書かない。準備の一式のファイルは書き換えない。 例外の理由(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の、引数の違いで 2 つ以上の step から実行する例外): 点検のテストを書く(通常の実行)、--plan-only、--verify、--clean を 1 本で受け持つ。どれも同じ記入の確かめと準備の一式の形の見分け(layoutOf)と雛形の値の入れ方を共有するので、引数で分けるほうが、同じ処理を 4 本に写さずに済む。
// 引数: --tmp <一時フォルダ> --kit <準備の一式のフォルダ>(--verify、--plan-only、--clean を付けることがある)
// 読むもの: <一時フォルダ> の kit.json、kit-db.json、items.json、values.json、adapter.ts、<準備の一式のフォルダ> の e2e.config.ts、info/準備情報.json、lib/、assets/ の雛形
// 書くもの: <準備の一式のフォルダ>/work/worst-case/ の 8 ファイル、<一時フォルダ> の db-run.json、db-plan.json、kit-rows.json
// 終了コード: 0 は正常か、直せる記入の外れ(「外れ:」の行)か、進展がない(「進展なし:」の行)か、識別用の文字を入れる列も主キーの控えも使えないときの調べて合わせるへの回し(「回す: 調べて合わせる」の行)、1 は --verify の外れ、2 は中止か呼び出しの誤り、7 は記入の「決まらない」の欄を調べて合わせるに回す
// 準備の一式の形は、info/準備情報.json があれば新しい形(lib/ の部品を使う)、なければ前の形(tests/、services/ を使う)とし、ディスクから見分ける。前の形の一式も止めずに扱う。
// 使い方: node make-db-tests.js --tmp <一時フォルダ> --kit <準備の一式のフォルダ>
//         node make-db-tests.js --clean --kit <準備の一式のフォルダ>
//         node make-db-tests.js --plan-only --tmp <一時フォルダ> --kit <準備の一式のフォルダ>
//         node make-db-tests.js --verify --tmp <一時フォルダ> --kit <準備の一式のフォルダ>
// 入力: <一時フォルダ>/kit.json(形は references/kit.schema.json。決まり/まとめ.sql/check-facts.sql が確かめる)、<一時フォルダ>/kit-db.json(形は references/kit-db.schema.json。決まり/まとめ.sql/check-facts.sql が確かめる。DB のサービスの名前、子の表と親の表と結ぶ列と主キー、ログインした人に結ぶ列 login。
//       決まり/まとめ.sql/check-facts.sql の確かめの前に、根拠のファイルが secrets/ の下か .env のファイルのときは、ファイルを読まずに外れにする。決まり/まとめ.sql/check-facts.sql の確かめに追加して、login の引用が列の名前とその人の値を含むか(login が lookup を持つときは、valueEvidence の引用が where のすべての値を含むか。値が語「ログインする利用者の ID」の列は、値の代わりに列の名前を含むかを見て、pick がその列でないことと、新しい形の一式の lib/users.mjs が credentialsFromSecrets を持つことも確かめる。表と列が listColumns にあるかは、テストを実行するときに共通の部品が確かめる)、parent の引用が親の表の名前を含み、その根拠のファイルが子の表の名前を含むか(スキーマ付きの名前は表の名前の部分で照らす)、
//       filterColumn が kit.json の filter の有無と合うか、表が子の表か親の表か、引用が列の名前と比べる式を含み、根拠のファイルが子の表の名前を含むかを確かめる。login.column が parent.joinColumn と同じときは終了コード 2 で止まる。child と parent の一意の列 unique は、根拠の行を 決まり/まとめ.sql/check-facts.sql が確かめる)、
//       項目が決まったあと(items.json か values.json があるとき)は、<一時フォルダ>/kit-rows.json の marks(識別用の文字を入れる列の候補)がすべて項目の列か空で、ふだんの 1 行が主キーの列を持たない(主キーの控えも使えない)ときに、終了コード 0 と「回す: 調べて合わせる」の行で調べて合わせるに回し、項目でない一意の列の連番の桁が 3 に足りないときに、終了コード 2 で止まる(markStop)、
//       <一時フォルダ>/items.json、<一時フォルダ>/values.json、<一時フォルダ>/target.json(あるものは JSON として読めるかだけを確かめる)。雛形は assets/ の下のファイル(e2e.config.ts、auth.setup.e2e.ts、worst-case-lib.ts、normal-row.e2e.ts、measure.e2e.ts、photos.e2e.ts、probe.e2e.ts、adapter.ts)。
// 出力: <準備の一式>/work/worst-case/ の e2e.config.ts、auth.setup.e2e.ts、worst-case-lib.ts、normal-row.e2e.ts、measure.e2e.ts、photos.e2e.ts、probe.e2e.ts、adapter.ts と、<一時フォルダ>/db-run.json(実行する 4 つのコマンド)。標準出力に「書いた:」で始まる行。
//       adapter.ts は、<一時フォルダ>/adapter.ts(前の実行で合格したアダプタ)があるときはそれを写し、ないときは雛形の何もしない形を書く。
//       --verify は、測る前に、work/worst-case/ のアダプタのほかのファイルが、記入から雛形で書いた中身と 1 字も違わないか、アダプタがあるか、雛形にないテストのファイルがないかを確かめる(終了コード 0 は合格で「確かめた:」の 1 行、1 は外れで「外れ: <ファイル>: <理由>」を 1 行ずつ、2 は呼び出しの誤りか読めない)。
//       <一時フォルダ>/db-plan.json(決まり/まとめ.sql/db-confirm.sql が読む。tables、rowCount、env、files、seqTables)。通常の実行は、values.json があるときだけ、テストのファイルを書く前に書く(values.json がないときは書かずに進む。DB の道では、values.json より先に通常の実行をする)。--plan-only は values.json が要る。rowCount は values.json の sets の全部の状態の行の合計。files の path は、準備の一式のフォルダからの相対(work/worst-case/<名前>)。識別用の文字を入れる列がなく主キーの控えで見分けるときは、files に控え inserted-keys.json も載せる。
//       --plan-only は、記入の確かめと準備の一式の確かめと db-plan.json の書き込みだけを行い、準備の一式に何も書かない(db-confirm の確認の前に使う)。標準出力は「書いた: <一時フォルダ>/db-plan.json」。
//       --clean は、<準備の一式>/work/worst-case/ を消す。work/ は、e2e/ の決まったフォルダで、ほかのスキルも使うので消さない。
//       主キーの控え inserted-keys.json に主キーが残っているときは、控えのファイルだけを残し、標準出力に「残した:」の行を出す。
//       終了コード 2 と 7 で止まるときと、終了コード 0 で「進展なし:」か「回す: 調べて合わせる」の行を出すときは、<準備の一式>/work/worst-case/ を自分で消してから終わる(呼び出しの誤りと、準備の一式のフォルダがないときを除く)。実行者は --clean を実行するか決めない。
// 終了コード: 0 は正常か、直せる記入の外れ(「外れ: <JSON の道>: <理由>」を 1 行ずつ。外れと「決まらない」が一緒にあるときは、外れの行だけ)か、2 回直しても外れた(「外れ:」の行のあとに「進展なし: <kit か kit-db> を 2 回直しても外れた」)か、識別用の文字を入れる列も主キーの控えも使えない(「回す: 調べて合わせる」と「理由:」の行)、1 は --verify の外れ、2 は呼び出しの誤りか、準備の一式が足りないときの中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)、
//       7 は調べて合わせるに回す(kit.json か kit-db.json の欄が「決まらない」だけのとき。「回す: 調べて合わせる」と「理由:」の行と、「決まらない: <場所>」の行を出す)。
'use strict';
const スキル = require('../../共通/scripts/スキル.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { tool, NEXT_TOOL } = require('./tool.js');
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync, ない字 } = require('../../共通/scripts/shared/確かめる.mjs');
const { e2ePath } = require('../../共通/scripts/e2e-layout.mjs');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
const { judgeStage } = require('./judge-stage.js');

const TEMPLATE = path.join(__dirname, '..', 'assets');
// 置き場のパスは ../共通/assets/e2e-layout.json の定義から取る(末尾の / は除く)。
const WORST_DIR = e2ePath('', 'work/worst-case/**').replace(/\/$/, '');
const FACTS_FILE = 'facts.json';
const PHOTOS_FILE = 'photos.json';
const USAGE = '使い方: node make-db-tests.js --tmp <一時フォルダ> --kit <準備の一式のフォルダ> か、node make-db-tests.js --plan-only --tmp <一時フォルダ> --kit <準備の一式のフォルダ> か、node make-db-tests.js --verify --tmp <一時フォルダ> --kit <準備の一式のフォルダ> か、node make-db-tests.js --clean --kit <準備の一式のフォルダ>\n';
// 雛形の見出しと、書く先のファイル。
const FILES = [
  ['設定のファイルの雛形', 'e2e.config.ts'],
  ['ログインの setup のファイルの雛形', 'auth.setup.e2e.ts'],
  ['共通の部品の雛形', 'worst-case-lib.ts'],
  ['ふだんの 1 行を読むテストの雛形', 'normal-row.e2e.ts'],
  ['測るテストの雛形', 'measure.e2e.ts'],
  ['赤い枠を撮るテストの雛形', 'photos.e2e.ts'],
  ['調べるテストの雛形', 'probe.e2e.ts'],
  ['アダプタの雛形', 'adapter.ts'],
];
// 一時フォルダに置いた、前の実行で合格したアダプタ。あるときは、雛形の代わりに写す。
const ADAPTER = 'adapter.ts';
const OPS = ['insertRows', 'selectRows', 'deleteRows', 'countWhere', 'listColumns'];
// 主キーの控え。識別用の文字を入れる列がないときに、共通の部品が、入れた点検用の行の主キーを書く work/worst-case/ の下のファイル。--clean は、主キーが残っているときは、このファイルを残す。
const KEYS_FILE = 'inserted-keys.json';

class Stop extends Error {}
// 中止の理由と、ユーザーが次にすることの 2 行。実行者が中止の表示に写すので、標準エラーに出す。
const stop = (reason, next) => new Stop(止まる文(reason, next));
// 調べて合わせるに回す止まり方。アプリの作りの違いで、記入の値では進めないが、調べて合わせるサブエージェントが記入を書き直せば進めるときに使う。
class Route extends Error {}
const ROUTE_HEAD = '回す: 調べて合わせる';
const route = reason => new Route(ROUTE_HEAD + '\n理由: ' + reason);
const posix = p => p.split(path.sep).join('/');
// 止まる条件と止まる文は、決まり 決まり/まとめ.sql/check-db-tests.sql が決める。問題があれば、その理由の誤りを投げる。
const stopIf = (stage, facts) => { const { bad } = judgeStage('決まり/まとめ.sql/check-db-tests.sql', stage, facts); if (bad) throw new Error(bad.理由); };
const readJson = (file, what) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) {
    const 読み = { 何: what, ファイル: String(file) };
    const { bad } = judgeStage('決まり/まとめ.sql/check-db-tests.sql', '読み', 読み);
    if (bad) throw Object.assign(new Error(bad.理由), { 読み });
  }
};
// 読めない記入で止まるときの、標準エラーの文と終了コードは、呼び方ごとに決まりが決める。
const unread = (読み, 呼び方) => {
  const { bad } = judgeStage('決まり/まとめ.sql/check-db-tests.sql', '読みの止まり', { ...読み, 呼び方 });
  process.stderr.write(bad.理由 + '\n');
  return bad.終了;
};
// 準備の一式の形。info/準備情報.json があれば新しい形、なければ前の形。
const layoutOf = kitDir => (fs.existsSync(e2ePath(kitDir, 'info/準備情報.json')) ? '新しい形' : '前の形');
// 形ごとの、ログインの setup(一式のフォルダからの相対)。
const KIT_PATHS = { '新しい形': { auth: 'lib/auth.setup.e2e.ts' }, '前の形': { auth: 'tests/auth.setup.e2e.ts' } };
// 準備の一式が、ふだんの 1 行を取る処理の呼ぶ物を持つかを、決まり 決まり/まとめ.sql/check-kit-ready.sql に確かめさせる。足りないときは中止する。
function preflight(kitDir, serviceName, dbFile) {
  const c = spawnSync(process.execPath, [path.join(__dirname, '../../共通/scripts/shared/書き出す.mjs'), path.join(__dirname, '決まり/まとめ.sql/check-kit-ready.sql'), '一式:=' + kitDir, 'サービス:=' + serviceName, ...(dbFile ? ['記入:=' + dbFile] : [])], { encoding: 'utf8' });
  // 終了 3 は、あるのに読めないファイル。読んだときの誤りを、そのまま投げる
  if (c.status === 3) throw new Error(c.stderr.split('\n')[0].replace(/^理由: /, ''));
  if (c.status !== 0) throw new Stop(c.stderr.trimEnd());
}

// assets/ の下の雛形から、書くファイルと同じ名前の雛形を読む。
function templates() {
  const out = {};
  for (const [head, file] of FILES) {
    const p = path.join(TEMPLATE, file);
    if (!fs.existsSync(p)) throw new Error('雛形のファイルがない: ' + p);
    out[head] = fs.readFileSync(p, 'utf8');
  }
  return out;
}

// 記入から、テストのファイルに入れる値(KIT)を作る。一意の列は、列と、項目でない列に入れる識別用の文字-連番の桁 digits と、長さの上限 maxLength(ないときは null)を持つ。桁が 3 に足りないかは、項目が決まってから markStop が見る。
// layout が新しい形のときは、kit.json の authState の値を、テストケースの「だれ:」の呼び名 role とし、テストが lib/users.mjs の userFor でログインの状態の名前を引く(session は null)。前の形のときは、値をログインの状態の名前 session とする。
function buildKit(kit, db, layout) {
  const fresh = (layout || '新しい形') === '新しい形';
  const uniqueOf = us => us.map(u => {
    const len = u.maxLength === 'ない' ? null : u.maxLength;
    // 連番の桁は、列の長さから識別用の文字と - の 9 文字を除いた数とし、6 桁を上限にするため。
    return { column: u.column, digits: len === null ? 6 : Math.min(6, len - 9), maxLength: len };
  });
  return {
    screen: kit.screenPath.value,
    session: fresh ? null : kit.authState.value,
    role: fresh ? kit.authState.value : null,
    service: db.service.name,
    // 絞り込みの欄がない画面は null。識別用の文字を持つ行だけに絞り込まずに測る。
    filter: kit.filter.inputSelector === 'ない' ? null : { field: kit.filter.inputSelector, submit: kit.filter.submit, button: kit.filter.submit === 'click' ? kit.filter.buttonSelector : null },
    ready: { kind: kit.readyCheck.waitFor, selector: kit.readyCheck.selector },
    child: {
      table: db.child.table, primaryKey: db.child.primaryKey,
      unique: uniqueOf(db.child.unique),
    },
    parent: db.parent === 'ない' ? null : { table: db.parent.table, primaryKey: db.parent.primaryKey, joinColumn: db.parent.joinColumn, unique: uniqueOf(db.parent.unique) },
    // 画面の絞り込みの欄が探す列。絞り込みの欄がない画面は null。side は、その列がある表(child か parent)。点検用の行のその列に、「識別用の文字-行の番号」(4 桁)を入れる。
    filterColumn: !db.filterColumn || db.filterColumn === 'ない' ? null : { side: sideOf(db, db.filterColumn.table), column: db.filterColumn.column },
    // 画面の行を読む問い合わせが、ログインした人に結ぶ列で行を絞らないときは null。ふだんの 1 行と、0 件と 1 件を作れるかの数え方は、この列がその人の値の行だけを見る。
    // その人の値は、記入が value を持つときは value、lookup を持つときは、テストを実行するときに共通の部品が DB から引く(table の where に合う 1 行の pick の列の値)。
    login: !db.login || db.login === 'ない' ? null : db.login.lookup ? { column: db.login.column, lookup: { table: db.login.lookup.table, where: db.login.lookup.where, pick: db.login.lookup.pick } } : { column: db.login.column, value: db.login.value },
  };
}

// 表の名前の、スキーマを除いた部分。「<スキーマ>.<表>」と「<表>」を、表の名前の部分で照らし合わせるため。
const nameOf = t => String(t).split('.').pop();
// filterColumn の表が、子の表か親の表か。どちらでもないときは null。
function sideOf(db, table) {
  const eq = t => typeof t === 'string' && (t === table || nameOf(t) === nameOf(table));
  if (eq(db.child && db.child.table)) return 'child';
  if (db.parent && typeof db.parent === 'object' && eq(db.parent.table)) return 'parent';
  return null;
}
// 項目が決まったあと(items.json か values.json があるとき)に、点検用の行を見分けられるかと、一意の列に 1,000 行の連番が入るかを、決まり 決まり/まとめ.sql/check-marks.sql で確かめる。
// 戻り値は、主キーの控えで見分けるか(識別用の文字を入れる列がなく、主キーの控えを使えるとき true)。db-plan.json の追加するファイルに、控えを載せるため。
function markStop(tmp, KIT) {
  const r = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/check-marks.sql'), inputs: { tmp: { 値: path.resolve(tmp) } }, made: { KIT } });
  const bad = r.問題[0];
  if (bad) throw bad.終了 === 7 ? route(bad.理由) : bad.終了 === 2 ? stop(bad.理由, bad.直し方) : new Error(bad.理由);
  return Boolean(r.出す物?.控えで見分ける);
}

// 雛形に値を入れる。⟦名前⟧ の空欄を mustache で置き、値は JSON の字のまま入れる(HTML の逃がしをしない)。
function render(src, vars) {
  const Mustache = tool('mustache');
  // 値の入れ残しを、書く前に見つけるため。
  stopIf('雛形の印', { 印: [...src.matchAll(/⟦([^⟧]*)⟧/g)].map(m => ({ 字: m[0], 名: m[1] })), 値の名: Object.keys(vars) });
  const saved = Mustache.escape;
  Mustache.escape = s => s;
  try {
    const out = Mustache.render(src, vars, {}, ['⟦', '⟧']);
    // 置き替えの漏れを見つけるため。
    stopIf('残った印', { 残り: out.match(/⟦[^⟧]*⟧/g)?.slice(0, 1) ?? [] });
    return out;
  } finally { Mustache.escape = saved; }
}

function commands(tmp, kitDir) {
  const skill = posix(path.resolve(__dirname, '..'));
  const env = 'WORST_CASE_SKILL="' + skill + '" WORST_CASE_OUT="' + posix(path.resolve(tmp)) + '"';
  const run = f => env + ' npm run e2e -- run --config ' + posix(path.join(WORST_DIR, 'e2e.config.ts')) + ' ' + f;
  return { cwd: posix(path.resolve(kitDir)), normalRow: run('normal-row.e2e.ts'), measure: run('measure.e2e.ts'), photos: run('photos.e2e.ts'), probe: 'WORST_CASE_PROBE="1" ' + run('probe.e2e.ts') };
}

// 行を入れる前の確認の文面(決まり/まとめ.sql/db-confirm.sql)が読む db-plan.json を書く。主キーは DB に振らせるので、入れる表の採番が、入れた行の数だけ進む。
// keyed が真(主キーの控えで見分ける)のときは、テストが書く主キーの控えも、追加するファイルに載せる。
function writePlan(tmp, kitDir, KIT, keyed) {
  const valuesFile = path.join(tmp, 'values.json');
  if (!fs.existsSync(valuesFile)) throw new Error('values.json がない(' + tmp + ')');
  const values = readJson(valuesFile, 'values.json');
  // 深い入れ子は SQL の JSON の上限を超えるので、sets の型だけが分かる形にして渡す。
  const sets = values?.sets;
  const 型 = Array.isArray(sets) ? [] : sets && typeof sets === 'object' ? {} : typeof sets === 'string' ? '' : sets;
  const 組 = Object.values(sets || {}).map(rows => ({ 型: Array.isArray(rows) ? '配列' : 'ほか', 数: Array.isArray(rows) ? rows.length : 0 }));
  const { bad, 出す物 } = judgeStage('決まり/まとめ.sql/check-db-tests.sql', 'sets の形', { sets: 型, 組 });
  if (bad) throw new Error(bad.理由);
  const rowCount = 出す物.行の数;
  const tables = [KIT.child.table].concat(KIT.parent ? [KIT.parent.table] : []);
  // 追加するファイルのパスは、準備の一式のフォルダや一時フォルダの渡し方(絶対か相対か)によらず、準備の一式のフォルダからの相対(work/worst-case/<名前>)で書く。
  const draftList = {
    tables, rowCount, env: '準備の一式の準備情報が決めるテスト用の DB',
    files: FILES.map(([, name]) => name).concat(keyed ? [KEYS_FILE] : []).map(name => ({ path: posix(path.join(WORST_DIR, name)), result: 'なし', change: '新しく書く' })),
    seqTables: tables,
  };
  fs.writeFileSync(path.join(tmp, 'db-plan.json'), JSON.stringify(draftList, null, 2) + '\n');
}

// kit.json と kit-db.json の確かめの結果([{ code, out }])から、この段で終わるときの { code, lines, stopped } を、決まり 決まり/まとめ.sql/check-kit-result.sql に決めさせる。先へ進むときは undefined。
// NUL は SQL の字の終わりになるので、出力にない私用領域の字に替えて渡し、戻す。
function kitResult(checked) {
  const mark = ない字(checked.map(r => r.out));
  const sent = checked.map(r => ({ code: r.code, out: r.out.replaceAll('\0', mark) }));
  const ended = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/check-kit-result.sql'), inputs: { 頭: { 値: ROUTE_HEAD } }, made: { 結果: sent } }).出す物.終わる;
  return ended && { ...ended, lines: ended.lines.map(l => l.replaceAll(mark, '\0')) };
}

// 点検用の設定とテストを書く。戻り値は { kit, files, commands }。
function generate(tmp, kitDir, planOnly) {
  const kitFile = path.join(tmp, 'kit.json'), dbFile = path.join(tmp, 'kit-db.json');
  for (const f of [kitFile, dbFile]) if (!fs.existsSync(f)) throw new Error(path.basename(f) + ' がない(' + tmp + ')');
  const kit = readJson(kitFile, 'kit.json'), db = readJson(dbFile, 'kit-db.json');
  for (const n of ['items.json', 'values.json', 'target.json']) if (fs.existsSync(path.join(tmp, n))) readJson(path.join(tmp, n), n);
  const dbName = db && db.service && typeof db.service.name === 'string' ? db.service.name : '';
  const result = { lines: [], code: 0 };
  const checked = [];
  for (const [kind, file] of [['kit', kitFile], ['kit-db', dbFile]]) {
    const c = spawnSync(process.execPath, [path.join(__dirname, '../../共通/scripts/shared/書き出す.mjs'), path.join(__dirname, '決まり/まとめ.sql/check-facts.sql'), '種類:=' + kind, '記入:=' + file, 'tmp:=' + tmp, 'base:=' + kitDir], { encoding: 'utf8' });
    if (![0, 1, 6].includes(c.status)) throw new Error((c.stderr || '').split('\n')[0]);
    checked.push({ code: c.status, out: c.stdout });
  }
  const ended = kitResult(checked);
  if (ended) return ended;
  preflight(kitDir, dbName, dbFile);
  const layout = layoutOf(kitDir);
  const KIT = buildKit(kit, db, layout);
  const keyed = markStop(tmp, KIT);
  const t = templates();
  const dir = path.join(kitDir, WORST_DIR);
  if (planOnly || fs.existsSync(path.join(tmp, 'values.json'))) writePlan(tmp, kitDir, KIT, keyed);
  if (planOnly) { result.planOnly = true; result.kit = KIT; return result; }
  fs.mkdirSync(dir, { recursive: true });
  const vars = varsOf(KIT, layout);
  const written = [];
  for (const [head, name] of FILES) {
    const file = path.join(dir, name);
    const saved = path.join(tmp, ADAPTER);
    if (name === ADAPTER && fs.existsSync(saved)) fs.copyFileSync(saved, file);
    else fs.writeFileSync(file, render(t[head], vars));
    written.push(file);
  }
  const cmds = commands(tmp, kitDir);
  fs.writeFileSync(path.join(tmp, 'db-run.json'), JSON.stringify(cmds, null, 2) + '\n');
  result.files = written;
  result.commands = cmds;
  result.kit = KIT;
  return result;
}

// 雛形に入れる値。KIT と、測った結果と写真の一覧のファイルの名前と、準備の一式の形で決まるログインの setup のパス(work/worst-case/ からの相対)。
const varsOf = (KIT, layout) => ({ KIT: JSON.stringify(KIT, null, 2), FACTS_FILE: JSON.stringify(FACTS_FILE), PHOTOS_FILE: JSON.stringify(PHOTOS_FILE), AUTH_SETUP: '../../' + KIT_PATHS[layout || '新しい形'].auth });

// 測る前の確かめ。work/worst-case/ の、アダプタのほかのファイルが、記入から雛形で書いた中身と 1 字も違わないか、アダプタがあるか、雛形にないテストのファイル(*.e2e.ts)がないかを見る。外れの一覧を返す。
function verify(tmp, kitDir) {
  const kit = readJson(path.join(tmp, 'kit.json'), 'kit.json'), db = readJson(path.join(tmp, 'kit-db.json'), 'kit-db.json');
  const layout = layoutOf(kitDir);
  const vars = varsOf(buildKit(kit, db, layout), layout);
  const t = templates();
  const made = { あるべき: FILES.map(([head, name]) => ({ 名: name, 字: name === ADAPTER ? null : render(t[head], vars) })) };
  return judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/check-written-tests.sql'), inputs: { フォルダ: { 値: path.join(kitDir, WORST_DIR) } }, made }).問題.map(p => p.理由);
}

// 主キーの控え(識別用の文字を入れる列がないときに、テストが入れた点検用の行の主キーを書くファイル)に、主キーが残っているか。読めないときも、残っているとする(消すと、入れた行を見分けられなくなるため)。
function keysLeft(dir) {
  const file = path.join(dir, KEYS_FILE);
  if (!fs.existsSync(file)) return false;
  let 事実;
  try {
    const k = JSON.parse(fs.readFileSync(file, 'utf8'));
    事実 = { 読めた: true, 組: ['child', 'parent'].map(s => { const v = k && k[s]; return { 型: Array.isArray(v) ? '配列' : 'ほか', 数: Array.isArray(v) ? v.length : 0 }; }) };
  } catch (e) { 事実 = { 読めた: false, 組: [] }; }
  // 残さないと決まったときだけ消すため、false のほかは残す。
  return judgeStage('決まり/まとめ.sql/check-db-tests.sql', '控え', 事実).出す物.残す !== false;
}

// work/worst-case/ を消す。work/ は、e2e/ の決まったフォルダで、ほかのスキルも使うので残す。
// 主キーの控えに主キーが残っているときは、控えのファイルだけを残し、ほかを消して true を返す。次の実行のテストが、初めにその主キーで点検用の行を消す。
function clean(kitDir) {
  const dir = path.join(kitDir, WORST_DIR);
  if (keysLeft(dir)) {
    for (const n of fs.readdirSync(dir)) if (n !== KEYS_FILE) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    return true;
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return false;
}

function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--clean') opt.clean = true;
    else if (argv[i] === '--plan-only') opt.planOnly = true;
    else if (argv[i] === '--verify') opt.verify = true;
    else if ((argv[i] === '--tmp' || argv[i] === '--kit') && argv[i + 1] !== undefined && opt[argv[i]] === undefined) opt[argv[i]] = argv[++i];
    else { process.stderr.write(USAGE); return 2; }
  }
  if ([opt.clean, opt.planOnly, opt.verify].filter(Boolean).length > 1) { process.stderr.write(USAGE); return 2; }
  if (!opt['--kit'] || (opt.clean ? opt['--tmp'] !== undefined : !opt['--tmp'])) { process.stderr.write(USAGE); return 2; }
  const kitDir = path.resolve(opt['--kit']);
  if (!fs.existsSync(kitDir) || !fs.statSync(kitDir).isDirectory()) { process.stderr.write('失敗: 準備の一式のフォルダがない(' + kitDir + ')\n'); return 2; }
  if (opt.clean) {
    if (clean(kitDir)) { process.stdout.write('残した: ' + posix(path.join(kitDir, WORST_DIR, KEYS_FILE)) + '(点検用の行の主キーが残っている。次の実行のテストが、初めにその主キーで消す)\n'); return 0; }
    process.stdout.write('消した: ' + posix(path.join(kitDir, WORST_DIR)) + '\n');
    return 0;
  }
  if (opt.verify) {
    try {
      const bad = verify(path.resolve(opt['--tmp']), kitDir);
      if (bad.length) { process.stdout.write(bad.map(b => '外れ: ' + b).join('\n') + '\n'); return 1; }
      process.stdout.write('確かめた: ' + posix(path.join(kitDir, WORST_DIR)) + ' は雛形のとおり\n');
      return 0;
    } catch (e) {
      if (e.読み) return unread(e.読み, '--verify');
      process.stderr.write('失敗: ' + String(e.message).split('\n')[0] + '\n'); return 2;
    }
  }
  try {
    const tmpDir = path.resolve(opt['--tmp']);
    const r = generate(tmpDir, kitDir, opt.planOnly);
    if (r.lines.length) { if (r.stopped || r.code === 7) clean(kitDir); process.stdout.write(r.lines.join('\n') + '\n'); return r.code; }
    if (r.planOnly) { process.stdout.write('書いた: ' + posix(path.join(tmpDir, 'db-plan.json')) + '\n'); return 0; }
    process.stdout.write('書いた: ' + posix(path.join(kitDir, WORST_DIR)) + '(' + r.files.map(f => path.basename(f)).join('、') + ')\n');
    return 0;
  } catch (e) {
    clean(kitDir);
    if (e instanceof Stop) { process.stderr.write(e.message + '\n'); return 2; }
    if (e.終了 === 127) { process.stderr.write(`${止まる文(e.message, NEXT_TOOL)}\n`); return 127; }
    // 調べて合わせるに回す止まり方を、終了コード 0 と頭の行「回す: 調べて合わせる」で呼び出す側に伝えるため。
    if (e instanceof Route) { process.stdout.write(e.message + '\n'); return 0; }
    if (e.読み) return unread(e.読み, opt.planOnly ? '--plan-only' : 'ふつう');
    // 実行者が中止の表示に写せるよう、失敗の 1 行目を「理由: 」の行に入れて、標準エラーに出す。
    const first = String(e.message).split('\n')[0];
    process.stderr.write(`失敗: ${first}\n${止まる文(`${opt.planOnly ? 'テスト用の DB に入れる行の計画を書けない' : '点検用の設定とテストを書けない'}(${first})`, '理由の行が挙げたファイルと記入を確かめてから、もう一度実行する')}\n`);
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { FILES, OPS, FACTS_FILE, PHOTOS_FILE, KEYS_FILE, layoutOf, preflight, templates, buildKit, markStop, render, commands, writePlan, generate, verify, clean, keysLeft };
