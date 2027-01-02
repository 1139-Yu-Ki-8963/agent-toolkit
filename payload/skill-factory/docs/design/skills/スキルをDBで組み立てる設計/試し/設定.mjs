// 目的: DB の場所と、ツールの場所を、このフォルダの外の設定ファイル 1 つから読む部品。スキルとスクリプトの中に、DB の場所を書かないために使う。
//   設定ファイルは、環境変数 SKILL_FACTORY_CONFIG のパス。環境変数がないときは、<ホーム>/.config/skill-factory/設定.json。
//   設定ファイルがないときは、置き場のフォルダの中の skills.db(独自の DB)を使う。設定の欄 db を書き換えると、別の DB(ほかの表を持つ DB)を使う。
//   設定の欄: db(DB のファイルのパス)、TEXTLINT_BIN、TEXTLINT_CONFIG、SKILL_DATA_CHECK_TOOLS、GUIDE_GENERATOR、SKILL_OUTPUT_CSS、LYCHEE_BIN、CURL_BIN、SKILL_EXTENSION、LIST_TOOLKIT(ツールの場所。LIST_TOOLKIT は、一覧のページを作る部品を持つ、公開用のリポジトリの写し。同じ名前の環境変数があるときは、環境変数を使う)
// 引数: なし(部品として読み込む。置き場.mjs が、ほかの部品より先に読み込む)。 読むもの: 設定ファイル。 書くもの: なし。 終了コード: なし。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
export const CONFIG_PATH = process.env.SKILL_FACTORY_CONFIG ?? path.join(os.homedir(), '.config', 'skill-factory', '設定.json');
export const CONFIG = fs.existsSync(CONFIG_PATH) ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) : {};
// ツールの場所は、ほかの部品が、環境変数から読む。設定に書いた場所を、環境変数がないときだけ、環境変数に入れる
for (const k of ['TEXTLINT_BIN', 'TEXTLINT_CONFIG', 'SKILL_DATA_CHECK_TOOLS', 'GUIDE_GENERATOR', 'SKILL_OUTPUT_CSS', 'LYCHEE_BIN', 'CURL_BIN', 'SKILL_EXTENSION', 'LIST_TOOLKIT']) if (CONFIG[k] && !process.env[k]) process.env[k] = CONFIG[k];
// DB のファイルのパス。設定に db があれば、そのパス。なければ、置き場のフォルダの中の skills.db
export const dbFile = (home) => (CONFIG.db ? path.resolve(path.dirname(CONFIG_PATH), CONFIG.db) : path.join(home, 'skills.db'));
