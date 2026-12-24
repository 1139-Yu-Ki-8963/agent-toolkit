#!/usr/bin/env node
// 目的: テストが一時フォルダに置く途中の JSON(文の振り分け、既にある DESIGN.md、ルールの文書の読み取り)を、形のファイルに合う中身で作る部品
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
const SHA = 'a'.repeat(64);

// 文の振り分けの 1 件。
export const classRow = (番号, 案, text = `文${番号}`, weight = '') => ({ 番号, file: 'a.md', line: 番号, text, weight, 決まりの対象: '', 案, 順: 5, 重複元: null });

// 既にある DESIGN.md.json。DESIGN.md がないときの中身に、渡した項目を重ねる。
export const existingDesign = (over = {}) => ({ 形: 'なし', name: null, description: null, sha256: 'なし', 出典: [], 規則: [], 最大: Object.fromEntries(['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'].map((k) => [k, 0])), ...over });

// ルールの文書の読み取り。文を持たない文書に、渡した項目を重ねる。
export const ruleDocumentJson = (over = {}) => ({ title: '色', version: SHA, texts: [{ file: 'docs/color.md', text: '# 色\n' }], sentences: [], candidates: [], source: 'docs/color.md', ...over });
