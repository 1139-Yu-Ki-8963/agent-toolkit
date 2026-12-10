// 雛形: testing-ui-with-worst-case-data/adapter.ts 1.0.0
// プロジェクトが持つ。スキルは上書きしない
// そのアプリに合わせる処理の差し込み口。スキル testing-ui-with-worst-case-data が、初回だけ、何もしない形で書いた。以後は、プロジェクトと調べて合わせる実行者が、4 つの関数の中身を書き換える。
type Row = Record<string, any>;
export type Ctx = { app: any; browser: any; mark: string; rows: Row[]; kit: any };

// 画面を開いた直後に呼ぶ。
export async function afterOpen(ctx: Ctx): Promise<void> {}

// 目印の行に絞り込む所で呼ぶ。真偽を返すと、共通の部品の絞り込みの代わりになる。
export async function narrow(ctx: Ctx): Promise<boolean | undefined> { return undefined; }

// 行が出るのを待つ所で呼ぶ。真偽を返すと、共通の部品の待ちの代わりになる。
export async function waitShown(ctx: Ctx & { limit: number }): Promise<boolean | undefined> { return undefined; }

// DB に入れる前の 1 行ごとに呼ぶ。直した行を返すと、その行を入れる。項目でない列だけを直せる。
export async function patchRow(row: Row, ctx: { side: 'child' | 'parent'; table: string; index: number; kit: any }): Promise<Row | undefined> { return undefined; }
