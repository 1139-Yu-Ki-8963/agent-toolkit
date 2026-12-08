# DB に入れる点検のテストの雛形

## テストの準備の一式の見分け方

実行者は、サーバーで値を埋める画面のプロジェクトが、同じ skill の集まりの E2E のテストの準備の skill(setting-up-e2e-testing)が作る一式を、次の 6 つともそろえて持つときだけ、テスト用の DB に点検用の行を入れて点検する道へ進む。1 つでも欠けるときは、中止する。

| 持つもの | 見分け方 |
|---|---|
| 設定のファイル | `e2e.config.ts`。`defineConfig` を呼び、画面を開く設定の一覧 `targets` を持つ |
| テストの道具 | 一式の `package.json` の `devDependencies` が `e2e` と `@e2e-dev/web` を持ち、`node_modules/e2e/package.json` がある |
| 手引き | 節「画面のたどり方」「データの作り方」「テスト用のアカウント」(または、その語を含む名前の節。例: 「画面の一覧とたどり方」「テスト用アカウント」)を持つ文書 |
| ログインの状態を保存する setup | `test.setup` の中で `session.save` を呼ぶテスト |
| データを作る関数 | サービス(`services/` の `defineService`)か、サービスが呼ぶファイル(`prep/` の下)の、テスト用の DB に行を入れる関数 |
| データを消す関数 | 同じ場所の、データを作る関数が入れた行を消す関数 |

- 実行者は、一式を、依頼の文が書くフォルダか、作業フォルダの下の全階層(`node_modules` を除く)から、`e2e.config.ts` の名前で探す。見つかるのが 0 個か 2 個以上のときは、中止する。アプリのコードが、一式のあるフォルダの外にあってもよい。
- 実行者は、対象の画面が、表の行を 1 つの画面に並べて出す画面(一覧、カードの並び)かを、対象のファイルで確かめる。1 件だけを出す画面(入力の画面、詳細の画面)のときは、行を入れる前に中止する。理由は「入れた行のうち、画面に出るのは 1 件だけなので、点検できない」とする。

## 一式に足すもの

実行者は、一式に次の 4 つを足す。一式が既に持つ関数で足りるものは、足さない。

- 拡大 200% の画面を開く設定: `e2e.config.ts` の `targets` に、ふだんの設定と同じ `app` で、`name: 'worst-case-zoom'`、`engine: web({ browser: 'chromium', viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 })` の設定を足す。ふだんの設定は、`targets` から `worst-case-zoom` を除いた設定とし、1 つに決まらないときは、中止する。足したときは、一式の `package.json` の、`run-e2e.mjs run` を呼ぶ scripts のすべてに、`--target <ふだんの設定の名前>` を足す。既に `--target` を持つ scripts には足さない。ふだんのテストを流す scripts(`test:e2e`、`prep:check`)には、点検のテストを外す指定 `--exclude-tag worst-case` がなければ、それも足す。
- データを入れる関数 5 つ(下の表): データを作る関数と同じ場所(`prep/data.ts`)に書く。サービス `worstCase`(`services/worst-case.ts` の `defineService`)が、接続の値を渡して 5 つを yield する。サービスの名前は、雛形が `worstCase` に決める。サービスは、ほかのサービス(例: `db`)の値を受け取れないので、`services/worst-case.ts` は、一式の DB を開くサービス(例: `db`)のファイルにある DB のパスの式を、そのまま写して使う。パスの式が定数でなく環境変数などから作られるときも、同じ式を写す。
- サービス `worstCase` の登録: `e2e.config.ts` の先頭の `import` の並びに `import { worstCase } from './services/worst-case.ts';` の 1 行を足し、`defineConfig` の `services` の最後に `worstCase` を足す(例: `services: { db, worstCase }`)。`services` は、書いた順に立つので、DB のサービスの後ろに置く。
- 連番の桁の定数 `SEQ_DIGITS`(`prep/data.ts`): 入れる表に一意の列があるときだけ書く。値は `min(6, 一意の列の長さ − 9)` とし、列に長さの上限がないときは 6 とする。3 より小さいときは、1,000 行の連番が入らないので、中止する。入れる表のどれにも一意の列がないときは、`SEQ_DIGITS` を書かず、目印は頭 `WC` と乱数の 6 桁の 16 進だけとする。

| 関数 | 中身 |
|---|---|
| `worstCaseMark()` | 目印を返す。目印は、頭 `WC` と乱数の 6 桁の 16 進をつないだ文字列とする。頭の `WC` は、雛形が決め、実行者は変えない |
| `countLeftoverWorstCaseRows()` | 目印を持つ列が `WC` で始まる行の数を、行を入れる表のすべてについて足して返す。点検の前に 1 行でもあれば、テストは止まる |
| `insertWorstCaseRows(rows, mark)` | 点検用の行を、アプリの入力の検査を通さずに、テスト用の DB へ直接 1 行ずつ入れ、`{ inserted, rejected: [{ index, reason }] }` を返す |
| `removeWorstCaseRows(mark)` | 目印を持つ行を、子から親の順に消し、消した行の数を返す |
| `countWorstCaseTables()` | 行を入れる表ごとの件数を、`{ <表の名前>: <件数> }` で返す |

- `insertWorstCaseRows` は、DB へのつなぎを 1 回だけ開き、1,000 行でも行ごとにつなぎ直さない。行ごとに DB の誤りを捕まえるときは、行ごとに確定(コミット)させ、全体を 1 つのトランザクションに包まない。入らない行は止まらずに、行の番号と DB の理由の文を `rejected` に入れる。画面が描く値が、結合した親の表にあるときは、親の行と子の行を、親から順に入れる。一意の列がある表では、一意の列に、行ごとに、`<目印>-<連番を SEQ_DIGITS 桁に 0 で埋めた数>` を入れる。一意の列がない表では、目印だけを入れ、連番を付けない。行の 1 つの列に目印を入れる。
- 5 つの関数の引数と戻り値は、値なし(`undefined`)を持たない。値がないものは `null` か、キーごと持たない形にする。
- ID を DB の採番から取る表に入れるときは、ユーザー確認(DB に入れてよいか)の前に、行を入れない読むだけの問い合わせで、採番の次の値から、入れる行の数の範囲の ID が、表に既にある ID とぶつからないかを確かめる。入れる行の数は、すべての状態で入れる行の合計に、設定の数 2 をかけた数とする。ぶつからないときは、確認の文面に「採番が、入れた行の数だけ進む」と書く。ぶつかるときは、採番を使わず、表の最大の ID の次から振り、確認の文面の採番の行には「採番が、振った最大の ID まで進むことがある」と書く。確認の文面は、この確かめの結果に合わせて書く。

## 実行者が書く所

実行者が書くのは、次の 5 つだけとする。ほかのすべては、雛形が決める。

- `SESSION`: setup が `session.save` で保存した名前。
- `PAGE`: `app.open` に渡す画面のパス(値の例: `/members`)。
- データを入れる関数 5 つと、入れる表に一意の列があるときの `SEQ_DIGITS`(上の表)。
- `search(browser, mark)`: 画面を開いたあとに、目印 `mark` の行だけに絞り込む操作(検索の欄に目印を入れて検索する、など)。待ちは、この関数に書かない。絞り込めたときは `true`、絞り込めないときは `false` を返す。中身は 1 つに決まっている。画面の操作は `browser.evaluate` の中で行い、対象のファイル(サーバーのコード)にある検索欄の要素に `mark` を入れ、送る操作(フォームの `requestSubmit()` か、ボタンの `click()`)を行う。要素は、対象のファイルにある id、なければ name、なければ label の文字で探す。`browser.evaluate` の引数と戻り値に `undefined` を入れない(上の 5 つの関数の決まりと同じ)。手引きの `screen.getByLabel` のような操作は使わない。
- 一式の `package.json` と `e2e.config.ts` への、上に書いた足し方(`e2e.config.ts` へのサービス `worstCase` の登録を含む)。

スキルのフォルダと一時フォルダのパスは、環境変数 `WORST_CASE_SKILL` と `WORST_CASE_OUT` から読むので、雛形にパスを書かない。どちらかがないときは、テストを `test.skip` にする。

行が出るまでの待ちは、雛形の `waitRows`(コードブロックの「書き換えない」所)が行う。`search` を呼んだあと、300 ミリ秒ごとに画面の文字を読み、点検する状態の行の値の文字のどれかが出るまで見る。0 行の状態は、画面の文字が 3 回続けて変わらなくなるまで見る。15 秒で出なければ、待たずにそのまま測る。画面の部品が出すイベントでは待たない。

## 測るテストの雛形

実行者は、次のコードブロックの全文を、一式のテストのフォルダに `<部品の名前>.worst-case.measure.e2e.ts` の名前で書く。実行者は、「【書き換える】」の印を付けた所(`PAGE`、`SESSION`、`search`)だけを、対象のプロジェクトの値と操作に書き換え、ほかの行を変えない。テストは、`<ふだんの設定>` と `worst-case-zoom` の 2 つの設定で流れ、データの状態ごとに、前の状態の行を消してから、その状態の行を入れ、その設定の条件で画面を測り、最後に入れた行を消し、表ごとの件数が入れる前と同じかを確かめる。流す前に、頭が `WC` の行があれば、テストは行を入れずに止まる。

```ts
// 点検用の行をテスト用の DB に入れ、6 つの条件と 6 つのデータの状態で、画面の要素ごとの数を測る。スキル testing-ui-with-worst-case-data が足したテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL = process.env.WORST_CASE_SKILL ?? '';
const OUT = process.env.WORST_CASE_OUT ?? '';
const PAGE = '<画面のパス>'; // 【書き換える】app.open に渡す画面のパス(値の例: /members)
const SESSION = '<ログインの状態の名前>'; // 【書き換える】setup が session.save で保存した名前
const SERVICE = 'worstCase';

// 【書き換える】画面を開いたあとに、目印 mark の行だけに絞り込む操作(検索の欄に目印を入れて検索する、など)。どの状態でも同じに行う。待ちは書かない(waitRows が待つ)。絞り込めないときは false を返す。
async function search(browser: any, mark: string): Promise<boolean> {
  return false;
}

// ここから下は書き換えない。
const read = (name: string) => JSON.parse(readFileSync(join(OUT, name), 'utf8'));
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

// search のあと、300 ミリ秒ごとに画面の文字を読む。行がある状態は、行の値の文字のどれかが出るまで、0 行の状態は、文字が 3 回続けて変わらなくなるまで見る。15 秒で出なければ、そのまま返す。
async function waitRows(browser: any, rows: Record<string, unknown>[]): Promise<void> {
  const needles = rows.slice(0, 20).flatMap((r) => Object.values(r)).filter((v): v is string => typeof v === 'string' && v.length > 0);
  const end = Date.now() + 15_000;
  let last: string | null = null, same = 0;
  while (Date.now() < end) {
    const text: string = await browser.evaluate(() => document.body.innerText);
    if (rows.length > 0) { if (needles.some((n) => text.includes(n))) return; }
    else { same = text === last ? same + 1 : 1; last = text; if (same >= 3) return; }
    await sleep(300);
  }
}

test('点検用の行を入れて画面を測る', { session: SESSION, tags: ['worst-case'] }, async ({ app, browser, services }) => {
  test.skip(!SKILL || !OUT || !existsSync(join(OUT, 'measure.json')), '環境変数 WORST_CASE_SKILL と WORST_CASE_OUT か、点検の一時フォルダがない(スキルの実行の間だけ流す)');
  test.setTimeout(3_600_000);
  const M = createRequire(import.meta.url)(join(SKILL, 'scripts', 'measure-breaks.js'));
  const VALUES = read('values.json'), CONFIG = read('measure.json');
  const svc = (services as any)[SERVICE];
  await app.open(PAGE);
  const zoom = (await browser.evaluate(() => window.devicePixelRatio)) === 2;
  const only = zoom ? ['zoom'] : ['normal', 'narrow', 'wide', 'text', 'dark'];
  const left: number = await svc.countLeftoverWorstCaseRows();
  if (left > 0) throw new Error('頭が WC の行が ' + left + ' 行残っている。消してから流し直す');
  const mark: string = await svc.worstCaseMark();
  const before = await svc.countWorstCaseTables();
  const rejected: unknown[] = [];
  let current = '', narrowed = true;
  await browser.addInitScript(() => {
    (window as any).__worstCaseErrors = [];
    addEventListener('error', e => (window as any).__worstCaseErrors.push(String(e.message)));
    addEventListener('unhandledrejection', e => (window as any).__worstCaseErrors.push(String(e.reason)));
  });
  // E2E の道具の引数に undefined を入れない。
  const page = { evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)) };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await svc.removeWorstCaseRows(mark);
      const r = await svc.insertWorstCaseRows(JSON.parse(JSON.stringify(VALUES.sets[state])), mark);
      for (const x of r.rejected) rejected.push(...M.rejectedFor(VALUES, state, x.index, x.reason));
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    if (cond !== 'zoom') await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await app.open(PAGE);
    if (!(await search(browser, mark))) narrowed = false;
    await waitRows(browser, VALUES.sets[state]);
    await M.prepare(page, cond);
    return fn(page, await browser.evaluate(() => (window as any).__worstCaseErrors || []));
  };
  try {
    const runs = await M.measureWith(CONFIG, visit, { conditions: only, rows: M.rowStrings(VALUES), rejected });
    if (!narrowed && Object.values(before as Record<string, number>).some(n => n > 0)) for (const st of ['empty', 'one']) rejected.push(...M.rejectedFor(VALUES, st, 0, 'テスト用の DB の表にほかの行があり、目印の行だけに絞り込めない'));
    writeFileSync(join(OUT, 'facts-' + (zoom ? 'zoom' : 'web') + '.json'), JSON.stringify({ runs, rejected, db: true }) + '\n');
  } finally {
    await svc.removeWorstCaseRows(mark);
    const diff = M.countDiff(before, await svc.countWorstCaseTables());
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```

## 赤い枠を撮るテストの雛形

実行者は、次のコードブロックの全文を、一式のテストのフォルダに `<部品の名前>.worst-case.photos.e2e.ts` の名前で書く。「【書き換える】」の印を付けた所は、測るテストと同じ値と操作にする。テストは、レポートの下書き `draft.json` の直すところごとに、その状態の行を入れ、測った条件のまま赤い枠を重ねて撮り、最後に入れた行を消し、件数を確かめる。画面写真は、画面の幅を変えずに高さだけをページの高さ(2400px まで)に合わせ、赤い枠を重ねてから、e2e の `app.screenshot` で画面の全体を撮り(切り出す場所が画面の右の外か下の外にあるときは、幅を変えずにスクロールしてから撮り)、スキルのツールのフォルダのブラウザで枠のまわりを切り出す。切り出す場所は、写真の画素の幅を CSS の幅(`window.innerWidth`)で割った比で合わせ、画面の倍率の値は使わない。切り出す場所は、左上も含めて写真の中に収める。ブラウザ側の道と同じく、切り出しと全体の 2 枚を写真の一覧に書く。写真の一覧の `fixes.<番号>` は、`sample`、`worst` と、描いた赤い枠の数 `frames`(下書きの `photo.frames` が空の直すところは、枠を描かず 0)を持つ。後片付けは、入れた行を消してから、切り出しのブラウザを閉じる。行を消すのが落ちても、ブラウザは閉じる。

```ts
// 点検用の行をテスト用の DB に入れ、直すところごとに、崩れた要素へ赤い枠を重ねた画面写真を撮る。スキル testing-ui-with-worst-case-data が足したテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL = process.env.WORST_CASE_SKILL ?? '';
const OUT = process.env.WORST_CASE_OUT ?? '';
const PAGE = '<画面のパス>'; // 【書き換える】
const SESSION = '<ログインの状態の名前>'; // 【書き換える】
const SERVICE = 'worstCase';

// 【書き換える】測るテストと同じ、目印の行だけに絞り込む操作。待ちは書かない。
async function search(browser: any, mark: string): Promise<boolean> {
  return false;
}

// ここから下は書き換えない。
const read = (name: string) => JSON.parse(readFileSync(join(OUT, name), 'utf8'));
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

// search のあと、300 ミリ秒ごとに画面の文字を読む。行がある状態は、行の値の文字のどれかが出るまで、0 行の状態は、文字が 3 回続けて変わらなくなるまで見る。15 秒で出なければ、そのまま返す。
async function waitRows(browser: any, rows: Record<string, unknown>[]): Promise<void> {
  const needles = rows.slice(0, 20).flatMap((r) => Object.values(r)).filter((v): v is string => typeof v === 'string' && v.length > 0);
  const end = Date.now() + 15_000;
  let last: string | null = null, same = 0;
  while (Date.now() < end) {
    const text: string = await browser.evaluate(() => document.body.innerText);
    if (rows.length > 0) { if (needles.some((n) => text.includes(n))) return; }
    else { same = text === last ? same + 1 : 1; last = text; if (same >= 3) return; }
    await sleep(300);
  }
}

test('直すところに赤い枠を重ねて撮る', { session: SESSION, tags: ['worst-case'] }, async ({ app, browser, services }) => {
  test.skip(!SKILL || !OUT || !existsSync(join(OUT, 'draft.json')), '環境変数 WORST_CASE_SKILL と WORST_CASE_OUT か、点検の一時フォルダがない(スキルの実行の間だけ流す)');
  test.setTimeout(3_600_000);
  const req = createRequire(import.meta.url);
  const M = req(join(SKILL, 'scripts', 'measure-breaks.js'));
  const P = req(join(SKILL, 'scripts', 'take-photos.js'));
  const VALUES = read('values.json'), CONFIG = read('measure.json'), DRAFT = read('draft.json');
  const svc = (services as any)[SERVICE];
  await app.open(PAGE);
  const zoom = (await browser.evaluate(() => window.devicePixelRatio)) === 2;
  const only = zoom ? ['zoom'] : ['normal', 'narrow', 'wide', 'text', 'dark'];
  const left: number = await svc.countLeftoverWorstCaseRows();
  if (left > 0) throw new Error('頭が WC の行が ' + left + ' 行残っている。消してから流し直す');
  const mark: string = await svc.worstCaseMark();
  const before = await svc.countWorstCaseTables();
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
      await C.crop(shot.path, o.path, clip, ratio);
    },
  };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await svc.removeWorstCaseRows(mark);
      await svc.insertWorstCaseRows(JSON.parse(JSON.stringify(VALUES.sets[state])), mark);
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    if (cond !== 'zoom') await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await app.open(PAGE);
    await search(browser, mark);
    await waitRows(browser, VALUES.sets[state]);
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
    const out = await P.photosWith(CONFIG, DRAFT, visit, only);
    writeFileSync(join(OUT, 'photos-' + (zoom ? 'zoom' : 'web') + '.json'), JSON.stringify(out, null, 2) + '\n');
  } finally {
    // 行を消してから、切り出しのブラウザを閉じる。行を消すのが落ちても、ブラウザは閉じる。
    try {
      await svc.removeWorstCaseRows(mark);
    } finally {
      if (C) await C.close();
    }
    const diff = M.countDiff(before, await svc.countWorstCaseTables());
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```

## 流し方

実行者は、2 つのテストを、一式の手引きの流し方で、次の 4 つのコマンドで流す。コマンドは、雛形が決めた形とし、実行者は、ほかの指定を足さない。`<ふだんの設定の名前>` は、`e2e.config.ts` の `targets` から `worst-case-zoom` を除いた設定の名前とする。コマンドは、`e2e.config.ts` があるフォルダで流す。

- 測るテストを、ふだんの設定で流す: `WORST_CASE_SKILL="<SKILL.md があるフォルダ>" WORST_CASE_OUT="<一時フォルダ>" node tools/run-e2e.mjs run tests/<部品の名前>.worst-case.measure.e2e.ts --target <ふだんの設定の名前> --output results/worst-case-measure-<ふだんの設定の名前>`
- 測るテストを、拡大の設定で流す: 同じコマンドの `--target` を `worst-case-zoom` に、`--output` を `results/worst-case-measure-worst-case-zoom` にする。
- 赤い枠を撮るテストを、ふだんの設定で流す: `WORST_CASE_SKILL="<SKILL.md があるフォルダ>" WORST_CASE_OUT="<一時フォルダ>" node tools/run-e2e.mjs run tests/<部品の名前>.worst-case.photos.e2e.ts --target <ふだんの設定の名前> --output results/worst-case-photos-<ふだんの設定の名前>`
- 赤い枠を撮るテストを、拡大の設定で流す: 同じコマンドの `--target` を `worst-case-zoom` に、`--output` を `results/worst-case-photos-worst-case-zoom` にする。

- 測るテストの 2 つのあとに `node "<SKILL.md があるフォルダ>/scripts/measure-breaks.js" --facts "<一時フォルダ>/measure.json"` で、2 つの設定の `facts-web.json` と `facts-zoom.json` をまとめて下書きを書く。赤い枠を撮るテストは、この下書きのあとに流す。
- 赤い枠を撮るテストの 2 つのあとに `node "<SKILL.md があるフォルダ>/scripts/take-photos.js" --merge "<一時フォルダ>/measure.json"` で、`photos-web.json` と `photos-zoom.json` を `photos.json` にまとめる。
- `.env.local` を読む流しとブラウザの起動は、サンドボックスが止めることが多い。止めたときは、サンドボックスの外で流し直す。
