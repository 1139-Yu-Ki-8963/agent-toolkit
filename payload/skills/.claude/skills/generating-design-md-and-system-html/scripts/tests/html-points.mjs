#!/usr/bin/env node
// 目的: HTML の文を 決まり/まとめ.sql/check-html.sql で確かめ、合わない点の一覧(checkHtml)と、外を読む参照の一覧(externalReferences)を返す部品(テストだけが使う)
// 引数: なし(部品)
// 読むもの: scripts/決まり/まとめ.sql/check-html.sql、引数で渡したプロジェクトのフォルダ
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(返す前に消す)
// 終了コード: なし
// このスキルのテストで使うスクリプト
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import facts from '../build-html.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

function judge(html, project) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'html-points-'));
  try {
    const HTML = path.join(dir, 'x.html');
    fs.writeFileSync(HTML, html);
    return judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/まとめ.sql/check-html.sql'), inputs: { HTML: { 値: HTML }, プロジェクト: { 値: project ?? '' } }, made: facts({ HTML, プロジェクト: project }) }).出す物;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
export const checkHtml = (html, project) => judge(html, project).点;
export const externalReferences = (html) => judge(html).外;
