#!/usr/bin/env node
// 目的: テストの部品。直接動かしたかを部品 動作を選ぶ.mjs の 直接か で見分けるスクリプトと、process.argv[1] を自分で比べるスクリプト(前の書き方)を、フォルダから探す
// 引数: なし(import して使う)
// 読むもの: 渡されたフォルダのスクリプト
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 部品 = fileURLToPath(new URL('../shared/動作を選ぶ.mjs', import.meta.url));
// 決まった字(ファイルの名前など)との比べは、直接動かしたかの見分けでないので除く
const 比べ = /process\.argv\[1\]\)*\s*[!=]==?(?!=?\s*['"`])|[!=]==?\s*(?:[\w.]+\()*process\.argv\[1\]\s*(?:\)|;|&|\||\?|$)|import\.meta\.main/m;
// 共通のテストは、スキルの写しに置いて流し、ほかのスキルはリンクになるので、リンクの先の、元の skills/ を見る
export const 全部のスキル = path.resolve(import.meta.dirname, '../../..');
const 本文 = (file) => fs.readFileSync(file, 'utf8');

// フォルダの直下の、直接動かせるスクリプトの名前
export const 直接動くスクリプト = (dir) => fs.readdirSync(dir).filter((n) => /\.m?js$/.test(n) && 本文(path.join(dir, n)).includes('直接か(import.meta.url)'));

// フォルダの下の全部のスクリプトのうち、部品のほかで、process.argv[1] を自分で比べる物のパス
export const 自分で比べるスクリプト = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.[mc]?js$/.test(e.name) && !/(^|[\\/])(node_modules|\.tools|\.baseline)([\\/]|$)/.test(path.relative(dir, e.parentPath)))
  .map((e) => path.join(e.parentPath, e.name))
  .filter((f) => fs.realpathSync(f) !== 部品 && 比べ.test(本文(f)));
