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

- 実行者は、一式を、依頼の文が書くフォルダか、作業フォルダの下の全階層から、`e2e.config.ts` の名前で探す。アプリのコードが、一式のあるフォルダの外にあってもよい。
- 実行者は、対象の画面が、表の行を 1 つの画面に並べて出す画面(一覧、カードの並び)かを、対象のファイルで確かめる。1 件だけを出す画面(入力の画面、詳細の画面)のときは、行を入れる前に中止する。理由は「入れた行のうち、画面に出るのは 1 件だけなので、点検できない」とする。

## 一式に足すもの

実行者は、一式に次の 4 つを足す。一式が既に持つ関数で足りるものは、足さない。

- 拡大 200% の画面を開く設定: `e2e.config.ts` の `targets` に、ふだんの設定(`name: 'web'`)と同じ `app` で、`name: 'worst-case-zoom'`、`engine: web({ browser: 'chromium', viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 })` の設定を足す。足したときは、一式の `package.json` の、ふだんのテストを流す scripts(`test:e2e`、`prep:check`)の `run` のあとに、元の設定だけで流す指定 `--target web` と、点検のテストを外す指定 `--exclude-tag worst-case` を足す。点検のテストは、スキルの実行の間だけ流し、一時フォルダがないときは飛ばす。
- 点検の前の目印を返す関数 `worstCaseMark()`: `WCK-` と乱数の 6 桁の 16 進をつないだ文字列を返す。目印の頭の文字は、一式がふだんのテストで使う目印(`E2E-`)と変える。
- 行を入れる関数 `insertWorstCaseRows(rows, mark)`: 点検用の行を、アプリの入力の検査を通さずに、テスト用の DB へ直接 1 行ずつ入れ、`{ inserted, rejected: [{ index, reason }] }` を返す。DB へのつなぎは 1 回だけ開き、1,000 行でも行ごとにつなぎ直さない。行ごとに誤りを捕まえ、入らない行は止まらずに、行の番号と DB の理由の文を `rejected` に入れる。画面が描く値が、結合した親の表にあるときは、親の行と子の行を、親から順に入れる。一意の列には、行ごとに、`<目印>-<連番>` を入れる。行の 1 つの列に目印を入れる。
- 目印よりあとの行を消す関数 `removeWorstCaseRows(mark)`: 目印を持つ行を、子から親の順に消し、消した行の数を返す。
- 入れる表ごとの件数を返す関数 `countWorstCaseTables()`: 行を入れる表ごとの件数を、`{ <表の名前>: <件数> }` で返す。

4 つの関数は、データを作る関数と同じ場所(`prep/data.ts`)に書き、サービスが、接続の値を渡して yield する。ID を DB の採番から取る表に入れるときは、入れる前に、採番の次の値から、入れる行の数の範囲の ID が、表に既にある ID とぶつからないかを確かめる。ぶつからないときは、行を入れる前の確認の文面に「採番が、入れた行の数だけ進む」と書く。ぶつかるときは、採番を使わず、表の最大の ID の次から振り、確認の文面の採番の行には「採番が、振った最大の ID まで進むことがある」と書く。

`narrow` は、画面を開いたあとに行が出るまでの操作(検索の欄に目印を入れて検索する、など)を、どの状態でも同じに行う。操作のあとの待ちは、画面の状態(読み込み中の表示が消える、ボタンが押せるようになる、通信が終わる)で待ち、画面の部品が出すイベントでは待たない。

## 測るテストの雛形

実行者は、次のコードブロックの全文を、一式のテストのフォルダに `<部品の名前>.worst-case.measure.e2e.ts` の名前で書く。実行者は、「【書き換える】」の印を付けた所(`SKILL`、`OUT`、`PAGE`、`SESSION`、`SERVICE`、`narrow`)だけを、対象のプロジェクトの値と操作に書き換え、ほかの行を変えない。テストは、`web` と `worst-case-zoom` の 2 つの設定で流れ、データの状態ごとに、前の状態の行を消してから、その状態の行を入れ、その設定の条件で画面を測り、最後に入れた行を消し、表ごとの件数が入れる前と同じかを確かめる。

```ts
// 点検用の行をテスト用の DB に入れ、6 つの条件と 6 つのデータの状態で、画面の要素ごとの数を測る。スキル testing-ui-with-worst-case-data が足したテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL = '<SKILL.md があるフォルダ>'; // 【書き換える】スキルのフォルダの絶対パス
const OUT = '<崩れのレポートの一時フォルダのパス>'; // 【書き換える】一時フォルダの絶対パス
const PAGE = '<画面のパス>'; // 【書き換える】app.open に渡す画面のパス(値の例: /members)
const SESSION = '<ログインの状態の名前>'; // 【書き換える】setup が session.save で保存した名前
const SERVICE = '<サービスの名前>'; // 【書き換える】4 つの関数を yield するサービスの名前

const M = createRequire(import.meta.url)(join(SKILL, 'scripts', 'measure-breaks.js'));
const read = (name: string) => JSON.parse(readFileSync(join(OUT, name), 'utf8'));

// 【書き換える】画面を開いたあとに、目印 mark の行だけに絞り込んで行を出す操作(検索の欄に目印を入れて検索する、など)。どの状態でも同じに行う。通信が終わるのを待つときは browser を使う。待ちは画面の状態(読み込み中の表示が消える、ボタンが押せるようになる、通信が終わる)で待つ。絞り込めないときは false を返す。
async function narrow(screen: any, browser: any, mark: string): Promise<boolean> {
  return false;
}

test('点検用の行を入れて画面を測る', { session: SESSION, tags: ['worst-case'] }, async ({ app, browser, screen, services }) => {
  test.skip(!existsSync(join(OUT, 'measure.json')), '点検の一時フォルダがない(スキルの実行の間だけ流す)');
  test.setTimeout(3_600_000);
  const VALUES = read('values.json'), CONFIG = read('measure.json');
  const svc = (services as any)[SERVICE];
  await app.open(PAGE);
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
  const page = { evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)) };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await svc.removeWorstCaseRows(mark);
      const r = await svc.insertWorstCaseRows(VALUES.sets[state], mark);
      for (const x of r.rejected) rejected.push(...M.rejectedFor(VALUES, state, x.index, x.reason));
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    if (cond !== 'zoom') await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await app.open(PAGE);
    if (!(await narrow(screen, browser, mark))) narrowed = false;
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

実行者は、次のコードブロックの全文を、一式のテストのフォルダに `<部品の名前>.worst-case.photos.e2e.ts` の名前で書く。「【書き換える】」の印を付けた所は、測るテストと同じ値と操作にする。テストは、レポートの下書き `draft.json` の直すところごとに、その状態の行を入れ、測った条件のまま赤い枠を重ねて撮り、最後に入れた行を消し、件数を確かめる。画面写真は、画面の幅を変えずに高さだけをページの高さ(2400px まで)に合わせ、赤い枠を重ねてから、e2e の `app.screenshot` で画面の全体を撮り(切り出す場所が画面の右の外か下の外にあるときは、幅を変えずにスクロールしてから撮り)、スキルのツールのフォルダのブラウザで枠のまわりを切り出す。画素の倍率 2 の設定では、写真の画素と CSS の px の比で切り出す場所を合わせる。ブラウザ側の道と同じく、切り出しと全体の 2 枚を写真の一覧に書く。

```ts
// 点検用の行をテスト用の DB に入れ、直すところごとに、崩れた要素へ赤い枠を重ねた画面写真を撮る。スキル testing-ui-with-worst-case-data が足したテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL = '<SKILL.md があるフォルダ>'; // 【書き換える】
const OUT = '<崩れのレポートの一時フォルダのパス>'; // 【書き換える】
const PAGE = '<画面のパス>'; // 【書き換える】
const SESSION = '<ログインの状態の名前>'; // 【書き換える】
const SERVICE = '<サービスの名前>'; // 【書き換える】

const req = createRequire(import.meta.url);
const M = req(join(SKILL, 'scripts', 'measure-breaks.js'));
const P = req(join(SKILL, 'scripts', 'take-photos.js'));
const read = (name: string) => JSON.parse(readFileSync(join(OUT, name), 'utf8'));

// 【書き換える】測るテストと同じ、目印の行だけに絞り込んで行を出す操作。
async function narrow(screen: any, browser: any, mark: string): Promise<boolean> {
  return false;
}

test('直すところに赤い枠を重ねて撮る', { session: SESSION, tags: ['worst-case'] }, async ({ app, browser, screen, services }) => {
  test.skip(!existsSync(join(OUT, 'draft.json')), '点検の一時フォルダがない(スキルの実行の間だけ流す)');
  test.setTimeout(3_600_000);
  const VALUES = read('values.json'), CONFIG = read('measure.json'), DRAFT = read('draft.json');
  const svc = (services as any)[SERVICE];
  await app.open(PAGE);
  const zoom = (await browser.evaluate(() => window.devicePixelRatio)) === 2;
  const only = zoom ? ['zoom'] : ['normal', 'narrow', 'wide', 'text', 'dark'];
  const mark: string = await svc.worstCaseMark();
  const before = await svc.countWorstCaseTables();
  let current = '';
  // 画面の高さをページの高さ(2400px まで)に合わせてから枠を重ね、画面の全体を撮り、スキルのツールのフォルダのブラウザで、枠のまわりを切り出す。
  const C = await P.cropper(CONFIG.tools);
  const dpr: number = await browser.evaluate(() => window.devicePixelRatio);
  let shots: Record<string, string> = {};
  // 切り出す場所が画面の右の外か下の外にあるときは、画面の幅を変えずにスクロールしてから撮り、スクロールした分だけ切り出す場所をずらす。
  const page = {
    evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)),
    screenshot: async (o: any) => {
      const s: number[] = await browser.evaluate((c: any) => { window.scrollTo(Math.max(0, c.x + c.width - window.innerWidth), Math.max(0, c.y + c.height - window.innerHeight)); return [window.scrollX, window.scrollY]; }, o.clip);
      const k = s.join('-');
      if (!shots[k]) shots[k] = await app.screenshot('worst-case-' + k);
      await C.crop(shots[k], o.path, Object.assign({}, o.clip, { x: o.clip.x - s[0], y: o.clip.y - s[1] }), dpr);
    },
  };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await svc.removeWorstCaseRows(mark);
      await svc.insertWorstCaseRows(VALUES.sets[state], mark);
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await app.open(PAGE);
    await narrow(screen, browser, mark);
    await M.prepare(page, cond);
    const size: number[] = await browser.evaluate(() => [window.innerWidth, document.documentElement.scrollHeight]);
    await browser.setViewport({ width: size[0], height: Math.min(Math.max(1, size[1]), 2400) });
    shots = {};
    return fn(page);
  };
  try {
    const out = await P.photosWith(CONFIG, DRAFT, visit, only);
    writeFileSync(join(OUT, 'photos-' + (zoom ? 'zoom' : 'web') + '.json'), JSON.stringify(out, null, 2) + '\n');
  } finally {
    await C.close();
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
