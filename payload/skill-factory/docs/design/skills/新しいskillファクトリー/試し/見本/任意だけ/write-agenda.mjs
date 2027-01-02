// 引数: 整理した追加の議題の JSON のパス。議題の案.md を書く
import fs from 'node:fs';
try {
  const { title } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const extra = title ? [`- ${title}`] : [];
  fs.writeFileSync('議題の案.md', ['会議の議題の案', '- 前回の宿題の確認', '- 次回の日程', ...extra, ''].join('\n'));
} catch (e) { console.error(`理由: 整理した追加の議題の JSON を読めないか、議題の案.md を書けない(${e.message})。ユーザーが次にすること: もう一度実行する。`); process.exit(1); }
