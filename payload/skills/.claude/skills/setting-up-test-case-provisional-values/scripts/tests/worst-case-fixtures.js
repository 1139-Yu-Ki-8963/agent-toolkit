#!/usr/bin/env node
// 目的: render-html.js と check-html.js のテストに渡す、見本の値と最悪の値のテストケースの JSON(オブジェクト)を作る。
// 引数: なし(require して関数を使う。CLI として流すと、作った 3 種類の件数を標準出力に出す)
// 読むもの: black-box-samples/テストケース-結果-単体.json、black-box-samples/テストケース-単体.json
// 書くもの: なし
// 終了コード: 0 は作れた
//
// 値は、実際にありうる値(長い名前、HTML の特殊文字、バッククォート、絵文字、</script> を含む文)から選ぶ。
'use strict';
const fs = require('fs');
const path = require('path');

const SAMPLES = path.join(__dirname, 'black-box-samples');
const read = (n) => JSON.parse(fs.readFileSync(path.join(SAMPLES, n), 'utf8'));
const LONG_MAIL = ['bartholomew.fitzgerald', 'northwind-industries-holdings.example.com'].join('@');
const LONG_JA = '会員登録の入力画面の項目「メールアドレス」に、' + LONG_MAIL + ' を入れて、確認のメールが届くまでの流れの全体を、Aleksandra Wiśniewska-Kowalczyk の名前で確かめる';
const SPECIAL = '<script>alert(1)</script> と &amp; と "引用" と </script> の扱い 🦊';

// 結果入りの見本(合格、不合格、保留、実行前を 1 件ずつ)
const withResults = () => read('テストケース-結果-単体.json');
// 全件が実行前の見本
const noResults = () => read('テストケース-単体.json');
// 結果入りの見本から、実行前を除いて、合格と不合格だけにしたもの(分母 0 の確かめには、全件実行前を使う)
const passFailOnly = () => {
  const d = withResults();
  d.テストケース = d.テストケース.filter((c) => c.結果.結果 === '合格' || c.結果.結果 === '不合格');
  d.節.網羅 = d.節.網羅.map((x) => ({ ...x, テストケース: x.テストケース.filter((id) => d.テストケース.some((c) => c.ID === id)) })).map((x) => (x.網羅 === '○' && x.テストケース.length === 0 ? { ...x, 網羅: '×', 確かめていない理由: '見本の絞り込みで外した' } : x));
  d.節.トレーサビリティ.forEach((x) => { x.テストケース = x.テストケース.filter((id) => d.テストケース.some((c) => c.ID === id)); });
  d.節.今回の状態.追加したテストケース = [];
  return d;
};
// 最悪の値: 長い文、HTML の特殊文字、バッククォート、絵文字、</script>、多い件数、長い証跡のパスを持つ
const worst = () => {
  const d = withResults();
  const base = d.テストケース;
  const cases = [];
  for (let i = 1; i <= 24; i++) {
    const c = JSON.parse(JSON.stringify(base[(i - 1) % base.length]));
    c.ID = 'TC-' + String(i).padStart(3, '0');
    if (i % 3 === 1) {
      c.確かめること = LONG_JA + 'と、`npm test` が通り、' + SPECIAL;
      c.対象 = '画面：Benachrichtigungseinstellungen の IMG_20250914_183022_HDR_portrait_edited_edited.HEIC→処理：Datenschutzrichtlinien の更新';
      if (c.結果.結果 !== '実行前') c.結果.実施者 = 'Aleksandra Wiśniewska-Kowalczyk(架空)';
    }
    if (i % 3 === 2 && c.結果.結果 !== '実行前') {
      c.結果.実際の結果 = ['1 行目: ' + SPECIAL, '2 行目: `docs/${name}.md` を読んだ', '3 行目: ' + LONG_JA];
      c.結果.証跡 = [{ 名前: '長い名前の証跡 ' + LONG_MAIL, パス: 'evidence/' + c.ID + '/Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final_screenshot_after_submit.png' }];
    }
    cases.push(c);
  }
  d.テストケース = cases;
  d.確かめる範囲 = LONG_JA;
  d.節.網羅[0].テストケース = ['TC-001'];
  return d;
};

// 最悪の値は、ID を書き換えた件が同じ中身を持つので、識別を今の中身から作り直す
const { assignIdentities } = require('../check-test-cases-json.js');
const worstFresh = () => {
  const d = worst();
  const ids = assignIdentities(d.テストケース, 'テストケース');
  d.テストケース.forEach((c, i) => { c.識別 = ids[i]; });
  return d;
};

module.exports = { withResults, noResults, passFailOnly, worst: worstFresh, SPECIAL };
if (require.main === module) {
  for (const [n, f] of Object.entries({ withResults, noResults, passFailOnly, worst })) process.stdout.write(n + ': ' + f().テストケース.length + ' 件\n');
}
