#!/usr/bin/env node
// 目的: 値「段」と事実を決まりの .sql に渡して、合否と止まる文を受け取る。findings-list.js、make-db-tests.js、make-items.js、make-switch.js が読む
// 引数: なし(ほかのスクリプトが読む)
// 読むもの: 呼ぶ側が指定する決まりの .sql
// 書くもの: なし
// 終了コード: なし(ほかのスクリプトが読む)
'use strict';
const path = require('path');
const { judgeSync, 字を替える } = require('../../共通/scripts/shared/確かめる.mjs');

// 戻り値は { bad, 出す物 }。bad は問題の先頭の 1 件(なければ undefined)。
function judgeStage(rules, stage, facts) {
  // NUL と片方だけのサロゲートは SQL を通すと別の字になるので、文にない私用領域の字に替えて渡し、理由は戻す
  const { 替える, 戻す } = 字を替える(facts);
  const sent = 替える(facts);
  const { 問題: [bad], 出す物 } = judgeSync({ rules: path.join(__dirname, rules), made: { 段: stage, 事実: sent } });
  return { bad: bad && { ...bad, 理由: 戻す(bad.理由) }, 出す物 };
}

module.exports = { judgeStage };
