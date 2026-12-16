#!/usr/bin/env node
// 目的: DB に入れる点検の道の、点検用の設定とテストのファイルを、雛形から値を入れて準備の一式の work/worst-case/ に書く。実行者はコードを書かない。準備の一式のファイルは書き換えない。 例外の理由(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の、引数の違いで 2 つ以上の step から実行する例外): 点検のテストを書く(通常の実行)、--plan-only、--verify、--clean を 1 本で受け持つ。どれも同じ記入の確かめと準備の一式の形の見分け(layoutOf)と雛形の値の入れ方を共有するので、引数で分けるほうが、同じ処理を 4 本に写さずに済む。
// 引数: --tmp <一時フォルダ> --kit <準備の一式のフォルダ>(--verify、--plan-only、--clean を付けることがある)
// 読むもの: <一時フォルダ> の kit.json、kit-db.json、items.json、values.json、adapter.ts、<準備の一式のフォルダ> の e2e.config.ts、info/準備情報.json、lib/、assets/ の雛形
// 書くもの: <準備の一式のフォルダ>/work/worst-case/ の 8 ファイル、<一時フォルダ> の db-run.json、db-plan.json、kit-rows.json
// 終了コード: 0 は正常か、直せる記入の外れ(「外れ:」の行)か、進展がない(「進展なし:」の行)か、目印の列も主キーの控えも使えないときの調べて合わせるへの回し(「回す: 調べて合わせる」の行)、1 は --verify の外れ、2 は中止か呼び出しの誤り、4 は記入の「決まらない」の欄を調べて合わせるに回す
// 画面を開く利用者(KIT.role)は、screen-user.js が固定した役割(<一時フォルダ>/screen-user.json があればその役割、なければ、前の実行の screens/<画面>/開く役割.json か、kit.json の authState の初めの値)とする。前の実行の 開く役割.json があるときは、authState.value がその役割で roleAnswers がないことを確かめる。ないときの authState.roleAnswers は、準備情報の役割の一覧を上から順に問うた答えで、順と値、初めの値(authState.value)、すべての答えの根拠の有無、「はい」と「いいえ」の根拠(<一時フォルダ>/role-evidence.json の files から選び直した候補と、ファイル、行、引用のどれもが同じか。target.json の serverScripts が files にあるか)を確かめ、「はい」より前の「決まらない」は終了コード 2 で止め、開く役割.json に役割を書くよう案内する。screenPath は、引用が受けた画面の名前(componentName)を含む行か(根拠が受けた画面のファイルのときは見ない)と、value が公開パスの頭と引用の中の道を合わせた字かを確かめる。
// 準備の一式の形は、info/準備情報.json があれば新しい形(lib/ の部品を使う)、なければ前の形(tests/、services/ を使う)とし、ディスクから見分ける。前の形の一式も止めずに扱う。
// 使い方: node make-db-tests.js --tmp <一時フォルダ> --kit <準備の一式のフォルダ>
//         node make-db-tests.js --clean --kit <準備の一式のフォルダ>
//         node make-db-tests.js --plan-only --tmp <一時フォルダ> --kit <準備の一式のフォルダ>
//         node make-db-tests.js --verify --tmp <一時フォルダ> --kit <準備の一式のフォルダ>
// 入力: <一時フォルダ>/kit.json(形は assets/kit.schema.json。facts.js が確かめる)、<一時フォルダ>/kit-db.json(形は assets/kit-db.schema.json。facts.js が確かめる。DB のサービスの名前、子の表と親の表と結ぶ列と主キー、ログインした人に結ぶ列 login。
//       facts.js の確かめの前に、根拠のファイルが secrets/ の下か .env のファイルのときは、ファイルを読まずに外れにする。facts.js の確かめに足して、login の引用が列の名前とその人の値を含むか(login が lookup を持つときは、valueEvidence の引用が where のすべての値を含むか。値が語「ログインする利用者の ID」の列は、値の代わりに列の名前を含むかを見て、pick がその列でないことと、新しい形の一式の lib/users.mjs が credentialsFromSecrets を持つことも確かめる。表と列が listColumns にあるかは、テストを実行するときに共通の部品が確かめる)、parent の引用が親の表の名前を含み、その根拠のファイルが子の表の名前を含むか(スキーマ付きの名前は表の名前の部分で照らす)、
//       filterColumn が kit.json の filter の有無と合うか、表が子の表か親の表か、引用が列の名前と比べる式を含み、根拠のファイルが子の表の名前を含むかを確かめる。login.column が parent.joinColumn と同じときは終了コード 2 で止まる。child と parent の一意の列 unique は、根拠の行を facts.js が確かめる)、
//       項目が決まったあと(items.json か values.json があるとき)は、<一時フォルダ>/kit-rows.json の marks(目印の列の候補)がすべて項目の列か空で、ふだんの 1 行が主キーの列を持たない(主キーの控えも使えない)ときに、終了コード 0 と「回す: 調べて合わせる」の行で調べて合わせるに回し、項目でない一意の列の連番の桁が 3 に足りないときに、終了コード 2 で止まる(markStop)、
//       <一時フォルダ>/items.json、<一時フォルダ>/values.json、<一時フォルダ>/target.json(あるものは JSON として読めるかだけを確かめる)。雛形は assets/ の下のファイル(e2e.config.ts、auth.setup.e2e.ts、worst-case-lib.ts、normal-row.e2e.ts、measure.e2e.ts、photos.e2e.ts、probe.e2e.ts、adapter.ts)。
// 出力: <準備の一式>/work/worst-case/ の e2e.config.ts、auth.setup.e2e.ts、worst-case-lib.ts、normal-row.e2e.ts、measure.e2e.ts、photos.e2e.ts、probe.e2e.ts、adapter.ts と、<一時フォルダ>/db-run.json(実行する 4 つのコマンド)。標準出力に「書いた:」で始まる行。
//       adapter.ts は、<一時フォルダ>/adapter.ts(前の実行で合格したアダプタ)があるときはそれを写し、ないときは雛形の何もしない形を書く。
//       --verify は、測る前に、work/worst-case/ のアダプタのほかのファイルが、記入から雛形で書いた中身と 1 字も違わないか、アダプタがあるか、雛形にないテストのファイルがないかを確かめる(終了コード 0 は合格で「確かめた:」の 1 行、1 は外れで「外れ: <ファイル>: <理由>」を 1 行ずつ、2 は呼び出しの誤りか読めない)。
//       <一時フォルダ>/db-plan.json(texts-for-user.js db-confirm が読む。tables、rowCount、env、files、seqTables)。通常の実行は、values.json があるときだけ、テストのファイルを書く前に書く(values.json がないときは書かずに進む。DB の道では、values.json より先に通常の実行をする)。--plan-only は values.json が要る。rowCount は values.json の sets の全部の状態の行の合計。files の path は、準備の一式のフォルダからの相対(work/worst-case/<名前>)。目印の列がなく主キーの控えで見分けるときは、files に控え inserted-keys.json も載せる。
//       --plan-only は、記入の確かめと準備の一式の確かめと db-plan.json の書き込みだけを行い、準備の一式に何も書かない(db-confirm の確認の前に使う)。標準出力は「書いた: <一時フォルダ>/db-plan.json」。
//       --clean は、<準備の一式>/work/worst-case/ を消す。work/ は、e2e/ の決まったフォルダで、ほかのスキルも使うので消さない。
//       主キーの控え inserted-keys.json に主キーが残っているときは、控えのファイルだけを残し、標準出力に「残した:」の行を出す。
//       終了コード 2 と 4 で止まるときと、終了コード 0 で「進展なし:」か「回す: 調べて合わせる」の行を出すときは、<準備の一式>/work/worst-case/ を自分で消してから終わる(呼び出しの誤りと、準備の一式のフォルダがないときを除く)。実行者は --clean を実行するか決めない。
// 終了コード: 0 は正常か、直せる記入の外れ(「外れ: <JSON の道>: <理由>」を 1 行ずつ。外れと「決まらない」が一緒にあるときは、外れの行だけ)か、2 回直しても外れた(「外れ:」の行のあとに「進展なし: <kit か kit-db> を 2 回直しても外れた」)か、目印の列も主キーの控えも使えない(「回す: 調べて合わせる」と「理由:」の行)、1 は --verify の外れ、2 は呼び出しの誤りか、準備の一式が足りないときの中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)、
//       4 は調べて合わせるに回す(kit.json か kit-db.json の欄が「決まらない」だけのとき。「回す: 調べて合わせる」と「理由:」の行と、「決まらない: <場所>」の行を出す)。
'use strict';
const fs = require('fs');
const path = require('path');
const { tool } = require('./tool.js');
const { e2ePath } = require('./e2e-path.js');
const facts = require('./facts.js');
const screenUser = require('./screen-user.js');
const findRole = require('./list-role-evidence.js');

const TEMPLATE = path.join(__dirname, '..', 'assets');
// 置き場のパスは assets/e2e-layout.json の定義から取る(末尾の / は除く)。
const WORST_DIR = e2ePath('', 'work/worst-case/**').replace(/\/$/, '');
const FACTS_FILE = 'facts.json';
const PHOTOS_FILE = 'photos.json';
const USAGE = '使い方: node make-db-tests.js --tmp <一時フォルダ> --kit <準備の一式のフォルダ> か、node make-db-tests.js --plan-only --tmp <一時フォルダ> --kit <準備の一式のフォルダ> か、node make-db-tests.js --verify --tmp <一時フォルダ> --kit <準備の一式のフォルダ> か、node make-db-tests.js --clean --kit <準備の一式のフォルダ>\n';
const NEED_OPS = 'setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する';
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
// filterColumn の引用が、列で絞る行かを確かめるため。
const COMPARE = /=|<|>|\bLIKE\b|\bIN\b/i;
const OPS = ['insertRows', 'selectRows', 'deleteRows', 'countWhere', 'listColumns'];
// 主キーの控え。目印の列がないときに、共通の部品が、入れた点検用の行の主キーを書く work/worst-case/ の下のファイル。--clean は、主キーが残っているときは、このファイルを残す。
const KEYS_FILE = 'inserted-keys.json';

class Stop extends Error {}
// 中止の理由と、ユーザーが次にすることの 2 行。実行者が中止の表示に写すので、標準エラーに出す。
const stop = (reason, next) => new Stop('理由: ' + reason + '\nユーザーが次にすること: ' + next);
// 調べて合わせるに回す止まり方。アプリの作りの違いで、記入の値では進めないが、調べて合わせるサブエージェントが記入を書き直せば進めるときに使う。
class Route extends Error {}
const ROUTE_HEAD = '回す: 調べて合わせる';
const route = reason => new Route(ROUTE_HEAD + '\n理由: ' + reason);
const posix = p => p.split(path.sep).join('/');
const readJson = (file, what) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(what + ' を JSON として読めない(' + file + ')'); }
};
// 準備の一式の形。info/準備情報.json があれば新しい形、なければ前の形。
const layoutOf = kitDir => (fs.existsSync(e2ePath(kitDir, 'info/準備情報.json')) ? '新しい形' : '前の形');
// 形ごとの、ログインの setup と、サービスを読み込むフォルダ(一式のフォルダからの相対)。
const KIT_PATHS = { '新しい形': { auth: 'lib/auth.setup.e2e.ts', services: './lib/services/' }, '前の形': { auth: 'tests/auth.setup.e2e.ts', services: './services/' } };
// 根拠のファイルが secrets/ の下か .env のファイル(名前が .env で始まるか .env で終わる)のときの外れ。秘密のファイルを開かないため、facts.js が読む前に見る。
const SECRET_FILE = /(^|\/)secrets\/|(^|\/)\.env[^/]*$|\.env$/;
function secretEvidence(data) {
  const out = [];
  const walk = (v, at) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, at + '[' + i + ']')); return; }
    if (!v || typeof v !== 'object') return;
    if (typeof v.file === 'string' && SECRET_FILE.test(v.file.split('\\').join('/'))) out.push({ path: at, reason: '根拠のファイル ' + v.file + ' が secrets/ の下か .env のファイル(秘密のファイルは開かず、根拠にしない)' });
    for (const k of Object.keys(v)) walk(v[k], at === '$' ? k : at + '.' + k);
  };
  walk(data, '$');
  return out;
}
// kit.json の authState が「最初の利用者」のときの確かめ。新しい形の一式だけで使え、根拠の引用が lib/users.mjs の users を書き出す行(users の字を含む行)であることを見る。
const FIRST_USER = '最初の利用者';
// lookup の where に書く、ログインする利用者の ID を指す語。値は、テストの実行中に共通の部品 worst-case-lib.ts(同じ語を持つ)が引く。
const LOGIN_ID = 'ログインする利用者の ID';
// 準備情報の役割の一覧を上から順に問うた答え(authState.roleAnswers)が、順と値と根拠で合うかの確かめ。初めの値(最初の「はい」の役割。全部「いいえ」か役割の一覧が空のときは「最初の利用者」)が authState.value と同じかも見る。「はい」より前の「決まらない」は、roleStop が先に止める。
// 前の実行の 開く役割.json があるときは、その役割を値にし、roleAnswers を書かない。
// どの答えも根拠を持ち、「はい」と「いいえ」の根拠は、一時フォルダの role-evidence.json(list-role-evidence.js の出力)の files から候補を選び直した組と、ファイルと行と引用のどれもが同じにする。
function roleExtra(A, layout, kitDir, tmp) {
  if (layout === '前の形' || !kitDir) return [];
  const roles = screenUser.rolesOf(kitDir);
  const prev = tmp ? screenUser.previousRole(kitDir, tmp) : null;
  if (prev) {
    const o = [];
    if (A.value !== prev) o.push({ path: 'authState.value', reason: '値「' + A.value + '」が、前の実行の 開く役割.json の役割「' + prev + '」と違う(前の実行の 開く役割.json があるときは、その役割を値にする)' });
    if (A.roleAnswers !== undefined) o.push({ path: 'authState.roleAnswers', reason: '前の実行の 開く役割.json があるときは、roleAnswers を書かない' });
    return o;
  }
  const d = screenUser.decideInitial(roles, A.roleAnswers);
  if (d.kind === '外れ') return [{ path: 'authState.roleAnswers[' + d.index + ']', reason: d.reason }];
  if (d.kind === '決まらない') return [];
  const out = [];
  if (A.value !== '決まらない' && A.value !== screenUser.valueOf(d)) out.push({ path: 'authState.value', reason: '値「' + A.value + '」が、役割の一覧を上から順に問うた答えが決める初めの値「' + screenUser.valueOf(d) + '」と違う(最初の「はい」の役割。全部「いいえ」のときと役割の一覧が空のときは「' + FIRST_USER + '」)' });
  const used = Array.isArray(A.roleAnswers) ? A.roleAnswers.slice(0, d.kind === '役割' ? d.index + 1 : A.roleAnswers.length) : [];
  const need = used.some(a => a && (a.answer === 'はい' || a.answer === 'いいえ'));
  used.forEach((a, i) => { if (a && !a.evidence) out.push({ path: 'authState.roleAnswers[' + i + '].evidence', reason: '「' + a.answer + '」の答えに根拠(ファイル、行、その行の文字そのまま)がない(どの答えも根拠を持つ)' }); });
  if (!need) return out;
  const rec = roleCandidates(tmp, kitDir);
  if (rec.error) return out.concat([{ path: 'authState.roleAnswers', reason: rec.error }]);
  used.forEach((a, i) => {
    if (!a || !a.evidence || (a.answer !== 'はい' && a.answer !== 'いいえ')) return;
    const ev = a.evidence;
    if (!rec.list.some(c => c.file === normPath(ev.file) && c.line === ev.line && c.quote === String(ev.quote).trim())) out.push({ path: 'authState.roleAnswers[' + i + '].evidence', reason: '根拠 ' + ev.file + ':' + ev.line + ' が、list-role-evidence.js の候補(role-evidence.json の files から選び直した、ファイル、行、引用のどれもが同じ組)のどれとも同じでない(出た候補から選ぶ)' });
  });
  return out;
}
const normPath = p => String(p).split('\\').join('/').replace(/^\.\//, '');
// 一時フォルダの role-evidence.json(list-role-evidence.js の出力)の files から、候補を選び直す。target.json の serverScripts のファイルが files にあるかも見る。戻り値は { list } か { error }。
function roleCandidates(tmp, kitDir) {
  const f = tmp ? path.join(tmp, findRole.OUT_FILE) : null;
  let rec;
  try { rec = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return { error: findRole.OUT_FILE + ' を読めない(step 4-2 で list-role-evidence.js を実行して、画面を開ける役割の根拠の候補を出す)' }; }
  if (!rec || typeof rec.base !== 'string' || !Array.isArray(rec.files)) return { error: findRole.OUT_FILE + ' の形が違う(base と files がない。list-role-evidence.js を実行し直す)' };
  let target = null;
  try { target = JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')); } catch (e) { target = null; }
  const have = new Set(rec.files.map(normPath));
  const lack = (target && Array.isArray(target.serverScripts) ? target.serverScripts : []).map(s => normPath(path.relative(rec.base, path.resolve(rec.base, s)))).filter(s => !have.has(s));
  if (lack.length) return { error: findRole.OUT_FILE + ' の files に、target.json の serverScripts のファイル(' + lack.join('、') + ')がない(list-role-evidence.js を実行し直す)' };
  try { return { list: findRole.selectCandidates({ base: rec.base, files: rec.files, roles: screenUser.rolesOf(kitDir), kitDir }).candidates }; }
  catch (e) { return { error: '候補を選び直せない(' + String(e.message).split('\n')[0] + ')' }; }
}
// 「はい」より前に「決まらない」があるとき、終了コード 2 で止める。facts.js の確かめの前に呼ぶ。
function roleStop(kit, layout, kitDir, tmp) {
  const A = kit && kit.authState;
  if (!A || layout === '前の形' || !Array.isArray(A.roleAnswers)) return;
  const d = screenUser.decideInitial(screenUser.rolesOf(kitDir), A.roleAnswers);
  if (d.kind === '決まらない') {
    const screen = tmp ? (() => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')).componentName; } catch (e) { return null; } })() : null;
    const file = e2ePath(kitDir, screenUser.ROLE_FILE, { 画面: screen || '<画面>' });
    throw stop('画面を開ける役割が決まらない(役割「' + d.role + '」の答えが「決まらない」で、これより上に「はい」の役割がない)', file + ' に、画面を開ける役割を {"screen": "' + (screen || '<画面>') + '", "role": "<役割の呼び名>"} の形で書いてから、もう一度実行する(役割の呼び名は、準備情報の アカウント.roles の name)');
  }
}
// facts.js に渡す記入の、最初の「はい」より下の答えを除く(下の答えは見ない)。
function trimAnswers(kit, layout, kitDir) {
  const A = kit && kit.authState;
  if (!A || layout === '前の形' || !Array.isArray(A.roleAnswers)) return kit;
  const roles = screenUser.rolesOf(kitDir);
  const i = A.roleAnswers.findIndex(a => a && a.answer === 'はい');
  const keep = Math.max(i + 1, 0) || Math.min(A.roleAnswers.length, roles.length);
  return Object.assign({}, kit, { authState: Object.assign({}, A, { roleAnswers: A.roleAnswers.slice(0, keep) }) });
}
// 準備情報の 画面.facts の行「公開パスの頭」の値。「なし」か、行がないときは ''。
function publicHead(kitDir) {
  let v = '';
  try {
    const info = JSON.parse(fs.readFileSync(e2ePath(kitDir, 'info/準備情報.json'), 'utf8'));
    const row = (info.categories['画面'].facts || []).find(r => r && r.name === '公開パスの頭');
    if (row && typeof row.value === 'string' && row.value !== 'なし') v = row.value;
  } catch (e) { v = ''; }
  return v;
}
// e2e-layout.mjs の withPublicPrefix と同じ字(CommonJS から ESM を読めないので写している)。頭の形(/ で始まり、/ で終わらず、空白と ? と # を持たない)が崩れているときは、直さずに頭なしとして扱う。/ で始まり頭で始まらない道に頭を付け、頭で始まる道(頭のあとが /、?、# か終わり)、// で始まる道、origin 付きの URL はそのままにする。
const PUBLIC_PREFIX_SHAPE = /^\/[^\s?#]*[^/\s?#]$/u;
function withHead(route, head) {
  if (typeof route !== 'string' || typeof head !== 'string') return route;
  if (!PUBLIC_PREFIX_SHAPE.test(head)) return route;
  if (!route.startsWith('/') || route.startsWith('//')) return route;
  if (route === head || ['/', '?', '#'].some((c) => route.startsWith(head + c))) return route;
  return head + route;
}
// 引用の中の道(前後が区切られた、/ で始まる字。/client は /clients の一部では道にならない。// で始まる字と / だけの字は道にしない)の一覧。
function pathsIn(quote) {
  const re = /(?<![A-Za-z0-9_\-/.:])\/(?:[A-Za-z0-9_\-.~%:{}[\]]+(?:\/[A-Za-z0-9_\-.~%:{}[\]]*)*)(?![A-Za-z0-9_\-/])/g;
  return [...new Set(String(quote).match(re) || [])];
}
// kit.json の screenPath の確かめ。引用が、受けた画面の名前(target.json の componentName)を含む行か(根拠が受けた画面のファイル(target.json の targetFiles)のときは見ない)、value が、公開パスの頭と、引用の中の前後が区切られた道を合わせた字か(道が 2 つ以上あるときは、どれかの道と合わせた字)。新しい形の一式だけ。
function screenExtra(kit, layout, kitDir, tmp) {
  const S = kit && kit.screenPath;
  if (!S || layout === '前の形' || !kitDir) return [];
  const out = [];
  let target = null;
  try { target = tmp ? JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')) : null; } catch (e) { target = null; }
  const name = target && typeof target.componentName === 'string' && target.componentName !== '' ? target.componentName : null;
  const own = target && Array.isArray(target.targetFiles) && target.targetFiles.some(f => normPath(f) === normPath(S.evidence.file));
  if (name && !own && !S.evidence.quote.includes(name)) out.push({ path: 'screenPath.evidence', reason: '引用「' + S.evidence.quote + '」が、受けた画面の名前「' + name + '」を含まない(アプリの道筋の定義の、受けた画面の名前と道を書いた行を引く。根拠が受けた画面のファイルのときは、この確かめをしない)' });
  const head = publicHead(kitDir);
  const wants = pathsIn(S.evidence.quote).map(p => withHead(p, head));
  if (!wants.length) out.push({ path: 'screenPath.evidence', reason: '引用「' + S.evidence.quote + '」に、前後が区切られた道(/ で始まる字。例: /clients)がない(/client は /clients の一部では道にならない)' });
  else if (!wants.includes(S.value)) out.push({ path: 'screenPath.value', reason: '値「' + S.value + '」が、公開パスの頭「' + (head || 'なし') + '」と引用の中の道「' + pathsIn(S.evidence.quote).join('、') + '」を合わせた字「' + wants.join('、') + '」のどれとも違う' });
  return out;
}
function kitExtra(kit, layout, kitDir, tmp) {
  const A = kit && kit.authState;
  const sx = screenExtra(kit, layout, kitDir, tmp);
  if (!A) return sx;
  const re = roleExtra(A, layout, kitDir, tmp).concat(sx);
  if (re.length || A.value !== FIRST_USER) return re;
  if (layout === '前の形') return [{ path: 'authState.value', reason: '「' + FIRST_USER + '」は新しい形の一式(lib/users.mjs を持つ)だけで使える。前の形は、準備情報の アカウント.accounts の e2eName を書く' }];
  // 根拠が lib/users.mjs の、語 users を含む行(users を書き出す行)のときだけ、呼び名の根拠として通すため。
  if (!A.evidence || !/(^|\/)lib\/users\.mjs$/.test(String(A.evidence.file)) || !/\busers\b/.test(A.evidence.quote)) return [{ path: 'authState.evidence', reason: '「' + FIRST_USER + '」の根拠は、lib/users.mjs の users を書き出す行(例: export const users)にする' }];
  return [];
}
const checkSafe = (kind, data, opts) => { const s = secretEvidence(data); return s.length ? { ok: false, violations: s, undecided: [] } : facts.checkFacts(kind, data, opts); };

// ふだんの 1 行を取る処理が呼ぶ DB の操作の名前を、準備の一式の設定とサービスのファイルから確かめる。足りないときは中止する。
function preflight(kitDir, serviceName) {
  const need = (ok, reason) => { if (!ok) throw stop(reason, NEED_OPS); };
  const cfgFile = path.join(kitDir, 'e2e.config.ts');
  need(fs.existsSync(cfgFile), '準備の一式の e2e.config.ts がない(' + kitDir + ')');
  const cfg = fs.readFileSync(cfgFile, 'utf8');
  // 実行する対象を持たない設定を、使わないようにするため。
  need(/defineConfig\s*\(/.test(cfg) && /\btargets\s*:/.test(cfg), 'e2e.config.ts が defineConfig と targets を持たない');
  // ふだんのテストの対象の名前だけを調べるため。
  const targetsText = cfg.slice(cfg.search(/\btargets\s*:/));
  // 実行する対象の数を数えるため。
  const names = targetsText.match(/^\s*name\s*:\s*['"][^'"]+['"]/gm) || [];
  if (names.length !== 1) throw stop('準備の一式の設定の targets が 1 つに決まらない(' + names.length + ' 個)', 'ふだんのテストを実行する設定を 1 つにしてから、もう一度実行する');
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(kitDir, 'package.json'), 'utf8')); } catch (e) { pkg = null; }
  const dev = (pkg && pkg.devDependencies) || {};
  need(dev.e2e && dev['@e2e-dev/web'] && fs.existsSync(path.join(kitDir, 'node_modules', 'e2e', 'package.json')), '準備の一式の package.json か node_modules が、e2e と @e2e-dev/web を持たない');
  const P = KIT_PATHS[layoutOf(kitDir)];
  const setup = path.join(kitDir, P.auth);
  // ログインの setup が、test.setup でログインし、session.save で状態を残すファイルかを確かめるため。
  need(fs.existsSync(setup) && /test\.setup\s*\(/.test(fs.readFileSync(setup, 'utf8')) && /session\.save\s*\(/.test(fs.readFileSync(setup, 'utf8')), P.auth + ' がないか、test.setup と session.save を持たない');
  // DB のサービスを、形ごとのフォルダから読み込む行を探すため。フォルダのパスの . と / は、正規表現の記号として読まれないように逃がす。
  const imp = new RegExp('import\\s*\\{[^}]*\\b' + serviceName + '\\b[^}]*\\}\\s*from\\s*[\'"](' + P.services.replace(/[./]/g, '\\$&') + '[^\'"]+)[\'"]').exec(cfg);
  need(imp, 'e2e.config.ts が、サービス ' + serviceName + ' を ' + P.services + ' から読み込んでいない');
  const svcFile = path.join(kitDir, imp[1]);
  need(fs.existsSync(svcFile), imp[1] + ' がない');
  const svc = fs.readFileSync(svcFile, 'utf8');
  // サービスの定義でないファイルを、使わないようにするため。
  need(/defineService\s*\(/.test(svc), imp[1] + ' が defineService を持たない');
  // ふだんの 1 行を取る処理が呼ぶ操作が欠けるのを防ぐため。
  for (const op of OPS) need(new RegExp('\\b' + op + '\\b\\s*[:,}]').test(svc), imp[1] + ' が yield する値に ' + op + ' がない');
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

// 記入から、テストのファイルに入れる値(KIT)を作る。一意の列は、列と、項目でない列に入れる目印-連番の桁 digits と、長さの上限 maxLength(ないときは null)を持つ。桁が 3 に足りないかは、項目が決まってから markStop が見る。
// layout が新しい形のときは、kit.json の authState の値を、テストケースの「だれ:」の呼び名 role とし、テストが lib/users.mjs の userFor でログインの状態の名前を引く(session は null)。前の形のときは、値をログインの状態の名前 session とする。
function buildKit(kit, db, layout, role) {
  const fresh = (layout || '新しい形') === '新しい形';
  const uniqueOf = us => us.map(u => {
    const len = u.maxLength === 'ない' ? null : u.maxLength;
    // 連番の桁は、列の長さから目印と - の 9 文字を除いた数とし、6 桁を上限にするため。
    return { column: u.column, digits: len === null ? 6 : Math.min(6, len - 9), maxLength: len };
  });
  return {
    screen: kit.screenPath.value,
    session: fresh ? null : kit.authState.value,
    // 画面を開く利用者は、screen-user.js が固定した役割(名指し、前の実行、初めの値の順)とする。
    role: fresh ? (role || kit.authState.value) : null,
    service: db.service.name,
    // 絞り込みの欄がない画面は null。目印の行だけに絞り込まずに測る。
    filter: kit.filter.inputSelector === 'ない' ? null : { field: kit.filter.inputSelector, submit: kit.filter.submit, button: kit.filter.submit === 'click' ? kit.filter.buttonSelector : null },
    ready: { kind: kit.readyCheck.waitFor, selector: kit.readyCheck.selector },
    child: {
      table: db.child.table, primaryKey: db.child.primaryKey,
      unique: uniqueOf(db.child.unique),
    },
    parent: db.parent === 'ない' ? null : { table: db.parent.table, primaryKey: db.parent.primaryKey, joinColumn: db.parent.joinColumn, unique: uniqueOf(db.parent.unique) },
    // 画面の絞り込みの欄が探す列。絞り込みの欄がない画面は null。side は、その列がある表(child か parent)。点検用の行のその列に、目印-行の番号(4 桁)を入れる。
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
const fileText = (e, base) => { try { return fs.readFileSync(path.isAbsolute(e.file) ? e.file : path.resolve(base, e.file), 'utf8'); } catch (err) { return ''; } };

// kit-db.json の、形と根拠の行のほかの確かめ。login の 2 つの引用が、列の名前とその人の値を含むか。parent の引用が親の表の名前を含み、その根拠のファイルが子の表の名前を含むか(複数の行に書いた問い合わせの、JOIN の行を引ける)。filterColumn が kit.json の filter の有無と合い、表が子の表か親の表で、引用が列の名前と比べる式を含み、根拠のファイルが子の表の名前を含むか。
function dbExtra(db, kit, baseDir) {
  const out = [];
  const base = baseDir || process.cwd();
  const set = v => typeof v === 'string' ? v !== '決まらない' : typeof v === 'number';
  const childName = db.child && set(db.child.table) ? nameOf(db.child.table) : null;
  const L = db.login;
  if (L && typeof L === 'object') {
    if (set(L.column) && !L.evidence.quote.includes(L.column)) out.push({ path: 'login.evidence', reason: '引用「' + L.evidence.quote + '」が、ログインした人に結ぶ列の名前「' + L.column + '」を含まない(画面の行を読む問い合わせの、その列で行を絞る行を引く)' });
    if (L.value === LOGIN_ID) out.push({ path: 'login.value', reason: '語「' + LOGIN_ID + '」は、lookup の where の値にだけ書ける' });
    else if (set(L.value) && !L.valueEvidence.quote.includes(String(L.value))) out.push({ path: 'login.valueEvidence', reason: '引用「' + L.valueEvidence.quote + '」が、ログインした人の値「' + L.value + '」を含まない(その人の値を含む行を引く)' });
    // lookup は、where の値の根拠の行を、value と同じく確かめる。表と列が listColumns にあるかは、記入を確かめるときに DB の列の一覧がないので、テストを実行するときに共通の部品が確かめる。
    const Q = L.lookup;
    if (Q && typeof Q === 'object') {
      const own = [];
      for (const [c, v] of Object.entries(Q.where || {})) {
        if (v === LOGIN_ID) {
          own.push(c);
          // ID は値の根拠を持てないので、その列で利用者を引く行を根拠にする。
          if (!L.valueEvidence.quote.includes(c)) out.push({ path: 'login.valueEvidence', reason: '引用「' + L.valueEvidence.quote + '」が、lookup の where の列「' + c + '」の名前を含まない(ログインのコードの、この列で利用者を引く行を引く)' });
        } else if (set(v) && !L.valueEvidence.quote.includes(String(v))) out.push({ path: 'login.valueEvidence', reason: '引用「' + L.valueEvidence.quote + '」が、lookup の where の列「' + c + '」の値「' + v + '」を含まない(準備情報か、lib/users.mjs、lib/data.ts の、その値を含む行を引く。secrets/ の下のファイルは根拠にしない)' });
      }
      if (own.length) {
        if (own.includes(Q.pick)) out.push({ path: 'login.lookup.pick', reason: 'pick の列「' + Q.pick + '」が、where で語「' + LOGIN_ID + '」を書いた列と同じ(ID が書くファイルに出るので、ID でない列を引く)' });
        if (layoutOf(base) === '前の形') out.push({ path: 'login.lookup.where', reason: '語「' + LOGIN_ID + '」は新しい形の一式(lib/users.mjs を持つ)だけで使える' });
        else if (!/\bcredentialsFromSecrets\b/.test(fileText({ file: 'lib/users.mjs' }, base))) out.push({ path: 'login.lookup.where', reason: '準備の一式の lib/users.mjs が credentialsFromSecrets を持たないので、語「' + LOGIN_ID + '」を使えない' });
      }
    }
  }
  const P = db.parent;
  if (P && typeof P === 'object') {
    if (set(P.table) && !P.evidence.quote.includes(nameOf(P.table))) out.push({ path: 'parent.evidence', reason: '引用「' + P.evidence.quote + '」が、表の名前「' + nameOf(P.table) + '」を含まない(画面の行を読む問い合わせの、親の表の名前を含む行(JOIN の行)を引く)' });
    if (childName && !fileText(P.evidence, base).includes(childName)) out.push({ path: 'parent.evidence', reason: '根拠のファイル ' + P.evidence.file + ' が、子の表の名前「' + childName + '」を含まない(子の表を読む問い合わせのファイルを引く)' });
  }
  const F = db.filterColumn;
  const hasInput = kit && kit.filter && typeof kit.filter.inputSelector === 'string' ? kit.filter.inputSelector !== 'ない' : null;
  if (hasInput === true && F === 'ない') out.push({ path: 'filterColumn', reason: 'kit.json の filter は絞り込みの欄がある(inputSelector「' + kit.filter.inputSelector + '」)のに、filterColumn が「ない」(絞り込みの欄が探す列を書く)' });
  if (hasInput === false && F && typeof F === 'object') out.push({ path: 'filterColumn', reason: 'kit.json の filter は絞り込みの欄がない(inputSelector「ない」)のに、filterColumn に列が書いてある(「ない」と書く)' });
  if (F && typeof F === 'object') {
    if (set(F.table) && !sideOf(db, F.table)) out.push({ path: 'filterColumn.table', reason: '表「' + F.table + '」が、子の表「' + (db.child && db.child.table) + '」でも親の表でもない' });
    if (set(F.column) && !F.evidence.quote.includes(F.column)) out.push({ path: 'filterColumn.evidence', reason: '引用「' + F.evidence.quote + '」が、絞り込みの欄が探す列の名前「' + F.column + '」を含まない(画面の行を読む問い合わせの、その列で絞る行を引く)' });
    if (!COMPARE.test(F.evidence.quote)) out.push({ path: 'filterColumn.evidence', reason: '引用「' + F.evidence.quote + '」が、比べる式(=、LIKE、IN、<、> のどれか)を含まない(列で絞る行を引く)' });
    if (childName && !fileText(F.evidence, base).includes(childName)) out.push({ path: 'filterColumn.evidence', reason: '根拠のファイル ' + F.evidence.file + ' が、子の表の名前「' + childName + '」を含まない(子の表を読む問い合わせのファイルを引く)' });
  }
  return out;
}

// ログインした人に結ぶ列が、親の表に結ぶ列と同じときは、親の行を点検用の行ごとに作ると、その人の行に結ばれないので、DB の道では扱えない。
function sameColumnStop(db) {
  if (db.login && typeof db.login === 'object' && db.parent && typeof db.parent === 'object' && db.login.column === db.parent.joinColumn) {
    throw stop('ログインした人に結ぶ列 ' + db.login.column + ' が、子の表を親の表 ' + db.parent.table + ' に結ぶ列と同じで、点検用の行ごとに作る親の行が、ログインした人に結ばれない。DB の道では扱えない', 'ブラウザ側か API の道で点検できる画面を選ぶか、別の画面を選んで、もう一度実行する');
  }
}

// 一時フォルダの項目の列の名前(items.json の name と、values.json の値の組のキー)。どちらのファイルもないときは known が偽(項目がまだ決まらない)。
function itemNamesIn(tmp) {
  const names = new Set();
  const load = n => (fs.existsSync(path.join(tmp, n)) ? readJson(path.join(tmp, n), n) : null);
  const items = load('items.json'), values = load('values.json');
  if (items && Array.isArray(items.items)) for (const it of items.items) if (it && typeof it.name === 'string') names.add(it.name);
  if (values && values.sets && typeof values.sets === 'object') for (const rows of Object.values(values.sets)) if (Array.isArray(rows)) for (const r of rows) if (r && typeof r === 'object') for (const k of Object.keys(r)) names.add(k);
  return { known: !!(items || values), names };
}

// kit-rows.json のふだんの 1 行が、子の表と親の表の主キーの列を持つか。目印の列がないときに、入れた行の主キーを控えに書いて見分けられるか(主キーの控えを使えるか)を決める。持たない列の「<表>.<列>」の並びを返す。
function keyMissing(rows, KIT) {
  const has = (part, key) => part && typeof part === 'object' && part.row && typeof part.row === 'object' && Object.hasOwn(part.row, key);
  const out = [];
  if (!has(rows.child, KIT.child.primaryKey)) out.push(KIT.child.table + '.' + KIT.child.primaryKey);
  if (KIT.parent && !has(rows.parent, KIT.parent.primaryKey)) out.push(KIT.parent.table + '.' + KIT.parent.primaryKey);
  return out;
}

// 項目が決まったあと(items.json か values.json があるとき)に、目印の列と一意の列を確かめる。kit-rows.json の marks(ふだんの 1 行を読むテストが書いた、目印の列の候補)がすべて項目の列か空(目印の列がない)で、主キーの控えも使えない(ふだんの 1 行が主キーの列を持たない)ときは、行を入れて測る前に、調べて合わせるに回す(kit-db.json の主キーの列 primaryKey の誤りは、調べて合わせるサブエージェントが記入を書き直して直せるため)。項目でない一意の列(子の表と親の表)の連番の桁が 3 に足りないときは、行を入れて測る前に中止する。目印の列がなくても、主キーの控えを使えるときは止まらない(テストが、入れた行の主キーを控えに書いて見分ける)。
// 戻り値は、主キーの控えで見分けるか(目印の列がなく、主キーの控えを使えるとき true)。db-plan.json の足すファイルに、控えを載せるため。
function markStop(tmp, KIT) {
  const { known, names } = itemNamesIn(tmp);
  if (!known) return false;
  let keyed = false;
  const rowsFile = path.join(tmp, 'kit-rows.json');
  const rows = fs.existsSync(rowsFile) ? readJson(rowsFile, 'kit-rows.json') : null;
  if (rows && Array.isArray(rows.marks)) {
    const marks = rows.marks.filter(m => m && typeof m.name === 'string' && typeof m.column === 'string');
    const tableOf = m => (m.side === 'parent' && KIT.parent ? KIT.parent.table : KIT.child.table);
    const missing = keyMissing(rows, KIT);
    keyed = !marks.some(m => !names.has(m.name));
    if (keyed && missing.length) throw route('目印を入れられる文字の列(' + (marks.map(m => tableOf(m) + '.' + m.column).join('、') || 'なし') + ')が、すべて項目の列か、なく、kit-rows.json のふだんの 1 行が主キーの列(' + missing.join('、') + ')を持たないので、主キーの控えでも点検用の行を見分けられない');
  }
  const childCols = rows && rows.child && rows.child.row && typeof rows.child.row === 'object' ? new Set(Object.keys(rows.child.row)) : null;
  const named = KIT.parent ? nameOf(KIT.parent.table) + '__' : '';
  const isItem = (side, c) => (side === 'child' ? names.has(c) : childCols ? names.has(childCols.has(c) ? named + c : c) : names.has(c) || names.has(named + c));
  for (const [side, us] of [['child', KIT.child.unique], ['parent', KIT.parent ? KIT.parent.unique : []]]) {
    // 項目でない一意の列には、目印-連番を入れるので、桁が 3 に足りないと 1,000 行の連番が入らないため。
    for (const u of us) if (!isItem(side, u.column) && u.digits < 3) throw stop('一意の列 ' + u.column + ' の長さが ' + u.maxLength + ' 文字で、1,000 行の連番が入らない(連番の桁が ' + u.digits + ' になる)', '一意の列の長さを 12 文字以上にするか、別の画面を選んで、もう一度実行する');
  }
  return keyed;
}

// 雛形に値を入れる。⟦名前⟧ の印を mustache で置き、値は JSON の字のまま入れる(HTML の逃がしをしない)。
function render(src, vars) {
  const Mustache = tool('mustache');
  // 値の入れ残しを、書く前に見つけるため。
  for (const m of src.matchAll(/⟦([^⟧]*)⟧/g)) if (!Object.hasOwn(vars, m[1])) throw new Error('雛形に値を入れ残した印がある: ' + m[0]);
  const saved = Mustache.escape;
  Mustache.escape = s => s;
  try {
    const out = Mustache.render(src, vars, {}, ['⟦', '⟧']);
    // 置き替えの漏れを見つけるため。
    const left = out.match(/⟦[^⟧]*⟧/);
    if (left) throw new Error('雛形に値を入れ残した印がある: ' + left[0]);
    return out;
  } finally { Mustache.escape = saved; }
}

function commands(tmp, kitDir) {
  const skill = posix(path.resolve(__dirname, '..'));
  const env = 'WORST_CASE_SKILL="' + skill + '" WORST_CASE_OUT="' + posix(path.resolve(tmp)) + '"';
  const run = f => env + ' npm run e2e -- run --config ' + posix(path.join(WORST_DIR, 'e2e.config.ts')) + ' ' + f;
  return { cwd: posix(path.resolve(kitDir)), normalRow: run('normal-row.e2e.ts'), measure: run('measure.e2e.ts'), photos: run('photos.e2e.ts'), probe: 'WORST_CASE_PROBE="1" ' + run('probe.e2e.ts') };
}

// 行を入れる前の確認の文面(texts-for-user.js db-confirm)が読む db-plan.json を書く。主キーは DB に振らせるので、入れる表の採番が、入れた行の数だけ進む。
// keyed が真(主キーの控えで見分ける)のときは、テストが書く主キーの控えも、足すファイルに載せる。
function writePlan(tmp, kitDir, KIT, keyed) {
  const valuesFile = path.join(tmp, 'values.json');
  if (!fs.existsSync(valuesFile)) throw new Error('values.json がない(' + tmp + ')');
  const values = readJson(valuesFile, 'values.json');
  if (!values || typeof values.sets !== 'object' || values.sets === null || Array.isArray(values.sets)) throw new Error('values.json に sets がない');
  const rowCount = Object.values(values.sets).reduce((n, rows) => n + (Array.isArray(rows) ? rows.length : 0), 0);
  const tables = [KIT.child.table].concat(KIT.parent ? [KIT.parent.table] : []);
  // 足すファイルのパスは、準備の一式のフォルダや一時フォルダの渡し方(絶対か相対か)によらず、準備の一式のフォルダからの相対(work/worst-case/<名前>)で書く。
  const plan = {
    tables, rowCount, env: '準備の一式の準備情報が決めるテスト用の DB',
    files: FILES.map(([, name]) => name).concat(keyed ? [KEYS_FILE] : []).map(name => ({ path: posix(path.join(WORST_DIR, name)), result: 'なし', change: '新しく書く' })),
    seqTables: tables,
  };
  fs.writeFileSync(path.join(tmp, 'db-plan.json'), JSON.stringify(plan, null, 2) + '\n');
}

// 点検用の設定とテストを書く。戻り値は { kit, files, commands }。
function generate(tmp, kitDir, planOnly) {
  const kitFile = path.join(tmp, 'kit.json'), dbFile = path.join(tmp, 'kit-db.json');
  for (const f of [kitFile, dbFile]) if (!fs.existsSync(f)) throw new Error(path.basename(f) + ' がない(' + tmp + ')');
  const kit = readJson(kitFile, 'kit.json'), db = readJson(dbFile, 'kit-db.json');
  for (const n of ['items.json', 'values.json', 'target.json']) if (fs.existsSync(path.join(tmp, n))) readJson(path.join(tmp, n), n);
  const dbName = db && db.service && typeof db.service.name === 'string' ? db.service.name : '';
  const result = { lines: [], code: 0 };
  const layout0 = layoutOf(kitDir);
  roleStop(kit, layout0, kitDir, tmp);
  const kitForFacts = trimAnswers(kit, layout0, kitDir);
  const apply = (kind, r) => { const f = facts.finish(kind, r, tmp); if (f.code !== 0) { result.code = result.code || f.code; result.lines.push(...f.lines); } };
  apply('kit', checkSafe('kit', kitForFacts, { baseDir: kitDir, extra: d => kitExtra(d, layout0, kitDir, tmp) }));
  apply('kit-db', checkSafe('kit-db', db, { baseDir: kitDir, extra: d => dbExtra(d, kit, kitDir) }));
  // 外れがなく、「決まらない」の欄だけがあるときは、実行者が準備情報とコードから決められなかった事実なので、中止せずに、調べて合わせるに回す(調べて合わせるサブエージェントが、アプリのコードを読み、根拠つきで書き直す)。
  // 外れと「決まらない」が一緒にあるときは、外れを先に直させる(「決まらない:」の行を出さずに、外れとして返す)。
  if (result.lines.some(l => l.startsWith('外れ: '))) { result.lines = result.lines.filter(l => !l.startsWith('決まらない: ')); result.code = result.lines.some(l => l.startsWith('止まる: ')) ? 3 : 1; }
  if (result.code === 3 && result.lines.every(l => l.startsWith('決まらない: '))) return { code: 4, lines: [ROUTE_HEAD, '理由: 準備の記入(kit.json か kit-db.json)に、事実が決まらない欄がある(' + result.lines.map(l => l.slice('決まらない: '.length)).join('、') + ')', ...result.lines] };
  // 直せる外れと進展がないときは、終了コード 0 と頭の語の行で返す(soften)。
  if (result.code) return Object.assign(facts.soften(result), { stopped: result.code === 3 });
  sameColumnStop(db);
  preflight(kitDir, dbName);
  const layout = layoutOf(kitDir);
  const KIT = buildKit(kit, db, layout, screenUser.fixedRole(tmp, kitDir, kit));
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
  const vars = varsOf(buildKit(kit, db, layout, screenUser.fixedRole(tmp, kitDir, kit)), layout);
  const t = templates();
  const dir = path.join(kitDir, WORST_DIR);
  const out = [];
  for (const [head, name] of FILES) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) { out.push(name + ': ファイルがない'); continue; }
    if (name !== ADAPTER && fs.readFileSync(file, 'utf8') !== render(t[head], vars)) out.push(name + ': 雛形から書いた中身と違う');
  }
  const known = new Set(FILES.map(([, n]) => n));
  // 調べるために書いた一時のテストを、一時フォルダの probe/ に移させるため。
  for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (/\.e2e\.ts$/.test(n) && !known.has(n)) out.push(n + ': 雛形にないテストのファイルがある(調べるために書いた一時のテストは、一時フォルダの probe/ に移す)');
  return out;
}

// 主キーの控え(目印の列がないときに、テストが入れた点検用の行の主キーを書くファイル)に、主キーが残っているか。読めないときも、残っているとする(消すと、入れた行を見分けられなくなるため)。
function keysLeft(dir) {
  const file = path.join(dir, KEYS_FILE);
  if (!fs.existsSync(file)) return false;
  try {
    const k = JSON.parse(fs.readFileSync(file, 'utf8'));
    return ['child', 'parent'].some(s => Array.isArray(k && k[s]) && k[s].length > 0);
  } catch (e) { return true; }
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
    } catch (e) { process.stderr.write('失敗: ' + String(e.message).split('\n')[0] + '\n'); return 2; }
  }
  try {
    const tmpDir = path.resolve(opt['--tmp']);
    const r = generate(tmpDir, kitDir, opt.planOnly);
    if (r.lines.length) { if (r.stopped || r.code === 4) clean(kitDir); process.stdout.write(r.lines.join('\n') + '\n'); return r.code; }
    if (r.planOnly) { process.stdout.write('書いた: ' + posix(path.join(tmpDir, 'db-plan.json')) + '\n'); return 0; }
    process.stdout.write('書いた: ' + posix(path.join(kitDir, WORST_DIR)) + '(' + r.files.map(f => path.basename(f)).join('、') + ')\n');
    return 0;
  } catch (e) {
    clean(kitDir);
    if (e instanceof Stop) { process.stderr.write(e.message + '\n'); return 2; }
    // 調べて合わせるに回す止まり方を、終了コード 0 と頭の行「回す: 調べて合わせる」で呼び出す側に伝えるため。
    if (e instanceof Route) { process.stdout.write(e.message + '\n'); return 0; }
    // 実行者が中止の表示に写せるよう、失敗の 1 行目を「理由: 」の行に入れて、標準エラーに出す。
    const first = String(e.message).split('\n')[0];
    process.stderr.write('失敗: ' + first + '\n理由: ' + (opt.planOnly ? 'テスト用の DB に入れる行の計画を書けない' : '点検用の設定とテストを書けない') + '(' + first + ')\nユーザーが次にすること: 理由の行が挙げたファイルと記入を確かめてから、もう一度実行する\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { publicHead, withHead, screenExtra, pathsIn, FILES, OPS, FACTS_FILE, PHOTOS_FILE, KEYS_FILE, FIRST_USER, layoutOf, secretEvidence, kitExtra, preflight, templates, buildKit, dbExtra, sameColumnStop, itemNamesIn, keyMissing, markStop, render, commands, writePlan, generate, verify, clean, keysLeft };
