#!/usr/bin/env node
// 目的: SKILL.md が、実行者が決まりから外れないための禁止の文(アプリのファイルを read-masked.mjs の出力でだけ読む、ファイルの名前を list-account-files.mjs の出力でだけ得る、DB にスキルのスクリプトのほかの問い合わせを流さない、結果の JSON を自前のスクリプトで作らない、中間のファイルを一時フォルダにだけ書く)と、「決まらない」で自分の判断で続けない文(step 3-8 と 4-2)と、選択肢を提示するツールがない実行者が判断の材料を表示し、会話に回答があれば進み、回答がないときだけ中止して問いと選択肢と推奨を報告する全体の決まりの文と、ROLE が同じ利用者の数を出す文(step 4-1 と 6-1)を持つかを、文の有無で確かめる。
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
  'read-masked.mjs の出力でだけ読み',
  'ファイルの名前の一覧を、list-account-files.mjs の出力でだけ得る',
  '`cat`、`head`、`tail`、`less`、`grep`、`sed`、`awk`、`node -e` と、自前のスクリプトで読まない',
  'DB に、スキルのスクリプトのほかの問い合わせを流さない',
  '集めたアカウントの結果の JSON を、ファイルを書くツールで書き、自前のスクリプトで作らない',
  '中間のファイルを、step 3-1 の一時フォルダの中にだけ書く',
  '自分の判断で続けずに、その step の中止の行き先に従う',
  'その問いへのユーザーの回答が会話にあれば、その回答を選んだ選択肢として進み、回答が会話になければ、推奨の選択肢を自分で選んで進めずに',
]) assert.ok(overview.includes(s), `全体の決まりが「${s}」を持つ`);

// 「決まらない」に当たったときに、自分の判断で値を埋めず、確かめのスクリプトの中止の行き先に従う文
for (const no of ['3-8', '4-2']) {
  const t = stepText(no);
  assert.ok(t.includes('自分の判断で値を埋め') && t.includes('ほか(「決まらない」を持つときを含む)→ 中止'), `step ${no} が、「決まらない」で自分の判断で続けずに中止する文を持つ`);
}

// 選択肢を提示するツールがない実行者の中止の文は、ユーザー確認の step のすべてに当たる全体の決まりにある
{
  const show = overview.indexOf('選択肢を提示するツールがないときは、質問の前に出す文面と、質問の文と、選択肢と、推奨する理由をチャットに表示し');
  const stop = overview.indexOf('推奨の選択肢を自分で選んで進めずに、中止する。');
  assert.ok(show >= 0 && stop > show, '全体の決まりが、判断の材料を表示してから、回答がないときだけ中止する文を持つ');
  assert.ok(/理由: 選択肢を提示するツールがなく、その問いへのユーザーの回答も会話にないので、問い「<質問の文>」\(選択肢: [^。]+。推奨: [^。]+。推奨する理由: <推奨する理由>\)を聞けない。/.test(overview), '全体の決まりの中止の理由が、問いと選択肢と推奨を持つ');
  for (const no of ['1-3', '3-5', '4-1', '5-3']) {
    assert.ok(/ユーザー確認の step\(step [^)]+\)/.test(overview) && overview.match(/ユーザー確認の step\(step ([^)]+)\)/)[1].split('、').includes(no) && stepText(no).split('\n')[0].endsWith('[ユーザー確認]'), `全体の決まりが、ユーザー確認の step ${no} を挙げる`);
  }
}
// step 4-1 は、アカウントの一覧(DB を読まなかった理由の 2 行と、アカウントごとの塊)を、質問の前に表示する
{
  const t = stepText('4-1');
  const list = t.indexOf('質問の前に、「集めたアカウントの一覧」の DB を読まなかった理由');
  const ask = t.indexOf('質問: ');
  assert.ok(list >= 0 && ask > list, 'step 4-1 が、一覧の表示の文を質問より前に持つ');
}
// ROLE が同じ利用者の数を、step 4-1 の一覧の前の表示と、step 6-1 の使う人が実行するコマンドの表示に出す(区分の欄がなく ROLE で役割を区別できないことを、ユーザーが見て直せるようにするため)
assert.ok(stepText('4-1').includes('ROLE が同じ利用者の数: <ROLE が同じ利用者の数> 人'), 'step 4-1 が、一覧の前に ROLE が同じ利用者の数を出す文を持つ');
assert.ok(stepText('6-1').includes('ROLE が同じ利用者の数: <ROLE が同じ利用者の数> 人'), 'step 6-1 が、ROLE が同じ利用者の数を出す文を持つ');
console.log('skill-md-rules.test.mjs: すべて合格');
