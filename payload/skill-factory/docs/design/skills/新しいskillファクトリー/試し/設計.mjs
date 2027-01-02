// 目的: 設計担当のフォルダ(SKILL_DESIGN_DIR)の部品を読む、ただ 1 つの口。このフォルダは、設計担当の部品の写しを持たない
// 設計担当のフォルダは、環境変数、設定ファイル、隣の「スキルをDBで組み立てる設計」の順に探す(設定のない PC では、隣のフォルダを使う)
// 引数: なし(部品として読み込む)。 読むもの: 設定ファイル、設計担当のフォルダ。 書くもの: なし。 終了コード: 2 は、設計担当のフォルダがないか、拡張の口がない
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const config = process.env.SKILL_FACTORY_CONFIG ?? path.join(os.homedir(), '.config', 'skill-factory', '設定.json');
const fail = (why) => { console.error(why); process.exit(2); };
const NEXT = path.join(HERE, '..', '..', 'スキルをDBで組み立てる設計');
const dir = process.env.SKILL_DESIGN_DIR ?? (fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')).SKILL_DESIGN_DIR : undefined) ?? (fs.existsSync(path.join(NEXT, 'schema.sql')) ? NEXT : undefined);
if (!dir) fail(`設計フォルダ(schema.sql のあるフォルダ)の場所がない。環境変数 SKILL_DESIGN_DIR か、設定ファイル(${config})の欄 SKILL_DESIGN_DIR で指定する。`);
export const DESIGN_DIR = path.resolve(dir);
if (!fs.existsSync(path.join(DESIGN_DIR, '試し', '拡張.mjs'))) fail(`${DESIGN_DIR} に、拡張の口(試し/拡張.mjs)がない。差分/設計担当へ/ の差分を番号の順に当てた設計フォルダを指定する。`);
process.env.SKILL_DESIGN_DIR = DESIGN_DIR;
process.env.SKILL_EXTENSION = path.join(HERE, '登録データの拡張.mjs');

export const designFile = (file) => path.join(DESIGN_DIR, file);
export const designUrl = (file) => pathToFileURL(designFile(file)).href;
export const lib = await import(designUrl('確かめ/lib.mjs'));
export const saved = await import(designUrl('確かめ/保存用.mjs'));
export const store = await import(designUrl('試し/置き場.mjs'));
export const settings = await import(designUrl('試し/設定.mjs'));
export const types = await import(designUrl('確かめ/型.mjs'));
export const receiver = await import(designUrl('試し/登録.mjs'));
export const work = await import(designUrl('試し/働きの行.mjs'));
export const dup = await import(designUrl('確かめ/重複.mjs'));
export const steps = await import(designUrl('確かめ/共通step.mjs'));
export const common33 = await import(designUrl('確かめ/共通.mjs'));
export const read = await import(designUrl('確かめ/読んだ行.mjs'));
