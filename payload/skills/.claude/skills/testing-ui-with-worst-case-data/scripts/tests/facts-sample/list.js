// 架空の一覧の描画(テスト用の見本)
function render(rows) {
  return rows.map(r => '<tr><td>' + r.name.charAt(0) + r.name + '</td><td>' + r.email + '</td></tr>').join('');
}
// 架空の入力の検証: name は必須で最大 40 文字
const schema = { name: { required: true, maxLength: 40 } };
