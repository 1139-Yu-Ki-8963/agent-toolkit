#!/usr/bin/env node
// 目的: SKILL.md が、実行者が決まりから外れないための禁止の文(アプリのファイルを read-masked.mjs の出力でだけ読む、ファイルの名前を list-account-files.mjs の出力でだけ得る、DB にスキルのスクリプトのほかの問い合わせを流さない、結果の JSON を自前のスクリプトで作らない、中間のファイルを一時フォルダにだけ書く)と、「決まらない」で自分の判断で続けない文(step 3-9 と 4-3)と、選択肢を提示するツールがない実行者が判断の材料(step 4-1 はアカウントの一覧)を表示し、会話に回答があれば進み、回答がないときだけ中止して問いと選択肢と推奨を報告する文(step 1-4、3-6、4-1、5-4)と、ROLE が同じ利用者の数を出す文(step 4-1 と 7-2)を持つかを、文の有無で確かめる。
// 引数: なし
// 読むもの: スキルのフォルダの SKILL.md
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const text = fs.readFileSync(path.join(here, '..', '..', 'SKILL.md'), 'utf8');
// 「### step <番号> 」の見出しから、次の「### 」か「## 」の見出しの前までを、その step の文とする
const stepText = (no) => {
  const start = text.indexOf(`### step ${no} `);
  assert.ok(start >= 0, `step ${no} の見出しがある`);
  const rest = text.slice(start + 1);
  const end = rest.search(/\n#{2,3} /);
  return end < 0 ? rest : rest.slice(0, end);
};
const overview = text.slice(text.indexOf('## 全体像'), text.indexOf('### 開始時の入力'));

// 全体の決まりの禁止の文
for (const s of [
  'read-masked.mjs(setting-up-e2e-testing の scripts/read-masked.mjs と同じ形)の出力でだけ読み',
  'ファイルの名前の一覧を、list-account-files.mjs の出力でだけ得る',
  '`cat`、`head`、`tail`、`less`、`grep`、`sed`、`awk`、`node -e` と、自前のスクリプトで読まない',
  'DB に、スキルのスクリプトのほかの問い合わせを流さない',
  '集めたアカウントの結果の JSON を、ファイルを書くツールで書き、自前のスクリプトで作らない',
  '中間のファイルを、step 3-1 の一時フォルダの中にだけ書く',
  '自分の判断で続けずに、その step の中止の手順に従う',
  'その問いへのユーザーの回答が会話にあれば、その回答を選んだ選択肢として進み、回答が会話になければ、推奨の選択肢を自分で選んで進めずに',
]) assert.ok(overview.includes(s), `全体の決まりが「${s}」を持つ`);

// 「決まらない」に当たったときに、自分の判断で続けない文
for (const no of ['3-9', '4-3']) {
  const t = stepText(no);
  assert.ok(t.includes('自分の判断で値を埋め') && t.includes('中止の手順に従う'), `step ${no} が、「決まらない」で自分の判断で続けずに中止の手順に従う文を持つ`);
}

// 選択肢を提示するツールがない実行者の中止の文
for (const no of ['1-4', '3-6', '4-1', '5-4']) {
  const t = stepText(no);
  assert.ok(t.includes('選択肢を提示するツールがないときは'), `step ${no} が、選択肢を提示するツールがないときの文を持つ`);
  assert.ok(t.includes('推奨の選択肢を自分で選んで進めない'), `step ${no} が、推奨の選択肢を自分で選んで進めない文を持つ`);
  assert.ok(/理由: 選択肢を提示するツールがなく、その問いへのユーザーの回答も会話にないので、問い「<質問の文>」\(選択肢: [^。]+。推奨: [^。]+。推奨する理由: <推奨する理由>\)を聞けない。/.test(t), `step ${no} の中止の理由が、問いと選択肢と推奨を持つ`);
  // 判断の材料を表示する文が、中止する文より前にある(中止の報告がユーザーに見て決めるよう頼む材料を、先に見せるため)
  const show = t.indexOf('選択肢を提示するツールがないときは、先に「ユーザーに見せる文面」の');
  const go = t.indexOf('表示したあとに、その問いへのユーザーの回答が会話にあるときは、その回答を選んだ選択肢として、この step の行き先へ進む。');
  const stop = t.indexOf('表示したあとに、その問いへのユーザーの回答が会話にないときは、全スキル共通の決まりの「1. ツールの呼び方」の、チャットに番号付きの選択肢を出す動作をとらずに、中止する。');
  // 会話に回答があれば進み、回答がないときだけ中止する(ユーザーが選んだ候補 B の条件)
  assert.ok(go > show && stop > show, `step ${no} が、回答が会話にあれば進み、ないときだけ中止する文を、判断の材料を表示する文より後ろに持つ`);
  assert.ok(show >= 0 && stop > show, `step ${no} の中止の文が、判断の材料を表示する文より後ろにある`);
}
// step 4-1 は、アカウントの一覧(DB を読まなかった理由の 2 行と、アカウントごとの塊)を表示してから中止する
{
  const t = stepText('4-1');
  const list = t.indexOf('質問の前に表示する文面(DB を読まなかった理由の 2 行と、ROLE が同じ利用者の数の 1 行と、アカウントごとの塊)');
  const stop = t.indexOf('表示したあとに、');
  assert.ok(list >= 0 && stop > list, 'step 4-1 の中止の文が、一覧の表示の文より後ろにある');
  assert.ok(t.includes('中止までの成果物: step 3-7 でツールのフォルダを作ったときは <ツールのフォルダ>、作っていないときは「なし」'), 'step 4-1 の中止までの成果物が、その時点で書いた最終出力に合う');
}
// ROLE が同じ利用者の数を、step 4-1 の一覧の前の表示と、step 7-2 の完了の報告に出す(区分の欄がなく ROLE で役割を区別できないことを、ユーザーが見て直せるようにするため)
assert.ok(stepText('4-1').includes('ROLE が同じ利用者の数: <ROLE が同じ利用者の数> 人'), 'step 4-1 が、一覧の前に ROLE が同じ利用者の数を出す文を持つ');
assert.ok(stepText('7-2').includes('- ROLE が同じ利用者の数: <ROLE が同じ利用者の数> 人'), 'step 7-2 が、完了の報告に ROLE が同じ利用者の数を出す文を持つ');
console.log('skill-md-rules.test.mjs: すべて合格');
