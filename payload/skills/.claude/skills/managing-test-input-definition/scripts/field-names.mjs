#!/usr/bin/env node
// 目的: 入力の定義の JSON の欄の名前、欄が取る値、画面の名前、することの選択肢を、スキルの中の 1 か所で持つ
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
export const F = {
  chat: 'チャットで渡す情報',
  folders: '資料のフォルダ',
  values: 'パスの中の値',
  mapping: '資料との対応',
  rules: 'テストの決めごと',
};
export const HOW = ['チャットで渡す', '業務の流れのページから', 'フォルダにあるものを全部'];
export const SCREEN_NAME = '入力の定義を確かめる.html';
export const ACTIONS = ['確かめる', '新しく作る', '直す', '画面を作り直す'];
