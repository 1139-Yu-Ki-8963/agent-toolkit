#!/usr/bin/env node
// 目的: decide-rule-source の表が、ネットワークを使わずにリソースのページを読めるように、fetch を差し替える。環境変数 STUB_PAGE がないときはつながらない、NG のときは読めない返事にする
// 引数: なし(読み込むと fetch を差し替える)
// 読むもの: 環境変数 STUB_PAGE
// 書くもの: なし
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
globalThis.fetch = async () => { const p = process.env.STUB_PAGE; if (p === undefined) throw new Error('net'); return { ok: p !== 'NG', text: async () => p }; };
