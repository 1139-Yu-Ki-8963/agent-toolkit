#!/usr/bin/env node
// SARIF(指摘の一覧の形の規格)の形のファイルの場所。この場所を書くスキルだけが読むように、決まった値.mjs と分けている
// 読むもの: なし
// 書くもの: なし
import { SARIFの版 } from './決まった値.mjs';
export const SARIFの形 = `https://json.schemastore.org/sarif-${SARIFの版}.json`;
