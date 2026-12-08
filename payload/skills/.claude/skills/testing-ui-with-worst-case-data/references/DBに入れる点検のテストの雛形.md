# DB に入れる点検のテストの雛形

## テストの準備の一式の見分け方

実行者は、サーバーで値を埋める画面のプロジェクトが、次の 6 つをすべて持つときだけ、テスト用の DB に点検用の行を入れて点検する道へ進む。1 つでも欠けるときは、中止する。

| 持つもの | 見分け方 |
|---|---|
| E2E のテストの設定のファイル | プロジェクトのフォルダの直下か、その 1 段下にある `playwright.config.js`、`playwright.config.ts`、`playwright.config.mjs` のどれか |
| テストの道具 | プロジェクトの `package.json` の `devDependencies` か `dependencies` が `@playwright/test` を持ち、`<プロジェクトのフォルダ>/node_modules/@playwright/test/cli.js` がある |
| 手引き | E2E のテストの流し方(使う環境、テスト用の DB、流すコマンド)を書いた文書(`README.md` の E2E の章か、E2E のテストのフォルダの `.md` のファイル) |
| ログインの状態を保存する setup | 設定のファイルの `projects` に、`storageState` のファイルを書く setup のテストがあり、ほかのテストがそのファイルを `storageState` で読む |
| データを作る関数 | E2E のテストのフォルダの中の、テスト用の DB に行を入れる関数(テストが `import` か `require` で読む関数) |
| データを消す関数 | 同じフォルダの中の、データを作る関数が入れた行を消す関数 |

## 測るテストの雛形

実行者は、次のコードブロックの全文を、E2E のテストのフォルダに `<部品の名前>.worst-case.measure.spec.js` の名前で書く。実行者は、「【書き換える】」の印を付けた所(`SKILL`、`OUT`、`PAGE`、`STORAGE`、`insertRow`、`deleteRows`、`countRows`、`afterOpen`)だけを、対象のプロジェクトの値と呼び出しに書き換え、ほかの行を変えない。テストは、データの状態ごとに、前の状態の行を消してから、その状態の行を入れ、6 つの条件で画面を測り、最後に入れた行を消し、表ごとの件数が入れる前と同じかを確かめる。

```js
// 点検用の行をテスト用の DB に入れ、6 つの条件と 6 つのデータの状態で、画面の要素ごとの数を測る。スキル testing-ui-with-worst-case-data が足したテスト。
const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const SKILL = '<SKILL.md があるフォルダ>'; // 【書き換える】スキルのフォルダの絶対パス
const OUT = '<崩れのレポートの一時フォルダのパス>'; // 【書き換える】一時フォルダの絶対パス
const PAGE = '<画面のパス>'; // 【書き換える】設定のファイルの baseURL からの画面のパス(値の例: /members)
const STORAGE = '<ログインの状態の名前>'; // 【書き換える】setup が保存するログインの状態のファイルのパス
const MARK = 'worst-case-check'; // 入れた行に付ける目印

const M = require(path.join(SKILL, 'scripts', 'measure-breaks.js'));
const VALUES = JSON.parse(fs.readFileSync(path.join(OUT, 'values.json'), 'utf8'));
const CONFIG = JSON.parse(fs.readFileSync(path.join(OUT, 'measure.json'), 'utf8'));

// 【書き換える】項目と型と、ふだんの 1 行の値は、OUT の items.json にある。row の項目を、表の列に当てて、アプリの入力の検査を通さずに、テスト用の DB へ直接 1 行を入れる(画面の API と入力の検査の関数を使わない)。入らないときは、DB の理由の文を持つ誤りを投げる。
async function insertRow(row, mark) {
  throw new Error('行を入れる呼び出しを書く');
}

// 【書き換える】目印 mark を持つ行を、すべて消す。
async function deleteRows(mark) {
  throw new Error('行を消す呼び出しを書く');
}

// 【書き換える】点検する表ごとの件数を、{ 表の名前: 件数 } で返す。
async function countRows() {
  throw new Error('表ごとの件数を数える呼び出しを書く');
}

// 【書き換える】画面を開いたあとに、行が出るまでの操作(検索、並べ替え、ページの切り替え)。操作がないときは、何もしない。
async function afterOpen(page) {}

test('点検用の行を入れて画面を測る', async ({ browser }) => {
  test.setTimeout(0);
  const before = await countRows();
  const rejected = [];
  let current = null;
  const useState = async state => {
    await deleteRows(MARK);
    const rows = state === 'sample' ? [] : VALUES.sets[state];
    if (['empty', 'one'].includes(state) && Object.values(before).some(n => n > 0)) rejected.push(...M.rejectedFor(VALUES, state, 0, 'テスト用の DB の表にほかの行があり、この件数の状態を作れない'));
    for (let i = 0; i < rows.length; i++) {
      try { await insertRow(rows[i], MARK); } catch (e) { if (state === 'worst' || state === 'stop') rejected.push(...M.rejectedFor(VALUES, state, i, String(e.message).split('\n')[0])); else throw e; }
    }
  };
  const visit = async (cond, state, fn) => {
    if (state !== current) { await useState(state); current = state; }
    const context = await browser.newContext(Object.assign(M.contextOptions(CONFIG, cond), { storageState: STORAGE }));
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(String(e.message).split('\n')[0]));
      await page.goto(PAGE);
      await afterOpen(page);
      await M.prepare(page, cond);
      return await fn(page, errors);
    } finally { await context.close(); }
  };
  try {
    const runs = await M.measureWith(CONFIG, visit);
    fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify({ runs, rejected }) + '\n');
  } finally {
    await deleteRows(MARK);
    const diff = M.countDiff(before, await countRows());
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```

## 赤い枠を撮るテストの雛形

実行者は、次のコードブロックの全文を、E2E のテストのフォルダに `<部品の名前>.worst-case.photos.spec.js` の名前で書く。「【書き換える】」の印を付けた所は、測るテストと同じ値と呼び出しにする。テストは、レポートの下書き `draft.json` の直すところごとに、その状態の行を入れ、測った条件のまま赤い枠を重ねて撮り、最後に入れた行を消し、件数を確かめる。

```js
// 点検用の行をテスト用の DB に入れ、直すところごとに、崩れた要素へ赤い枠を重ねた画面写真を撮る。スキル testing-ui-with-worst-case-data が足したテスト。
const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const SKILL = '<SKILL.md があるフォルダ>'; // 【書き換える】
const OUT = '<崩れのレポートの一時フォルダのパス>'; // 【書き換える】
const PAGE = '<画面のパス>'; // 【書き換える】
const STORAGE = '<ログインの状態の名前>'; // 【書き換える】
const MARK = 'worst-case-check';

const M = require(path.join(SKILL, 'scripts', 'measure-breaks.js'));
const P = require(path.join(SKILL, 'scripts', 'take-photos.js'));
const VALUES = JSON.parse(fs.readFileSync(path.join(OUT, 'values.json'), 'utf8'));
const CONFIG = JSON.parse(fs.readFileSync(path.join(OUT, 'measure.json'), 'utf8'));
const DRAFT = JSON.parse(fs.readFileSync(path.join(OUT, 'draft.json'), 'utf8'));

async function insertRow(row, mark) { throw new Error('測るテストと同じ呼び出しを書く'); } // 【書き換える】
async function deleteRows(mark) { throw new Error('測るテストと同じ呼び出しを書く'); } // 【書き換える】
async function countRows() { throw new Error('測るテストと同じ呼び出しを書く'); } // 【書き換える】
async function afterOpen(page) {} // 【書き換える】

test('直すところに赤い枠を重ねて撮る', async ({ browser }) => {
  test.setTimeout(0);
  const before = await countRows();
  let current = null;
  const visit = async (cond, state, fn) => {
    if (state !== current) {
      await deleteRows(MARK);
      for (const row of state === 'sample' ? [] : VALUES.sets[state]) { try { await insertRow(row, MARK); } catch (e) { if (state === 'empty' || state === 'one' || state === 'many') throw e; } }
      current = state;
    }
    const context = await browser.newContext(Object.assign(M.contextOptions(CONFIG, cond), { storageState: STORAGE }));
    try {
      const page = await context.newPage();
      await page.goto(PAGE);
      await afterOpen(page);
      await M.prepare(page, cond);
      return await fn(page);
    } finally { await context.close(); }
  };
  try {
    const out = await P.photosWith(CONFIG, DRAFT, visit);
    fs.writeFileSync(path.join(OUT, 'photos.json'), JSON.stringify(out, null, 2) + '\n');
  } finally {
    await deleteRows(MARK);
    const diff = M.countDiff(before, await countRows());
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
```
