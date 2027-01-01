// テスト用の DB の操作の確かめ。info/準備情報.json の データ.db.checkColumn の表と列で、行を追加して読み、変えて消し、件数が前と同じに戻るかを確かめる。
// 画面のパスの確かめ。info/準備情報.json の 画面.screens の url(:名前 を持たないもの)と ログイン.urls の 2 つの URL を、起動したアプリに HTTP の GET で取りにいき、404 でないかを確かめる。
import { readFileSync } from 'node:fs';
import { describe, expect } from 'e2e';
import { test } from './fixtures.ts';

const TABLE = '<確かめに使う表>';
const COLUMN = '<確かめに使う文字の列>';
// 表のほかの必須の列に入れる値を、行ごとに作る。識別用の文字を持つ行だけで使う、ほかの画面の既定を動かさない値にする。
// 一意の索引を持つ必須の列は、識別用の文字 head と行の番号 n から、行ごとに違う値にする(1 回に 2 行以上を追加するため)。
const required = (head: string, n: number | string): Record<string, string | number> => ({ /* '<必須の列>': <値>, '<一意の索引を持つ必須の列>': `${head}${n}` */ });
const REQUIRED_COLUMNS = Object.keys(required('', 0));
// 極端な値。長い文字(1 万字)、絵文字、引用符 ' と "、改行。
const EXTREMES = ['長'.repeat(10_000), '絵文字 😀🎉', `引用符 ' と "`, '改行の前\n改行のあと'];
const mark = (id: string) => `E2E-${id}-`;

describe('[準備] テスト用の DB の操作', { tags: ['prep'] }, () => {
  test('作成: 極端な値の行を追加して読める', async ({ services }) => {
    const db = services.<DB のサービス>;
    const head = mark('CRUD-1');
    const before = await db.countWhere(TABLE);
    // 値なしを入れる列は、値なしを許す列のうち、主キーの列と、確かめに使う列と、ほかの必須の列を除いた最初の列にする(DB によっては、主キーが値なしを許す列として返る)。
    const nullable = (await db.listColumns())[TABLE].find((c) => c.nullable && !c.primaryKey && c.name !== COLUMN && !REQUIRED_COLUMNS.includes(c.name))?.name;
    const rows = EXTREMES.map((v, i) => ({ ...required(head, i), [COLUMN]: `${head}${i}-${v}` }));
    if (nullable) rows.push({ ...required(head, '値なし'), [COLUMN]: `${head}値なし`, [nullable]: null });
    const { failed } = await db.insertRows(TABLE, rows);
    expect(failed).toEqual([]);
    for (const r of rows) expect((await db.selectRows(TABLE, { [COLUMN]: r[COLUMN] })).length).toEqual(1);
    await db.deleteRows(TABLE, [{ [COLUMN]: { prefix: head } }]);
    expect(await db.countWhere(TABLE)).toEqual(before);
  });

  test('読み取り: 行を読み、数え、表と列の一覧を調べられる', async ({ services }) => {
    const db = services.<DB のサービス>;
    const head = mark('CRUD-2');
    const before = await db.countWhere(TABLE);
    await db.insertRows(TABLE, [{ ...required(head, 0), [COLUMN]: `${head}読む行` }]);
    expect((await db.selectRows(TABLE, { [COLUMN]: `${head}読む行` }))[0][COLUMN]).toEqual(`${head}読む行`);
    expect(await db.countWhere(TABLE, { [COLUMN]: { prefix: head } })).toEqual(1);
    expect((await db.listColumns())[TABLE].some((c) => c.name === COLUMN)).toBeTruthy();
    await db.deleteRows(TABLE, [{ [COLUMN]: { prefix: head } }]);
    expect(await db.countWhere(TABLE)).toEqual(before);
  });

  test('更新: 行の値を変えて読める', async ({ services }) => {
    const db = services.<DB のサービス>;
    const head = mark('CRUD-3');
    const before = await db.countWhere(TABLE);
    await db.insertRows(TABLE, [{ ...required(head, 0), [COLUMN]: `${head}変える前` }]);
    const after = `${head}変えたあと ' " 😀\n2 行目`;
    const { failed } = await db.updateRows(TABLE, [{ where: { [COLUMN]: `${head}変える前` }, values: { [COLUMN]: after } }]);
    expect(failed).toEqual([]);
    expect((await db.selectRows(TABLE, { [COLUMN]: after })).length).toEqual(1);
    await db.deleteRows(TABLE, [{ [COLUMN]: { prefix: head } }]);
    expect(await db.countWhere(TABLE)).toEqual(before);
  });

  test('削除: 識別用の文字を持つ行だけを消し、件数が前と同じに戻る', async ({ services }) => {
    const db = services.<DB のサービス>;
    const head = mark('CRUD-4');
    const before = await db.countWhere(TABLE);
    await db.insertRows(TABLE, [{ ...required(head, 1), [COLUMN]: `${head}1` }, { ...required(head, 2), [COLUMN]: `${head}2` }]);
    expect(await db.countWhere(TABLE)).toEqual(before + 2);
    await db.deleteRows(TABLE, [{ [COLUMN]: { prefix: head } }]);
    expect(await db.countWhere(TABLE, { [COLUMN]: { prefix: head } })).toEqual(0);
    expect(await db.countWhere(TABLE)).toEqual(before);
  });

  test('誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける', async ({ services }) => {
    const db = services.<DB のサービス>;
    const head = mark('CRUD-5');
    const before = await db.countWhere(TABLE);
    // 2 つ目の行は、表にない列を持つので、DB が受け付けない。
    const { inserted, failed } = await db.insertRows(TABLE, [
      { ...required(head, 1), [COLUMN]: `${head}1` },
      { ...required(head, 2), [COLUMN]: `${head}2`, e2e_no_such_column: 'x' },
      { ...required(head, 3), [COLUMN]: `${head}3` },
    ]);
    expect(inserted.length).toEqual(2);
    expect(failed.map((f) => f.index)).toEqual([1]);
    expect(failed[0].reason.length > 0).toBeTruthy();
    // 空の where の更新と削除は、受け付けずに failed に入る。
    expect((await db.updateRows(TABLE, [{ where: {}, values: { [COLUMN]: `${head}x` } }])).failed.length).toEqual(1);
    expect((await db.deleteRows(TABLE, [{}])).failed.length).toEqual(1);
    await db.deleteRows(TABLE, [{ [COLUMN]: { prefix: head } }]);
    expect(await db.countWhere(TABLE)).toEqual(before);
  });

  // 値なしを入れる列が表にないときだけ書く。題名に、値なしの行を作らない理由を書く。
  test('作成: 値なしの行を作らない(値なしを許す列が、主キーと確かめに使う列とほかの必須の列のほかにない)', async ({ services }) => {
    const db = services.<DB のサービス>;
    expect((await db.listColumns())[TABLE].filter((c) => c.nullable && !c.primaryKey && c.name !== COLUMN && !REQUIRED_COLUMNS.includes(c.name)).map((c) => c.name)).toEqual([]);
  });
});

// 画面のパス。ログインしないで取りにいく。値の入る区切り(:名前)を持つ URL は、開くのに値が要るので外す。
const INFO = JSON.parse(readFileSync(new URL('../info/準備情報.json', import.meta.url), 'utf8')).categories;
const PATHS = [...new Set([...(INFO.画面.screens ?? []).map((s: { url: string }) => s.url), INFO.ログイン.urls.loginUrl.value, INFO.ログイン.urls.homeUrl.value])]
  // 「なし」と、値の入る区切り(/:名前)を持つ URL は開けないので外すため
  .filter((u: string) => u !== 'なし' && !/\/:[^/]/.test(u));

describe('[準備] 画面のパス', { tags: ['prep'] }, () => {
  for (const p of PATHS) {
    // 題名は「<パス> を開ける」の字のまま書く(準備の検査 5 の paths が、パスごとに題名で探す)。
    test(`${p} を開ける`, async ({ app }) => {
      // 画面を開かずに HTTP の GET で取る。起動済みの環境の app.url はパスを持つことがあるので、オリジンにパスを付ける。
      const url = /^https?:\/\//.test(p) ? p : `${new URL(app.baseUrl).origin}${p}`;
      const res = await fetch(url);
      // 404 は、公開パスの頭の抜けか道の誤りで開けない。ログインしないで取りにいくので、道が正しくても 500 を返す画面があり、500 以上は落とさない。
      expect(res.status).not.toEqual(404);
    });
  }
});
