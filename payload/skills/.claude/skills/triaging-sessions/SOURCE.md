# triaging-sessions の出どころ

このファイルは、外部から取り込んだスキル triaging-sessions(元の名前は session-triage)の出どころを記録するファイルです。

- 元の URL: https://github.com/chaenmasahiro0425/claude-session-triage (フォルダ `skills/session-triage`)
- 作者: Masahiro Chaen
- ライセンス: MIT(同じフォルダの `LICENSE` は元のリポジトリの写し)
- 取り込んだコミット: 7308dfd300c171d1b303e194b4f251ee480269a8(2026-10-18)
- 取り込んだ日: 2026-11-24
- 取り込んだファイル: `SKILL.md`、`config.example.json`
- 取り込んだあとに追加したファイル:
  - `references/セッションの名前と状態の決まり.md`(名前の形と状態の決め方)
  - `references/全スキル共通の決まり.md`、`references/前提ツールのインストール.md`、`references/設定と記録の形.md`、`references/スクリプトの説明書.md`(2026-12-07)
  - `scripts/notify-macos.js`、`scripts/tests/notify-macos.test.js`(2026-12-07)
- 元から変えた箇所:
  - 2026-12-03 に、夜中に何もせずに終える `quiet_hours` を追加した。
  - 2026-12-06 に、状態と名前の形を `references/セッションの名前と状態の決まり.md` に従う形に変え、【フォルダ】、`folder_rules`、`folder_fallback_strip_prefixes` をやめた。
  - 2026-12-07 に、`SKILL.md` を skill-factory の雛形「スキルの雛形(phase と step)」の phase と step の形に書き直した。
  - 2026-12-07 に、状態の表記を、絵文字と状態の一言の間に空白を置く形(「🤖 作業中」「🙋💬 返信待ち」「🙋👀 レビュー待ち」「✅ 完了」)に揃え、名前の形を「<絵文字> <状態の一言>：<説明>」にした。
  - 2026-12-07 に、名前の頭が空白のない古い形(「🤖作業中」「🙋💬返信待ち」「🙋👀レビュー待ち」「✅完了」)と「：」で始まるセッションも、説明を変えずに頭だけを付け替えるようにし、古い頭を設定 `legacy_status_prefixes` に置いた。
  - 2026-12-07 に、macOS の通知を、osascript を直接実行する形から、引数の配列で osascript を呼ぶ node のスクリプト `scripts/notify-macos.js` に変えた。
  - 2026-12-07 に、`config.example.json` を `references/config.example.json` に移し、`quiet_hours` と `legacy_status_prefixes` を追加し、使っていなかった `owner` と `language` を除き、`data_dir` と `report_path` をホームのフォルダからの相対パスにした。
  - 2026-12-09 に、スキルの名前を、最初の語が役割を言う動詞になる `triaging-sessions` に変えた。設定と記録の置き場 `.claude/session-triage` と環境変数 `SESSION_TRIAGE_CONFIG` は、前からの設定と記録を使い続けられるように、元の名前のまま残した。
  - 2026-12-24 に、`references/config.example.json` の中身を `references/設定と記録の形.md` の章「既定の値」に移し、`references/config.example.json` をなくした。
- 設定と記録の置き場: 設定ファイルの `data_dir`。設定ファイルの場所は、環境変数 `SESSION_TRIAGE_CONFIG` で指定できる。
