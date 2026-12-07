# session-triage の出どころ

このファイルは、外部から取り込んだスキル session-triage の出どころを記録するファイルです。

- 元の URL: https://github.com/chaenmasahiro0425/claude-session-triage (フォルダ `skills/session-triage`)
- 作者: Masahiro Chaen
- ライセンス: MIT(同じフォルダの `LICENSE` は元のリポジトリの写し)
- 取り込んだコミット: 7308dfd300c171d1b303e194b4f251ee480269a8(2026-10-18)
- 取り込んだ日: 2026-11-24
- 取り込んだファイル: `SKILL.md`、`config.example.json`
- 取り込んだあとに足したファイル: `references/セッションの名前と状態の決まり.md`(名前の形と状態の決め方)
- 元から変えた箇所:
  - 2026-12-03 に、夜中に何もせずに終える `quiet_hours` を足した。
  - 2026-12-06 に、状態と名前の形を `references/セッションの名前と状態の決まり.md` に従う形(「🤖作業中／🙋💬返信待ち／🙋👀レビュー待ち／✅完了」と「絵文字状態の一言：説明」)に変え、【フォルダ】、`folder_rules`、`folder_fallback_strip_prefixes` をやめた。
- 設定と記録の置き場: 設定ファイルの `data_dir`。設定ファイルの場所は、環境変数 `SESSION_TRIAGE_CONFIG` で指定できる。
