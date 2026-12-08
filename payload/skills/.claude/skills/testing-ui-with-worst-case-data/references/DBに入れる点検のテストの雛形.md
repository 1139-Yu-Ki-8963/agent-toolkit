# DB に入れる点検のテストの雛形

## テストの準備の一式の見分け方

実行者は、サーバーで値を埋める画面のプロジェクトが、同じ skill の集まりの E2E のテストの準備の skill(setting-up-e2e-testing)が作る一式を、次の 6 つともそろえて持つときだけ、テスト用の DB に点検用の行を入れて点検する道へ進む。1 つでも欠けるときは、中止する。

| 持つもの | 見分け方 |
|---|---|
| 設定のファイル | `e2e.config.ts`。`defineConfig` を呼び、画面を開く設定の一覧 `targets` を持つ |
| テストの道具 | 一式の `package.json` の `devDependencies` が `e2e` と `@e2e-dev/web` を持ち、`node_modules/e2e/package.json` がある |
| 手引き | 節「画面のたどり方」「データの作り方」「テスト用のアカウント」を持つ文書 |
| ログインの状態を保存する setup | `test.setup` の中で `session.save` を呼ぶテスト |
| データを作る関数 | サービス(`services/` の `defineService`)か、サービスが呼ぶファイル(`prep/` の下)の、テスト用の DB に行を入れる関数 |
| データを消す関数 | 同じ場所の、データを作る関数が入れた行を消す関数 |

- 実行者は、一式を、依頼の文が書くフォルダか、作業フォルダの下の全階層から、`e2e.config.ts` の名前で探す。アプリのコードが、一式のあるフォルダの外にあってもよい。
- 実行者は、対象の画面が、表の行を 1 つの画面に並べて出す画面(一覧、カードの並び)かを、対象のファイルで確かめる。1 件だけを出す画面(入力の画面、詳細の画面)のときは、行を入れる前に中止する。理由は「入れた行のうち、画面に出るのは 1 件だけなので、点検できない」とする。

## 一式に足すもの

実行者は、一式に次の 4 つを足す。一式が既に持つ関数で足りるものは、足さない。

- 拡大 200% の画面を開く設定: `e2e.config.ts` の `targets` に、ふだんの設定(`name: 'web'`)と同じ `app` で、`name: 'worst-case-zoom'`、`engine: web({ browser: 'chromium', viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 })` の設定を足す。足したときは、一式の `package.json` の、ふだんのテストを流す scripts(`test:e2e`、`prep:check`)の `run` のあとに、元の設定だけで流す指定 `--target web` を足す。
- 点検の前の目印を返す関数 `worstCaseMark()`: `WCK-` と乱数の 6 桁の 16 進をつないだ文字列を返す。目印の頭の文字は、一式がふだんのテストで使う目印(`E2E-`)と変える。
- 行を入れる関数 `insertWorstCaseRows(rows, mark)`: 点検用の行を、アプリの入力の検査を通さずに、テスト用の DB へ直接 1 行ずつ入れ、`{ inserted, rejected: [{ index, reason }] }` を返す。入らない行は止まらずに、行の番号と DB の理由の文を `rejected` に入れる。画面が描く値が、結合した親の表にあるときは、親の行と子の行を、親から順に入れる。一意の列には、行ごとに、`<目印>-<連番>` を入れる。行の 1 つの列に目印を入れる。
- 目印よりあとの行を消す関数 `removeWorstCaseRows(mark)`: 目印を持つ行を、子から親の順に消し、消した行の数を返す。
- 入れる表ごとの件数を返す関数 `countWorstCaseTables()`: 行を入れる表ごとの件数を、`{ <表の名前>: <件数> }` で返す。

4 つの関数は、データを作る関数と同じ場所(`prep/data.ts`)に書き、サービスが、接続の値を渡して yield する。ID を DB の採番から取る表に入れるときは、行を入れる前の確認の文面に、「採番が、入れた行の数だけ進む」と書く。

## 測るテストの雛形

実行者は、次のコードブロックの全文を、一式のテストのフォルダに `<部品の名前>.worst-case.measure.e2e.ts` の名前で書く。実行者は、「【書き換える】」の印を付けた所(`SKILL`、`OUT`、`PAGE`、`SESSION`、`SERVICE`、`narrow`)だけを、対象のプロジェクトの値と操作に書き換え、ほかの行を変えない。テストは、`web` と `worst-case-zoom` の 2 つの設定で流れ、データの状態ごとに、前の状態の行を消してから、その状態の行を入れ、その設定の条件で画面を測り、最後に入れた行を消し、表ごとの件数が入れる前と同じかを確かめる。

```ts
// 点検用の行をテスト用の DB に入れ、6 つの条件と 6 つのデータの状態で、画面の要素ごとの数を測る。スキル testing-ui-with-worst-case-data が足したテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL = '<SKILL.md があるフォルダ>'; // 【書き換える】スキルのフォルダの絶対パス
const OUT = '<崩れのレポートの一時フォルダのパス>'; // 【書き換える】一時フォルダの絶対パス
const PAGE = '<画面のパス>'; // 【書き換える】app.open に渡す画面のパス(値の例: /members)
const SESSION = '<ログインの状態の名前>'; // 【書き換える】setup が session.save で保存した名前
const SERVICE = '<サービスの名前>'; // 【書き換える】4 つの関数を yield するサービスの名前

const M = createRequire(import.meta.url)(join(SKILL, 'scripts', 'measure-breaks.js'));
const VALUES = JSON.parse(readFileSync(join(OUT, 'values.json'), 'utf8'));
const CONFIG = JSON.parse(readFileSync(join(OUT, 'measure.json'), 'utf8'));

// 【書き換える】画面を開いたあとに、目印 mark の行だけに絞り込む操作(検索の欄に目印を入れる、など)。絞り込めないときは false を返す。
async function narrow(screen: any, mark: string): Promise<boolean> {
  return false;
}

test('点検用の行を入れて画面を測る', { session: SESSION, tags: ['worst-case'] }, async ({ app, browser, screen, services }) => {
  test.setTimeout(3_600_000);
  const svc = (services as any)[SERVICE];
  const zoom = (await browser.evaluate(() => window.devicePixelRatio)) === 2;
  const only = zoom ? ['zoom'] : ['normal', 'narrow', 'wide', 'text', 'dark'];
  const mark: string = await svc.worstCaseMark();
  const before = await svc.countWorstCaseTables();
  const rejected: unknown[] = [];
  let current = '', narrowed = true;
  await browser.addInitScript(() => {
    (window as any).__worstCaseErrors = [];
    addEventListener('error', e => (window as any).__worstCaseErrors.push(String(e.message)));
    addEventListener('unhandledrejection', e => (window as any).__worstCaseErrors.push(String(e.reason)));
  });
  const page = { evaluate: (fn: any, arg?: any) => browser.evaluate(fn, arg) };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await svc.removeWorstCaseRows(mark);
      const r = await svc.insertWorstCaseRows(state === 'sample' ? [] : VALUES.sets[state], mark);
      for (const x of r.rejected) rejected.push(...M.rejectedFor(VALUES, state, x.index, x.reason));
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    if (cond !== 'zoom') await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await app.open(PAGE);
    if (state !== 'sample' && !(await narrow(screen, mark))) narrowed = false;
    await M.prepare(page, cond);
    return fn(page, await browser.evaluate(() => (window as any).__worstCaseErrors || []));
  };
  try {
    const runs = await M.measureWith(CONFIG, visit, VALUES, only);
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

実行者は、次のコードブロックの全文を、一式のテストのフォルダに `<部品の名前>.worst-case.photos.e2e.ts` の名前で書く。「【書き換える】」の印を付けた所は、測るテストと同じ値と操作にする。テストは、レポートの下書き `draft.json` の直すところごとに、その状態の行を入れ、測った条件のまま赤い枠を重ねて撮り、最後に入れた行を消し、件数を確かめる。画面写真は、e2e の `app.screenshot` で、画面に見えている範囲を撮る。そのため、DB に入れる道の写真は、切り出しも全体も、画面の幅と高さの 1 枚になる。

```ts
// 点検用の行をテスト用の DB に入れ、直すところごとに、崩れた要素へ赤い枠を重ねた画面写真を撮る。スキル testing-ui-with-worst-case-data が足したテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL = '<SKILL.md があるフォルダ>'; // 【書き換える】
const OUT = '<崩れのレポートの一時フォルダのパス>'; // 【書き換える】
const PAGE = '<画面のパス>'; // 【書き換える】
const SESSION = '<ログインの状態の名前>'; // 【書き換える】
const SERVICE = '<サービスの名前>'; // 【書き換える】

const req = createRequire(import.meta.url);
const M = req(join(SKILL, 'scripts', 'measure-breaks.js'));
const P = req(join(SKILL, 'scripts', 'take-photos.js'));
const VALUES = JSON.parse(readFileSync(join(OUT, 'values.json'), 'utf8'));
const CONFIG = JSON.parse(readFileSync(join(OUT, 'measure.json'), 'utf8'));
const DRAFT = JSON.parse(readFileSync(join(OUT, 'draft.json'), 'utf8'));

// 【書き換える】測るテストと同じ、目印の行だけに絞り込む操作。
async function narrow(screen: any, mark: string): Promise<boolean> {
  return false;
}

test('直すところに赤い枠を重ねて撮る', { session: SESSION, tags: ['worst-case'] }, async ({ app, browser, screen, services }) => {
  test.setTimeout(3_600_000);
  const svc = (services as any)[SERVICE];
  const zoom = (await browser.evaluate(() => window.devicePixelRatio)) === 2;
  const only = zoom ? ['zoom'] : ['normal', 'narrow', 'wide', 'text', 'dark'];
  const mark: string = await svc.worstCaseMark();
  const before = await svc.countWorstCaseTables();
  let current = '';
  // app.screenshot は画面に見えている範囲を撮るので、切り出す範囲の上の端まで送ってから撮る。
  const page = {
    evaluate: (fn: any, arg?: any) => browser.evaluate(fn, arg),
    screenshot: async (o: any) => { await browser.evaluate((y: number) => scrollTo(0, y), o.clip.y); copyFileSync(await app.screenshot('worst-case'), o.path); },
  };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await svc.removeWorstCaseRows(mark);
      await svc.insertWorstCaseRows(state === 'sample' ? [] : VALUES.sets[state], mark);
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    if (cond !== 'zoom') await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await app.open(PAGE);
    if (state !== 'sample') await narrow(screen, mark);
    await M.prepare(page, cond);
    return fn(page);
  };
  try {
    const out = await P.photosWith(CONFIG, DRAFT, visit, only);
    writeFileSync(join(OUT, 'photos-' + (zoom ? 'zoom' : 'web') + '.json'), JSON.stringify(out, null, 2) + '\n');
  } finally {
    await svc.removeWorstCaseRows(mark);
    const diff = M.countDiff(before, await svc.countWorstCaseTables());
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```

## 流し方

- 実行者は、2 つのテストを、一式の手引きの流し方で、`node tools/run-e2e.mjs run tests/<部品の名前>.worst-case.measure.e2e.ts --output results/worst-case` の形で流す。`--target` を付けず、`web` と `worst-case-zoom` の両方で流す。
- 測るテストのあとに `node "<SKILL.md があるフォルダ>/scripts/measure-breaks.js" --facts "<一時フォルダ>/measure.json"` で、2 つの設定の `facts-web.json` と `facts-zoom.json` をまとめて下書きを書く。
- 赤い枠を撮るテストのあとに `node "<SKILL.md があるフォルダ>/scripts/take-photos.js" --merge "<一時フォルダ>/measure.json"` で、`photos-web.json` と `photos-zoom.json` を `photos.json` にまとめる。
- `.env.local` を読む流しとブラウザの起動は、サンドボックスが止めることが多い。止めたときは、サンドボックスの外で流し直す。
