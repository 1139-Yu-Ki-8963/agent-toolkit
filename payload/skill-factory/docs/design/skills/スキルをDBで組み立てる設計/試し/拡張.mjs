// 目的: この設計に、別の置き場の機能(表、操作、コマンド)を足す口。設計の側は、足される中身を知らない
// 環境変数 SKILL_EXTENSION(設定ファイルの欄 SKILL_EXTENSION でもよい)に、拡張のモジュールのパスを書く。指定がなければ、何も足さない
// 拡張のモジュールは、次の形の物を export default する。モジュールの先頭で、この設計の部品を import しない(読み込みが輪になる)
//   name:  拡張の名前。拡張の SQL が、INSERT INTO sf_meta(key, value) VALUES('拡張', この名前) を行う
//   sql:   [表の定義の SQL のファイルの絶対パス]。schema.sql と テスト計画書.sql のあとに流す
//   saved: { file: 保存用のスキルごとのフォルダに書くファイル名, tables: [スキルの列 skill を持つ表。指される表を先に書く] }
//   load:  async () => ({ ops, commands, facts, blockers, breakArgs })。入口(登録する.mjs)が、部品を読み込んだあとに 1 回呼ぶ
//            ops[op の名前](db, op): 直しの 1 行を当てる / commands[最初の引数](残りの引数): 入口のコマンドを足す
//            facts(db, skill, hash): 版を登録する前に、事実を表に書く / blockers(db, skill, hash): 版を止めた理由の文の配列
//            given(): 拡張が配る決まったファイルの、読まれる文の集まり(画面の文.mjs の shownText を空の行でつないだ字)。同じ中身の部品は、文の指摘で止めない
//            breakArgs(db, skill, thing, { dir, cols, sample }): 壊したデータの確かめで、スクリプトに足す引数の配列。引数の並びを変えるときは { argv(形のパス, データのパス), reason(実行の結果) }
import path from 'node:path'; import { pathToFileURL } from 'node:url';
import './設定.mjs';

export const EXT = process.env.SKILL_EXTENSION ? (await import(pathToFileURL(path.resolve(process.env.SKILL_EXTENSION)).href)).default : {};
export const hooks = {};
export const loadHooks = async () => { if (EXT.load) Object.assign(hooks, await EXT.load()); };
