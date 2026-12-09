# DB に入れる点検のテストの雛形

この文書は、サーバーで値を埋める画面を、テスト用の DB に点検用の行を入れて点検する道の、雛形と決まりを持つ。テストと設定のファイルは、スクリプト `scripts/make-db-tests.js` が、この文書のコードブロックに値を入れて書く。実行者は、テストのコードを書かず、画面と DB の事実を `kit.json` に書く。

雛形の `⟦名前⟧` は、スクリプトが値で置く印で、置いたあとのファイルに残らない。

## テストの準備の一式の見分け方

実行者は、同じ skill の集まりの E2E のテストの準備の skill(setting-up-e2e-testing)が作る一式(以下、準備の一式)を、次の 6 つともそろえて持つときだけ、テスト用の DB に点検用の行を入れて点検する道へ進む。1 つでも欠けるときは、中止する。見分けは、スクリプト `scripts/read-target.js` と `scripts/make-db-tests.js` が行う。

| 持つもの | 見分け方 |
|---|---|
| 設定のファイル | `e2e.config.ts`。`defineConfig` を呼び、画面を開く設定の一覧 `targets` を 1 つだけ持つ |
| テストの道具 | 一式の `package.json` の `devDependencies` が `e2e` と `@e2e-dev/web` を持ち、`node_modules/e2e/package.json` がある |
| 準備情報 | `画面.screens`、`アカウント.accounts`、`画面の部品.components`、`データ.db` の欄を持つ `準備情報.json`。スクリプト `read-target.js` は、`データ.db` の欄 `kind` があるかを見る |
| ログインの状態を保存する setup | `tests/auth.setup.e2e.ts`。`test.setup` の中で `session.save` を呼ぶ |
| DB のサービス | 設定の `services` に書かれ、`services/` の `defineService` が yield する値に、DB の操作 `insertRows`、`selectRows`、`deleteRows`、`countWhere`、`listColumns` を持つサービス |
| DB の操作を書いた区間 | 準備情報.json の `データ.db` と `データ.dbAccess` が決める操作。準備の一式の `prep/data.ts` の印の間に、スクリプト `write-db-crud.mjs` が書いた区間 |

- 準備の一式が DB の操作を持たないときの中止の表示は、「ユーザーが次にすること」を「setting-up-e2e-testing で、テスト用の DB の操作を用意してから、もう一度実行する」とする。
- 対象の画面が、表の行を 1 つの画面に並べて出す画面(一覧、カードの並び)でないときは、行を入れる前に中止する。理由は「入れた行のうち、画面に出るのは 1 件だけなので、点検できない」とする。

## 準備の一式を書き換えない

- 実行者とスクリプトは、準備の一式のファイルを 1 つも書き換えない。
- 点検のテストと点検用の設定は、準備の一式のフォルダの `.e2e/worst-case/` に置き、レポートを書き終えたあとに、スクリプト `make-db-tests.js --clean` が `.e2e/worst-case/` を消す。`--clean` は、自分が作ったフォルダだけを消す。`.e2e/` は、点検のテストを書いたときに作ったとき(`.e2e/worst-case/` の中の印のファイル `.made-e2e-dir` がある)で、空になったときだけ消し、前からあった `.e2e/` は残す。`make-db-tests.js` は、終了コード 2 か 3 で止まるときに、`.e2e/worst-case/` を自分で消してから終わる。
- 準備の一式が置く行の数(ふだんの 1 行を除く)は、点検のテストが入れる行と同じ目印で消す。目印の頭 `WC` は、この文書が決め、実行者は変えない。目印の 6 桁の 16 進は、`values.json` の中身から決める。

## 記入 kit.json と kit-db.json の書き方

実行者は、準備の一式の `準備情報.json` とコードを読み、次の事実を、根拠付きで 2 つの JSON に書く。根拠 `evidence` は、`{ "file": "<ファイルのパス>", "line": <1 から始まる行番号>, "quote": "<その行の文字そのまま。4 文字以上>" }` の形とし、スクリプトが、その行にその文字があるかを確かめる。ファイルのパスは、絶対パスか、準備の一式のフォルダからの相対パスとする。決まらない事実には、語「決まらない」を書き、スクリプトは「決まらない: <場所>」を出して終了コード 3 で止まる。既定の値で埋めない。外れた所は 1 行ずつ出し、2 回直しても外れたときは止まる。

`<一時フォルダ>/kit.json`(形は `references/schemas/kit.schema.json`。`scripts/facts.js` が確かめる)は、画面と操作の事実を持つ。

| 項目 | 値 | 取る場所 |
|---|---|---|
| `screenPath` | `{ "value": "<画面のパス>", "evidence": … }`。パスは `/` で始まる | 準備情報.json の `画面.screens` の欄 `url` |
| `authState` | `{ "value": "<ログインの状態の名前>", "evidence": … }` | 準備情報.json の `アカウント.accounts` の欄 `e2eName` |
| `filter` | `{ "inputSelector": "<入れる欄のセレクタ>", "submit": "enter" か "click", "buttonSelector": "<押すボタンのセレクタ>" か "ない", "evidence": … }`。`submit` が `click` のときだけ `buttonSelector` がセレクタ。準備情報.json の `画面の部品.components` の name「一覧を絞り込む操作」の行が「なし」で、画面に絞り込む欄がないときは、`inputSelector`、`submit`、`buttonSelector` の 3 つとも `"ない"` と書き、根拠 `evidence` を準備情報.json のその行にする。このときは、目印の行だけに絞り込まずに測る | 準備情報.json の `画面の部品.components` の name「一覧を絞り込む操作」の行(欄 structure、locator、wait、quirk)と、画面のコード |
| `readyCheck` | `{ "waitFor": "visible" か "hidden", "selector": "<部品のセレクタ>", "evidence": … }`。`visible` は、行の表示のあとに出る部品が出るまで、`hidden` は、読み込み中の部品が消えるまで待つ | 準備情報.json の `画面の部品.components` の name「表示し終わったことの見分け方」の行(欄 locator と wait) |

`<一時フォルダ>/kit-db.json`(形は `references/schemas/kit-db.schema.json`。`scripts/facts.js` が確かめる)は、DB の事実を持つ。

| 項目 | 値 | 取る場所 |
|---|---|---|
| `service` | `{ "name": "<DB のサービスの名前>", "evidence": … }` | 準備の一式の `e2e.config.ts` の `services` |
| `child` | `{ "table": "<入れる表>", "primaryKey": "<主キーの列>", "unique": [ { "column": "<一意の列>", "maxLength": <長さ> か "ない", "evidence": … } ], "evidence": … }`。目印を入れる列は、書かない。スクリプトが、準備の一式の `listColumns` が返す子の表の列の一覧から、次の決まりで選ぶ。子の表の列のうち、主キーでも一意の列でも親に結ぶ列でもない、文字の型の列(型の名前が `char`、`text`、`clob`、`string` のどれかを含む列)を候補とし、表の定義の順に並べる。候補のうち、点検用の値 `values.json` の項目に使われていない最初の列を、目印の列とする(画面の項目の値を目印で潰さないため)。すべて使われているときは、候補の最初の列とする。候補がないときは、一意の列のうち文字の型の列を候補とする。それもないときは、テストが止まる | 準備情報.json の `データ.kinds` と、DB の定義のコード |
| `parent` | 画面の行を読む問い合わせが、子の表と親の表を結ぶときだけ `{ "table": "<親の表>", "primaryKey": "<親の主キーの列>", "joinColumn": "<子の表の、親の主キーに結ぶ列>", "evidence": … }`。ないときは `"ない"`。根拠 `evidence` の引用は、親の表の名前を含む行(複数の行に書いた問い合わせでは、JOIN の行)とし、そのファイルが子の表の名前を含むことを、スクリプトが確かめる。`<スキーマ>.<表>` の名前は、表の名前の部分で照らし合わせる。表の定義の行は、根拠にしない | 画面の行を読む問い合わせ(サーバーのコードと SQL) |
| `login` | 画面の行を読む問い合わせが、ログインした人に結ぶ列で行を絞るときだけ `{ "column": "<子の表の、ログインした人に結ぶ列>", "value": <ログインの状態 authState の人の、その列の値>, "evidence": …, "valueEvidence": … }`。ないときは `"ない"`。`evidence` の引用は、問い合わせのその列の名前を含む行、`valueEvidence` の引用は、その人の値を含む行とし、スクリプトが確かめる | 画面の行を読む問い合わせと、テスト用の DB の初めのデータか準備情報.json の `アカウント.accounts` |
| `filterColumn` | 画面に絞り込みの欄があるとき(`kit.json` の `filter` の `inputSelector` が「ない」でないとき)だけ `{ "table": "<子の表か親の表>", "column": "<絞り込みの欄が探す列>", "evidence": … }`。絞り込みの欄がないとき(`inputSelector` が「ない」のとき)は `"ない"`。`evidence` の引用は、画面の行を読む問い合わせの、その列で絞る行(列の名前と、比べる式 `=`、`LIKE`、`IN`、`<`、`>` のどれかを含む行)とし、そのファイルが子の表の名前を含むことを、スクリプトが確かめる。絞り込みの欄があるのに「ない」と書いたとき、ないのに書いたとき、表が子の表でも親の表でもないときは、外れになる。絞り込みの欄が 2 つ以上あるときは、画面のコードで最初に出る、文字を入れる欄(`maxlength` がないか 8 以上の `input`)が探す列を書く | 画面の行を読む問い合わせ(サーバーのコードと SQL)と、画面のコード |

- 例(架空の値): `"screenPath": { "value": "/clients", "evidence": { "file": "準備情報.json", "line": 61, "quote": "\"url\": \"/clients\"" } }`
- `login.column` が `parent.joinColumn` と同じときは、点検用の行ごとに作る親の行が、ログインした人に結ばれないので、スクリプトは、DB の道では扱えないとして終了コード 2 で止まる。
- ふだんの 1 行は、テスト「ふだんの 1 行を読む」が、準備の一式の `selectRows` で、画面に出る子の表の行(`login` があるときは、その列がその人の値の行)のうち主キーが最小の行と、その行が `joinColumn` で結ぶ親の行から取り、`kit-rows.json` に書く。
- 画面に出る子の表の行がないときは、テストが、準備の一式の `listColumns` の子の表の列の一覧から、ふだんの 1 行を作り、`kit-rows.json` の `built` を `true` にする。主キーの列と値なしを許す列は `null`、値なしを許さない列は型ごとの決まった値(数の型は `0`、真偽の型は `false`、ほかは空の文字)、ログインした人に結ぶ列はその人の値にする。作った行は、テスト用の DB に入れない。親の表があるときは、結ぶ親の行を決められないので、テストは止まる。
- 主キーの列は、`listColumns` が返す列の `primaryKey` か、`kit-db.json` の `child.primaryKey`(親の表の列は `parent.primaryKey`)で見分ける。

## kit-rows.json の形

テスト「ふだんの 1 行を読む」が `<一時フォルダ>/kit-rows.json` に書く。

```json
{
  "built": false,
  "row": { "<列>": <値> },
  "child": { "table": "<子の表>", "row": { "<列>": <値> } },
  "parent": null,
  "columns": { "<列>": { "nullable": false, "primaryKey": true } }
}
```

- `built` は、テスト用の DB に画面に出る子の表の行がなく、テストが列の一覧から作った行のとき `true`、DB から読んだ行のとき `false` とする。
- `row` は、親の行の列と子の行の列を並べた 1 行とする。子の表に同じ名前の列がある親の表の列は、`<親の表の名前(スキーマを除く)>__<列>`(例: `groups__name`)の名前で持ち、子の表の値を上書きしない。画面の問い合わせが親の表の列を読む項目の名前は、この名前とする。画面の項目の名前は、`row` の列の名前とする。`make-items.js` は `row` を読む。
- `parent` は、親の表があるときだけ `{ "table": …, "row": … }` を持つ。
- `columns` は、`row` と同じく親の表の列と子の表の列を並べ(同じ名前の親の表の列は `<親の表の名前>__<列>`)、列ごとの `nullable`(値なしを許すとき `true`)と `primaryKey`(主キーのとき `true`)を持つ。`make-items.js` は、DB の道の必須かの答えを、この 2 つで確かめる。

## 設定のファイルの雛形

スクリプトは、次のコードブロックの全文を、準備の一式の `.e2e/worst-case/e2e.config.ts` に書く。設定は、準備の一式の `e2e.config.ts` を読み込み、テストのファイルの場所と出力の置き場を `.e2e/worst-case/` の中にし、画面のサーバーを起動するフォルダを、準備の一式の設定と同じ場所を指すように直す。e2e の設定のテストの場所は、設定のあるフォルダからの相対で、`..` を書けないので、準備の一式のテストは、`auth.setup.e2e.ts` が読み込む。

```ts
// 点検用の設定。スキル testing-ui-with-worst-case-data が書いた。準備の一式の設定を読み込み、テストの場所と出力の置き場だけをこのフォルダの中にする。
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import base from '../../e2e.config.ts';

const KIT = fileURLToPath(new URL('../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
// 準備の一式の設定の cwd は、一式のフォルダからの相対なので、このフォルダからの相対に直す。
const cwd = (p?: string) => relative(HERE, resolve(KIT, p ?? '.')) || '.';
const targets: any[] = (base as any).targets ?? [];
if (targets.length !== 1) throw new Error('準備の一式の設定の targets が 1 つに決まらない(' + targets.length + ' 個)');

export default {
  ...base,
  tests: ['*.e2e.ts'],
  output: 'out',
  reporters: ['list'],
  targets: targets.map((t) => {
    const c = t.app?.command;
    if (!c) return t;
    return { ...t, app: { ...t.app, command: { ...c, cwd: cwd(c.cwd), ...(c.log ? { log: 'logs/app.log' } : {}) } } };
  }),
};
```

## ログインの setup のファイルの雛形

スクリプトは、次のコードブロックの全文を、`.e2e/worst-case/auth.setup.e2e.ts` に書く。点検用の設定のテストの場所に `..` を書けないので、準備の一式のログインの setup を、この 1 行で読み込む。

```ts
import '../../tests/auth.setup.e2e.ts';
```

## 共通の部品の雛形

スクリプトは、次のコードブロックの全文を、`.e2e/worst-case/worst-case-lib.ts` に書く。3 つのテストが読み込む。行を入れる、読む、消す、数える処理は、準備の一式の DB のサービスの `insertRows`、`selectRows`、`deleteRows`、`countWhere`、`listColumns` を呼び、この部品は DB に触る処理を書かない。スキルのフォルダと一時フォルダのパスは、環境変数 `WORST_CASE_SKILL` と `WORST_CASE_OUT` から読むので、雛形にパスを書かない。

絞り込みの欄がない画面(`KIT.filter` が `null`)では、`narrow` は何も操作せずに `false` を返し、画面を絞り込まずに測る。

行が出るまでの待ちは、`waitReady` と `waitRows` が行う。`narrow` のあと、準備情報.json の `画面の部品.components` の name「表示し終わったことの見分け方」の部品を待ち(行が 0 の状態は、`visible` の部品を待たない)、300 ミリ秒ごとに画面の文字を読み、点検する状態の行の値の文字のどれかが出るまで見る。0 行の状態は、画面の文字が 3 回続けて変わらなくなるまで見る。`waitRows` は、行が出たら `true`、待ちの上限までに出なければ `false` を返し、待ちの上限を引数で受ける。絞り込みの欄がある画面で行を見る状態は、`show` が、絞り込んだあと 5 秒で行が出なければ、絞り込みをやり直し、やり直しは 3 回までとする(開き直した画面の初期化が、絞り込みのあとに一覧を初めの表示に戻すことがある)。絞り込みの欄がない画面と、0 行の状態は、15 秒まで待つ。15 秒か、やり直しの 3 回で出なければ、待たずにそのまま測る。画面の部品が出すイベントでは待たない。

```ts
// 点検用の行をテスト用の DB に入れて消す部品と、画面を目印の行に絞り込んで待つ部品。スキル testing-ui-with-worst-case-data が書いた。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const KIT = ⟦KIT⟧;
// KIT: screen(画面のパス)、session(ログインの状態の名前)、service(DB のサービスの名前)、filter(絞り込みの欄がない画面は null)、ready、child、parent、login(ログインした人に結ぶ列と値。ないときは null)、filterColumn(絞り込みの欄が探す列と、その列がある表 side(child か parent)。絞り込みの欄がない画面は null)。目印の列は、KIT に持たず、markColumnOf が準備の一式の列の一覧から選ぶ。
export const SKILL = process.env.WORST_CASE_SKILL ?? '';
export const OUT = process.env.WORST_CASE_OUT ?? '';
export const FACTS_FILE = ⟦FACTS_FILE⟧;
export const PHOTOS_FILE = ⟦PHOTOS_FILE⟧;
// 測る条件は、ふだんの幅、幅 320px、最大の幅、文字だけ 200%、暗い配色の 5 つ。
export const CONDITIONS = ['normal', 'narrow', 'wide', 'text', 'dark'];

type Row = Record<string, any>;
export type Normal = { child: Row; parent: Row | null; built?: boolean };
export const read = (name: string) => JSON.parse(readFileSync(join(OUT, name), 'utf8'));
export const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

// DB のサービスを返す。4 つの操作のどれかがないときは、準備の一式に操作を用意させるために止まる。
export function dbOf(services: any): any {
  const svc = services?.[KIT.service];
  for (const n of ['insertRows', 'selectRows', 'deleteRows', 'countWhere', 'listColumns']) {
    if (typeof svc?.[n] !== 'function') throw new Error('サービス ' + KIT.service + ' が ' + n + ' を持たない。setting-up-e2e-testing で、テスト用の DB の操作を用意してから、もう一度実行する');
  }
  return svc;
}

// 目印は、頭 WC と、values.json の中身から決めた 6 桁の 16 進(同じ入力から同じ目印にし、画面写真に写る目印を、実行するたびに同じにする)。
export const newMark = () => 'WC' + createHash('sha256').update(readFileSync(join(OUT, 'values.json'))).digest('hex').slice(0, 6);

// 目印の列の候補。子の表の列のうち、主キーでも一意の列でも親に結ぶ列でもない、文字の型の列を、表の定義の順に並べる。1 つもないときは、一意の列のうち文字の型の列を、表の定義の順に並べる。どちらもないときは止まる。
const TEXT_TYPE = /char|text|clob|string/i;
async function markCandidates(svc: any): Promise<string[]> {
  const cols: { name: string; type: string; primaryKey?: boolean }[] = (await svc.listColumns())[KIT.child.table] ?? [];
  const unique = new Set<string>(KIT.child.unique.map((u: { column: string }) => u.column));
  const skip = new Set<string>([KIT.child.primaryKey, ...unique, ...(KIT.parent ? [KIT.parent.joinColumn] : [])]);
  const text = cols.filter((c) => TEXT_TYPE.test(c.type));
  const plain = text.filter((c) => !c.primaryKey && !skip.has(c.name)).map((c) => c.name);
  const out = plain.length > 0 ? plain : text.filter((c) => unique.has(c.name) && c.name !== KIT.child.primaryKey).map((c) => c.name);
  if (out.length === 0) throw new Error('子の表 ' + KIT.child.table + ' に、目印を入れられる文字の列がない(主キー、一意の列、親に結ぶ列を除く)');
  return out;
}

// 目印の列は、候補のうち、点検用の値(values.json)の項目に使われていない最初の列とし、すべて使われているときは、候補の最初の列とする。画面の項目の値を、目印で潰さないため。AI は選ばない。
let markColumnCache: string | null = null;
export async function markColumnOf(svc: any): Promise<string> {
  if (markColumnCache) return markColumnCache;
  const cand = await markCandidates(svc);
  let used = new Set<string>();
  try {
    const v = read('values.json');
    used = new Set<string>((Object.values(v.sets ?? {}) as Row[][]).flat().flatMap((r) => Object.keys(r)));
  } catch (e) { /* values.json がないときは、候補の最初の列にする */ }
  markColumnCache = cand.find((c) => !used.has(c)) ?? cand[0];
  return markColumnCache;
}

// 点検の前に、頭が WC の行が 1 行でもあれば止まる。目印の列は、values.json がまだないので、候補のすべての列で数える。絞り込みの欄が探す列が、親の表の列のときは、親の表のその列の頭が WC の行も数え、子の表の列で候補にない列のときは、その列も数える。
export async function leftover(svc: any): Promise<void> {
  let n = 0;
  const cols = await markCandidates(svc);
  const fc = KIT.filterColumn;
  if (fc && fc.side === 'child' && !cols.includes(fc.column)) cols.push(fc.column);
  for (const c of cols) n += await svc.countWhere(KIT.child.table, { [c]: { prefix: 'WC' } });
  if (fc && fc.side === 'parent' && KIT.parent) n += await svc.countWhere(KIT.parent.table, { [fc.column]: { prefix: 'WC' } });
  if (n > 0) throw new Error('頭が WC の行が ' + n + ' 行残っている。消してから実行し直す');
}

// 行を入れる表ごとの件数。
export async function counts(svc: any): Promise<Record<string, number>> {
  const out: Record<string, number> = { [KIT.child.table]: await svc.countWhere(KIT.child.table) };
  if (KIT.parent) out[KIT.parent.table] = await svc.countWhere(KIT.parent.table);
  return out;
}

const order = (a: any, b: any) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

// 画面に出る子の表の行の条件。KIT.login があるときは、ログインした人に結ぶ列がその人の値の行、ないときは子の表の全部の行。
const shownWhere = (): Row | null => (KIT.login ? { [KIT.login.column]: KIT.login.value } : null);

// 画面に出る子の表の行の数。絞り込みの欄がない画面で、0 件と 1 件の状態を作れるかを、この数で決める。
export async function shownCount(svc: any): Promise<number> {
  const w = shownWhere();
  return w ? svc.countWhere(KIT.child.table, w) : svc.countWhere(KIT.child.table);
}

// 主キーの列か。準備の一式の listColumns は主キーかを返さないことがあるので、kit-db.json の primaryKey(表の定義の引用を根拠に持つ)でも見分ける。
const isKey = (c: { name: string; primaryKey?: boolean }, key: string) => c.primaryKey === true || c.name === key;
const NUM_TYPE = /int|num|dec|real|float|double|serial|money/i;
const BOOL_TYPE = /bool/i;

// 画面に出る子の表の行がないときの、ふだんの 1 行。準備の一式の listColumns の列の一覧から作る。主キーと値なしを許す列は null、値なしを許さない列は型ごとの決まった値(数の型は 0、真偽は false、ほかは空の文字)、ログインした人に結ぶ列はその人の値にする。親の表があるときは、結ぶ親の行を決められないので止まる。
async function builtRow(svc: any): Promise<Normal> {
  if (KIT.parent) throw new Error('画面に出る子の表 ' + KIT.child.table + ' の行がテスト用の DB になく、親の表 ' + KIT.parent.table + ' があるので、ふだんの 1 行が結ぶ親の行を決められない');
  const cols: { name: string; type: string; nullable?: boolean; primaryKey?: boolean }[] = (await svc.listColumns())[KIT.child.table] ?? [];
  if (cols.length === 0) throw new Error('画面に出る子の表 ' + KIT.child.table + ' の行がテスト用の DB になく、listColumns がこの表の列を返さないので、ふだんの 1 行を作れない');
  const child: Row = {};
  for (const c of cols) {
    if (KIT.login && c.name === KIT.login.column) child[c.name] = KIT.login.value;
    else if (isKey(c, KIT.child.primaryKey) || c.nullable === true) child[c.name] = null;
    else child[c.name] = NUM_TYPE.test(c.type) ? 0 : BOOL_TYPE.test(c.type) ? false : '';
  }
  return { child, parent: null, built: true };
}

// 親の表の列の、子の表に同じ名前の列があるときの名前。<親の表の名前(スキーマを除く)>__<列>。ふだんの 1 行は、子の表の列を上書きせず、この名前で親の表の列を並べる。名前の区切りに . を使わない(入れ子の項目として止まるため)。
export const parentColumnName = (c: string) => (KIT.parent ? KIT.parent.table.split('.').pop() : '') + '__' + c;

// ふだんの 1 行(kit-rows.json の row)。親の行の列に、子の行の列を並べる。子の表に同じ名前の列がある親の表の列は、parentColumnName の名前で持ち、子の表の値を上書きしない。
export function flatRow(normal: Normal): Row {
  const out: Row = {};
  if (normal.parent && KIT.parent) for (const [c, v] of Object.entries(normal.parent)) out[Object.hasOwn(normal.child, c) ? parentColumnName(c) : c] = v;
  return { ...out, ...normal.child };
}

// ふだんの 1 行の列ごとの、値なしを許すか(nullable)と主キーか(primaryKey)。row と同じく、親の表の列と子の表の列を並べ、同じ名前の列は親の表の列を parentColumnName の名前にする。
export async function columnsOf(svc: any): Promise<Record<string, { nullable: boolean; primaryKey: boolean }>> {
  const all = await svc.listColumns();
  const out: Record<string, { nullable: boolean; primaryKey: boolean }> = {};
  const childNames = new Set<string>((all[KIT.child.table] ?? []).map((c: { name: string }) => c.name));
  const add = (table: string, key: string, rename: boolean) => { for (const c of all[table] ?? []) out[rename && childNames.has(c.name) ? parentColumnName(c.name) : c.name] = { nullable: c.nullable === true, primaryKey: isKey(c, key) }; };
  if (KIT.parent) add(KIT.parent.table, KIT.parent.primaryKey, true);
  add(KIT.child.table, KIT.child.primaryKey, false);
  return out;
}

// ふだんの 1 行。画面に出る子の表の行(KIT.login があるときは、その人の行)のうち主キーが最小の行と、その行が結ぶ親の行。画面に出る行がないときは、builtRow が作る。
export async function normalRow(svc: any): Promise<Normal> {
  const w = shownWhere();
  const rows: Row[] = w ? await svc.selectRows(KIT.child.table, w) : await svc.selectRows(KIT.child.table);
  if (rows.length === 0) return builtRow(svc);
  const pk = KIT.child.primaryKey;
  const child = rows.reduce((a, b) => (order(b[pk], a[pk]) < 0 ? b : a));
  if (!KIT.parent) return { child, parent: null };
  const ps: Row[] = await svc.selectRows(KIT.parent.table, { [KIT.parent.primaryKey]: child[KIT.parent.joinColumn] });
  if (ps.length !== 1) throw new Error('子の行が結ぶ親の行が 1 行でない(' + ps.length + ' 行)');
  return { child, parent: ps[0] };
}

// 値の組 1 行から、子の表の行と親の表の行を作る。値の組にない列は、ふだんの 1 行の値を使う。値の組の parentColumnName の名前の値は、親の行のその列に入れる。絞り込みの欄が探す列には、目印-行の番号(4 桁)を入れる(親の表の列なら親の行)。
function build(normal: Normal, values: Row[], mark: string, markCol: string): { child: Row; parent: Row | null }[] {
  const ck = Object.keys(normal.child);
  const pk = normal.parent ? Object.keys(normal.parent) : [];
  return values.map((v, i) => {
    const named = pk.filter((c) => ck.includes(c)).map(parentColumnName);
    for (const k of Object.keys(v)) if (!ck.includes(k) && !pk.includes(k) && !named.includes(k)) throw new Error('項目 ' + k + ' が、表の列にない(ふだんの 1 行 kit-rows.json の列は、' + [...ck, ...named, ...pk].join('、') + ')');
    const child: Row = {};
    for (const c of ck) {
      if (c === KIT.child.primaryKey || (KIT.parent && c === KIT.parent.joinColumn)) continue;
      child[c] = Object.hasOwn(v, c) ? v[c] : normal.child[c];
    }
    child[markCol] = mark;
    const fc = KIT.filterColumn;
    const filterValue = mark + '-' + String(i + 1).padStart(4, '0');
    if (fc && fc.side === 'child') child[fc.column] = filterValue;
    for (const u of KIT.child.unique) child[u.column] = mark + '-' + String(i + 1).padStart(u.digits, '0');
    let parent: Row | null = null;
    if (normal.parent && KIT.parent) {
      parent = {};
      for (const c of pk) {
        if (c === KIT.parent.primaryKey) continue;
        parent[c] = Object.hasOwn(v, parentColumnName(c)) ? v[parentColumnName(c)] : Object.hasOwn(v, c) && !ck.includes(c) ? v[c] : normal.parent[c];
      }
      if (fc && fc.side === 'parent') parent[fc.column] = filterValue;
    }
    return { child, parent };
  });
}

// 状態の行を入れる。親があるときは、親の行を先に入れ、返った主キーを子の行の joinColumn に入れる。DB が受け付けなかった行は、行の番号と DB の理由を返す。
export async function insertState(svc: any, normal: Normal, values: Row[], mark: string, parentIds: unknown[]): Promise<{ index: number; reason: string }[]> {
  const built = build(normal, JSON.parse(JSON.stringify(values)), mark, await markColumnOf(svc));
  const rejected: { index: number; reason: string }[] = [];
  let live = built.map((_, i) => i);
  if (KIT.parent) {
    const r = await svc.insertRows(KIT.parent.table, built.map((b) => b.parent));
    const bad = new Set<number>(r.failed.map((f: any) => f.index));
    for (const f of r.failed) rejected.push({ index: f.index, reason: f.reason });
    live = live.filter((i) => !bad.has(i));
    live.forEach((i, k) => {
      const id = r.inserted[k][KIT.parent.primaryKey];
      parentIds.push(id);
      built[i].child[KIT.parent.joinColumn] = id;
    });
  }
  const c = await svc.insertRows(KIT.child.table, live.map((i) => built[i].child));
  for (const f of c.failed) rejected.push({ index: live[f.index], reason: f.reason });
  return rejected.sort((a, b) => a.index - b.index);
}

// 目印を持つ行を、子から親の順に消す。
export async function removeMarked(svc: any, mark: string, parentIds: unknown[]): Promise<void> {
  const d = await svc.deleteRows(KIT.child.table, [{ [await markColumnOf(svc)]: { prefix: mark } }]);
  if (d.failed.length) throw new Error('行を消せない: ' + d.failed[0].reason);
  if (KIT.parent && parentIds.length) {
    const p = await svc.deleteRows(KIT.parent.table, parentIds.map((id) => ({ [KIT.parent.primaryKey]: id })));
    if (p.failed.length) throw new Error('親の行を消せない: ' + p.failed[0].reason);
  }
  parentIds.length = 0;
}

// 画面を、目印の行だけに絞り込む。入れる欄に目印を入れ、送る操作(enter はフォームの送信、click はボタンの押下)を行う。絞り込めたときは true、絞り込めないときは false を返す。絞り込みの欄がない画面(KIT.filter が null)は、何も操作せずに false を返す。
export async function narrow(browser: any, mark: string): Promise<boolean> {
  const F: any = KIT.filter;
  if (!F) return false;
  return browser.evaluate((a: { field: string; submit: string; button: string | null; mark: string }) => {
    const f = document.querySelector(a.field) as any;
    if (!f) return false;
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), 'value')?.set;
    if (set) set.call(f, a.mark); else f.value = a.mark;
    f.dispatchEvent(new Event('input', { bubbles: true }));
    f.dispatchEvent(new Event('change', { bubbles: true }));
    if (a.submit === 'click') {
      const b = a.button ? (document.querySelector(a.button) as any) : null;
      if (!b) return false;
      b.click();
      return true;
    }
    if (f.form && typeof f.form.requestSubmit === 'function') { f.form.requestSubmit(); return true; }
    for (const t of ['keydown', 'keypress', 'keyup']) f.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    return true;
  }, { field: F.field, submit: F.submit, button: F.button, mark });
}

// 準備情報.json の画面の部品「表示し終わったことの見分け方」の部品を待つ。visible は出るまで、hidden は消えるまで、15 秒まで見る。行が 0 の状態では、visible の部品(行の表示のあとに出る部品)を待たない。
async function waitReady(browser: any, rows: Row[]): Promise<void> {
  const appear = KIT.ready.kind === 'visible';
  if (appear && rows.length === 0) return;
  if (!appear) await sleep(300);
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    const has: boolean = await browser.evaluate((s: string) => document.querySelector(s) !== null, KIT.ready.selector);
    if (has === appear) return;
    await sleep(300);
  }
}

// 絞り込んだあとに行が出なければ、絞り込みをやり直すまでの待ち(ミリ秒)。
const RETRY_MS = 5_000;

// 300 ミリ秒ごとに画面の文字を読む。行がある状態は、行の値の文字のどれかが出るまで、0 行の状態は、文字が 3 回続けて変わらなくなるまで見る。待ちの上限(ミリ秒)までに出たら true、出なければ false を返す。
export async function waitRows(browser: any, rows: Row[], limit = 15_000): Promise<boolean> {
  const needles = rows.slice(0, 20).flatMap((r) => Object.values(r)).filter((v): v is string => typeof v === 'string' && v.length > 0);
  const end = Date.now() + limit;
  let last: string | null = null, same = 0;
  while (Date.now() < end) {
    const text: string = await browser.evaluate(() => document.body.innerText);
    if (rows.length > 0) { if (needles.some((n) => text.includes(n))) return true; }
    else { same = text === last ? same + 1 : 1; last = text; if (same >= 3) return true; }
    await sleep(300);
  }
  return false;
}

// 画面を開き、目印の行に絞り込み、行が出るまで待つ。絞り込みの欄がある画面で行を見る状態は、絞り込んだあと 5 秒で行が出なければ、絞り込みをやり直す(3 回まで)。絞り込めたかを返す。
export async function show(app: any, browser: any, mark: string, rows: Row[]): Promise<boolean> {
  await app.open(KIT.screen);
  const narrowed = await narrow(browser, mark);
  await waitReady(browser, rows);
  if (!narrowed || rows.length === 0) { await waitRows(browser, rows); return narrowed; }
  if (await waitRows(browser, rows, RETRY_MS)) return narrowed;
  for (let i = 0; i < 3; i++) {
    await narrow(browser, mark);
    if (await waitRows(browser, rows, RETRY_MS)) break;
  }
  return narrowed;
}
```

## ふだんの 1 行を読むテストの雛形

スクリプトは、次のコードブロックの全文を、`.e2e/worst-case/normal-row.e2e.ts` に書く。テストは、準備の一式の読み取りの処理だけで、ふだんの 1 行を読み(画面に出る子の表の行がないときは、列の一覧から作り)、列ごとの `nullable` と `primaryKey` と一緒に、一時フォルダの `kit-rows.json` に書く。行を入れない。

```ts
// 画面に出る子の表の行のうち主キーが最小の行と、その行が結ぶ親の行を読み(行がないときは列の一覧から作り)、kit-rows.json に書く。スキル testing-ui-with-worst-case-data が書いたテスト。
import { test } from '@e2e-dev/web';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, OUT, columnsOf, dbOf, flatRow, leftover, normalRow } from './worst-case-lib.ts';

test('ふだんの 1 行を読む', { session: KIT.session }, async ({ services }) => {
  test.skip(!OUT, '環境変数 WORST_CASE_OUT がない(スキルの実行の間だけ実行する)');
  const svc = dbOf(services);
  await leftover(svc);
  const n = await normalRow(svc);
  const doc = {
    built: n.built === true,
    child: { table: KIT.child.table, row: n.child },
    parent: n.parent && KIT.parent ? { table: KIT.parent.table, row: n.parent } : null,
    row: flatRow(n),
    columns: await columnsOf(svc),
  };
  writeFileSync(join(OUT, 'kit-rows.json'), JSON.stringify(doc, null, 2) + '\n');
});
```

## 測るテストの雛形

絞り込みの欄がない画面で、画面に出る子の表の行(`login` があるときは、ログインした人に結ぶ列がその人の値の行。表の全部の件数ではない)がテスト用の DB にあるときは、目印の行だけが画面に要る 0 件と 1 件の状態を、測らずに「作れない」とする。テストは、この 2 つの状態で行を入れず、画面を開かず、測った結果 `runs` に入れない。`rejected` に、この 2 つの状態の値を、理由「この画面には絞り込む欄がなく、画面に出る子の表の行がテスト用の DB にほかにあるため、この状態を作れない」で置く。レポートは、`rejected` を今までと同じ扱いで、該当の観点を「対象外」にし、理由を載せる。ほかの 4 つの状態は、絞り込まずに測る。

スクリプトは、次のコードブロックの全文を、`.e2e/worst-case/measure.e2e.ts` に書く。テストは、データの状態ごとに、前の状態の行を消してから、その状態の行を入れ、5 つの条件で画面を測り、最後に入れた行を消し、表ごとの件数が入れる前と同じかを確かめる。実行する前に、頭が `WC` の行があれば、テストは行を入れずに止まる。

```ts
// 点検用の行をテスト用の DB に入れ、5 つの条件と 6 つのデータの状態で、画面の要素ごとの数を測る。スキル testing-ui-with-worst-case-data が書いたテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONDITIONS, FACTS_FILE, KIT, OUT, SKILL, counts, dbOf, insertState, leftover, newMark, read, removeMarked, show, shownCount } from './worst-case-lib.ts';

test('点検用の行を入れて画面を測る', { session: KIT.session }, async ({ app, browser, services }) => {
  test.skip(!SKILL || !OUT || !existsSync(join(OUT, 'measure.json')) || !existsSync(join(OUT, 'kit-rows.json')), '環境変数 WORST_CASE_SKILL と WORST_CASE_OUT か、点検の一時フォルダの measure.json と kit-rows.json がない(スキルの実行の間だけ実行する)');
  test.setTimeout(3_600_000);
  const M = createRequire(import.meta.url)(join(SKILL, 'scripts', 'measure-breaks.js'));
  const VALUES = read('values.json'), CONFIG = read('measure.json'), ROWS = read('kit-rows.json'), NORMAL = { child: ROWS.child.row, parent: ROWS.parent ? ROWS.parent.row : null };
  const svc = dbOf(services);
  await app.open(KIT.screen);
  await leftover(svc);
  const mark = newMark();
  const before = await counts(svc);
  // 画面に出る子の表の行(KIT.login があるときは、その人の行)の数。表の全部の件数ではなく、この数で、0 件と 1 件の状態を作れるかを決める。
  const shown = await shownCount(svc);
  const parentIds: unknown[] = [];
  const rejected: unknown[] = [];
  let current = '', narrowed = true;
  await browser.addInitScript(() => {
    (window as any).__worstCaseErrors = [];
    addEventListener('error', (e) => (window as any).__worstCaseErrors.push(String(e.message)));
    addEventListener('unhandledrejection', (e) => (window as any).__worstCaseErrors.push(String(e.reason)));
  });
  // E2E の道具の引数に undefined を入れない。
  const page = { evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)) };
  // 絞り込みの欄がない画面は、目印の行だけを画面に出せない。画面に出る子の表の行がほかにあるときは、目印の行だけが画面に要る 0 件と 1 件の状態を、測らずに「作れない」として rejected に置く。
  const unmakeable = !KIT.filter && shown > 0 ? ['empty', 'one'] : [];
  const visit = async (cond: string, state: string, fn: any) => {
    if (unmakeable.includes(state)) return null;
    if (state !== current) {
      await removeMarked(svc, mark, parentIds);
      for (const x of await insertState(svc, NORMAL, VALUES.sets[state], mark, parentIds)) rejected.push(...M.rejectedFor(VALUES, state, x.index, x.reason));
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    if (!(await show(app, browser, mark, VALUES.sets[state]))) narrowed = false;
    await M.prepare(page, cond);
    return fn(page, await browser.evaluate(() => (window as any).__worstCaseErrors || []));
  };
  try {
    const runs = (await M.measureWith(CONFIG, visit, { conditions: CONDITIONS, rows: M.rowStrings(VALUES), rejected })).filter((r: unknown) => r !== null);
    for (const st of unmakeable) rejected.push(...M.rejectedFor(VALUES, st, 0, 'この画面には絞り込む欄がなく、画面に出る子の表の行がテスト用の DB にほかにあるため、この状態を作れない'));
    if (KIT.filter && !narrowed && shown > 0) for (const st of ['empty', 'one']) rejected.push(...M.rejectedFor(VALUES, st, 0, '画面に出る子の表の行がテスト用の DB にほかにあり、目印の行だけに絞り込めない'));
    writeFileSync(join(OUT, FACTS_FILE), JSON.stringify({ runs, rejected, db: true }) + '\n');
  } finally {
    await removeMarked(svc, mark, parentIds);
    const diff = M.countDiff(before, await counts(svc));
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```

## 赤い枠を撮るテストの雛形

スクリプトは、次のコードブロックの全文を、`.e2e/worst-case/photos.e2e.ts` に書く。テストは、レポートの下書き `draft.json` の直すところごとに、その状態の行を入れ、測った条件のまま赤い枠を重ねて撮り、最後に入れた行を消し、件数を確かめる。画面写真は、画面の幅を変えずに高さだけをページの高さ(2400px まで)に合わせ、赤い枠を重ねてから、e2e の `app.screenshot` で画面の全体を撮り(切り出す場所が画面の右の外か下の外にあるときは、幅を変えずにスクロールしてから撮り)、スキルのツールのフォルダのブラウザで枠のまわりを切り出す。切り出す場所は、写真の画素の幅を CSS の幅(`window.innerWidth`)で割った比で合わせ、画面の倍率の値は使わない。切り出す場所は、左上も含めて写真の中に収める。ブラウザ側の道と同じく、切り出しと全体の 2 枚を写真の一覧に書く。写真の一覧の `fixes.<番号>` は、`sample`、`worst` と、描いた赤い枠の数 `frames`(下書きの `photo.frames` が空の直すところは、枠を描かず 0)を持つ。後片付けは、入れた行を消してから、切り出しのブラウザを閉じる。行を消すのが落ちても、ブラウザは閉じる。

```ts
// 点検用の行をテスト用の DB に入れ、直すところごとに、崩れた要素へ赤い枠を重ねた画面写真を撮る。スキル testing-ui-with-worst-case-data が書いたテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONDITIONS, KIT, OUT, PHOTOS_FILE, SKILL, counts, dbOf, insertState, leftover, newMark, read, removeMarked, show } from './worst-case-lib.ts';

test('直すところに赤い枠を重ねて撮る', { session: KIT.session }, async ({ app, browser, services }) => {
  test.skip(!SKILL || !OUT || !existsSync(join(OUT, 'draft.json')) || !existsSync(join(OUT, 'kit-rows.json')), '環境変数 WORST_CASE_SKILL と WORST_CASE_OUT か、点検の一時フォルダの draft.json と kit-rows.json がない(スキルの実行の間だけ実行する)');
  test.setTimeout(3_600_000);
  const req = createRequire(import.meta.url);
  const M = req(join(SKILL, 'scripts', 'measure-breaks.js'));
  const P = req(join(SKILL, 'scripts', 'take-photos.js'));
  const VALUES = read('values.json'), CONFIG = read('measure.json'), DRAFT = read('draft.json'), ROWS = read('kit-rows.json'), NORMAL = { child: ROWS.child.row, parent: ROWS.parent ? ROWS.parent.row : null };
  const svc = dbOf(services);
  await app.open(KIT.screen);
  await leftover(svc);
  const mark = newMark();
  const before = await counts(svc);
  const parentIds: unknown[] = [];
  let current = '';
  let C: any = null;
  let shots: Record<string, { path: string; w: number; h: number }> = {};
  // 切り出す場所が画面の右の外か下の外にあるときは、画面の幅を変えずにスクロールしてから撮り、スクロールした分だけ切り出す場所をずらす。
  // E2E の道具の引数に undefined を入れない。
  const page = {
    evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)),
    screenshot: async (o: any) => {
      const s: number[] = await browser.evaluate((c: any) => { window.scrollTo(Math.max(0, c.x + c.width - window.innerWidth), Math.max(0, c.y + c.height - window.innerHeight)); return [window.scrollX, window.scrollY]; }, o.clip);
      const k = s.join('-');
      const cssW: number = await browser.evaluate(() => window.innerWidth);
      if (!shots[k]) {
        const path: string = await app.screenshot('worst-case-' + k);
        const png = readFileSync(path);
        shots[k] = { path, w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
      }
      const shot = shots[k];
      // 写真の画素の幅を CSS の幅で割った比で、切り出す場所を写真の画素に合わせる。
      const ratio = shot.w / cssW;
      const vw = shot.w / ratio, vh = shot.h / ratio;
      // 切り出す場所は、左上も含めて写真の中に収める。
      const x = Math.min(Math.max(0, o.clip.x - s[0]), vw - 1), y = Math.min(Math.max(0, o.clip.y - s[1]), vh - 1);
      const clip = { x, y, width: Math.max(1, Math.min(o.clip.width, vw - x)), height: Math.max(1, Math.min(o.clip.height, vh - y)) };
      // take-photos.js の shoot は、写真を返す関数として呼び、そろった写真を自分で書く。切り出した写真は、撮った写真の隣に書いて、中身を返す。
      const cut: string = shot.path.replace(/\.png$/, '') + '-cut.png';
      await C.crop(shot.path, cut, clip, ratio);
      return readFileSync(cut);
    },
  };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await removeMarked(svc, mark, parentIds);
      await insertState(svc, NORMAL, VALUES.sets[state], mark, parentIds);
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await show(app, browser, mark, VALUES.sets[state]);
    await M.prepare(page, cond);
    // 画面の高さをページの高さ(2400px まで)に合わせてから枠を重ね、画面の全体を撮り、スキルのツールのフォルダのブラウザで、枠のまわりを切り出す。
    const size: number[] = await browser.evaluate(() => [window.innerWidth, document.documentElement.scrollHeight]);
    await browser.setViewport({ width: size[0], height: Math.min(Math.max(1, size[1]), 2400) });
    shots = {};
    return fn(page);
  };
  try {
    C = await P.cropper(CONFIG.tools);
    // 写真の一覧 out の fixes.<番号> は、sample、worst と、描いた赤い枠の数 frames(下書きの photo.frames が空のときは 0)を持つ。そのまま書く。
    const out = await P.photosWith(CONFIG, DRAFT, visit);
    writeFileSync(join(OUT, PHOTOS_FILE), JSON.stringify(out, null, 2) + '\n');
  } finally {
    // 行を消してから、切り出しのブラウザを閉じる。行を消すのが落ちても、ブラウザは閉じる。
    try {
      await removeMarked(svc, mark, parentIds);
    } finally {
      if (C) await C.close();
    }
    const diff = M.countDiff(before, await counts(svc));
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```

## 実行の方法

実行者は、3 つのテストを、準備の一式の準備情報.json の `テストの実行.commands` と `テストの実行.rules` の形で、次のコマンドで実行する。コマンドは、スクリプトが一時フォルダの `db-run.json` に書き、実行者は、ほかの指定を足さない。コマンドは、準備の一式の `package.json` があるフォルダで実行する。`<スキルのフォルダ>` は SKILL.md があるフォルダ、`<一時フォルダ>` は点検の一時フォルダとする。

- ふだんの 1 行を読むテスト: `WORST_CASE_SKILL="<スキルのフォルダ>" WORST_CASE_OUT="<一時フォルダ>" npm run e2e -- run --config .e2e/worst-case/e2e.config.ts normal-row.e2e.ts`
- 測るテスト: 同じコマンドの最後を `measure.e2e.ts` にする。
- 赤い枠を撮るテスト: 同じコマンドの最後を `photos.e2e.ts` にする。

- 順は、ふだんの 1 行を読むテスト、`values.json` を作る処理、測るテスト、`measure-breaks.js --facts` の下書き、赤い枠を撮るテストとする。
- `.env.local` を読む実行とブラウザの起動は、サンドボックスが止めることが多い。止めたときは、サンドボックスの外で実行し直す。
- 測るテストは `facts.json` を、赤い枠を撮るテストは `photos.json` を、一時フォルダに書く。
