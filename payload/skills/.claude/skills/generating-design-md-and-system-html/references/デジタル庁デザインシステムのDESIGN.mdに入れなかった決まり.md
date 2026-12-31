# DESIGN.md に入れなかった決まり

出典：デジタル庁デザインシステムウェブサイト(https://design.digital.go.jp/dads/)、PDL1.0(https://www.digital.go.jp/resources/open_data/public_data_license_v1.0)

この DESIGN.md は、デジタル庁デザインシステムのドキュメント(Markdown)(https://design.digital.go.jp/dads/)を、agent-toolkit の generating-design-md-and-system-html が DESIGN.md の形に加工して作成したものです。デジタル庁が作成したものではありません。

## 目次

- 出典
- 入れなかった決まり

## 出典

- S1: デジタル庁デザインシステム ドキュメント(Markdown)(場所: https://design.digital.go.jp/dads/dads-markdown-20261127.zip、version: a615792d1ddcf0f27e21e0a744e92436329f41db8ecf1c5d47365fb5b58d01f9)

## 入れなかった決まり

**1. S1 components/accordion/index.md 注意が必要なケース**
- 決まりの引用: S1 components/accordion/index.md 「表示領域をコンパクトにするためだけにアコーディオンを使ってはいけません」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**2. S1 components/accordion/index.md 注意が必要なケース**
- 決まりの引用: S1 components/accordion/index.md 「内容が重要なときにアコーディオンを使ってはいけません」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**3. S1 components/blockquote/index.md 本文の見栄えのために引用ブロックを使ってはいけません**
- 決まりの引用: S1 components/blockquote/index.md 「コラムのように文脈を切り替えたり、本文を強調したりする目的では使用しないでください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**4. S1 components/bottom-navigation/index.md \[エラー]このコンポーネントの使用は非推奨です（deprecated）**
- 決まりの引用: S1 components/bottom-navigation/index.md 「やむを得ず使用する場合は、不利益があるユーザーの存在を踏まえたうえで注意深く使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**5. S1 components/button/index.md ボタンの無効化（disabled）における注意点**
- 決まりの引用: S1 components/button/index.md 「どうしてもボタンを無効化しなければならない場合は、無効ボタンのすぐ近くに、なぜ無効なのかあるいはどうすれば有効化できるのかを具体的に表示しましょう。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**6. S1 components/button/index.md aria-disabledを用いる際の注意点**
- 決まりの引用: S1 components/button/index.md 「この時、背景色とのコントラスト比が3:1以上になってしまうと、無効状態に見えない場合があるため注意が必要です。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**7. S1 components/button/index.md ボタンの重要度を色の違いのみで区別しない**
- 決まりの引用: S1 components/button/index.md 「ボタンの重要度の視覚的な違いを色の違いのみで区別してはなりません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**8. S1 components/carousel/index.md カルーセルが必要な場合は本コンポーネントを使用する**
- 決まりの引用: S1 components/carousel/index.md 「それを踏まえたうえでもカルーセルを使用する場合は、必ず本コンポーネントを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**9. S1 components/chip-label/index.md 多くの色を使わない**
- 決まりの引用: S1 components/chip-label/index.md 「必要な場合にのみ色を使い、テキストで状態や分類を明示してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**10. S1 components/chip-label/index.md アクセントカラーを使う場合はコントラストに注意する**
- 決まりの引用: S1 components/chip-label/index.md 「チップラベルにアクセントカラーを使う場合は、文字や輪郭と背景色のコントラストを確保してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**11. S1 components/chip-label/index.md ユーザーが指定した値を扱う場合はチップタグを使う**
- 決まりの引用: S1 components/chip-label/index.md 「ユーザーが選択または入力した値をアイテムにして並べる場合は、チップタグを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**12. S1 components/chip-tag/index.md 状態や分類を示す場合はチップラベルを使う**
- 決まりの引用: S1 components/chip-tag/index.md 「コンテンツが持つ状態や分類を示す場合は、チップラベルを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**13. S1 components/combobox/index.md 絞り込む必要がない場合はセレクトボックスを使う**
- 決まりの引用: S1 components/combobox/index.md 「選択肢から単に選ぶだけの場合は、セレクトボックスを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**14. S1 components/combobox/index.md 候補の提示が不要な場合はインプットテキストを使う**
- 決まりの引用: S1 components/combobox/index.md 「自由入力だけで足り、入力候補を出す必要がない場合は、インプットテキストを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**15. S1 components/date-picker/index.md カレンダー**
- 決まりの引用: S1 components/date-picker/index.md 「それ以外の年月をデフォルトに表示するべき合理的な理由がある場合を除きます。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**16. S1 components/description-list/index.md データを比較する場合はテーブルを使う**
- 決まりの引用: S1 components/description-list/index.md 「各項目の値を並べて比較したり、行と列で構造化したりする必要がある情報には、テーブルを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**17. S1 components/description-list/index.md セクションの主題を示す場合は見出しコンポーネントを使う**
- 決まりの引用: S1 components/description-list/index.md 「セクションの主題を示す必要がある場合は、説明リストの項目名で見出しを表現するのではなく、見出しコンポーネントを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**18. S1 components/description-list/index.md 複数の情報や操作を含む項目にはリソースリストを使う**
- 決まりの引用: S1 components/description-list/index.md 「名前と説明などのペアだけでなく、複数の情報や、選択などの操作を含む項目を一覧表示する場合は、リソースリストを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**19. S1 components/disclosure/index.md 注意が必要なケース**
- 決まりの引用: S1 components/disclosure/index.md 「表示領域をコンパクトにするためだけにディスクロージャーを使ってはいけません」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**20. S1 components/disclosure/index.md 注意が必要なケース**
- 決まりの引用: S1 components/disclosure/index.md 「内容が重要なときにディスクロージャーを使ってはいけません」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**21. S1 components/disclosure/index.md 注意が必要なケース**
- 決まりの引用: S1 components/disclosure/index.md 「ディスクロージャーを展開せずとも、セクション内の地の文章・コンテンツだけで必要最低限の情報が伝達できるようになっていなければなりません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**22. S1 components/divider/index.md マージン**
- 決まりの引用: S1 components/divider/index.md 「また、ディバイダーは、余白をより明確にするための視覚的な補助ですので、ディバイダーなしで文意が伝わらないようなコンテンツ構成にしてはなりません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**23. S1 components/drawer/index.md 破壊的な操作の確認や短いメッセージの表示には、ドロワーではなく、モーダルダイアログを使う**
- 決まりの引用: S1 components/drawer/index.md 「削除などの破壊的な操作の確認や、短いメッセージの表示には、ドロワーではなく、モーダルダイアログを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**24. S1 components/emergency-banner/index.md 悪い例(緊急時バナーのタイトル)**
- 決まりの引用: S1 components/emergency-banner/index.md 「バナータイトルには緊急性をもって知らせるべき具体的な警告の概要を記述しなければなりません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**25. S1 components/emergency-banner/index.md 長すぎるバナーデスクリプションを避ける**
- 決まりの引用: S1 components/emergency-banner/index.md 「緊急性と内容の把握が可能な簡潔なタイトルとデスクリプションとする必要があります。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**26. S1 components/heading/index.md 無理に見出しを挿入しない**
- 決まりの引用: S1 components/heading/index.md 「物語や発話録など、見出しを挿入することが適当でない文書に見出しを追加する必要はありません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**27. S1 components/heading/index.md 見出しを伴うコンポーネントを動的に挿入する場合に見出しのレベルをセクション構造に合わせる**
- 決まりの引用: S1 components/heading/index.md 「できる限り、挿入されたコンポーネント内の見出しレベルがページのセクション構造上において適切なレベルになるよう調整してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**28. S1 components/horizontal-menu/index.md 項目数が多すぎる場合は整理する**
- 決まりの引用: S1 components/horizontal-menu/index.md 「項目を整理し、必要に応じて階層化を検討してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**29. S1 components/horizontal-menu/index.md モバイル画面での表示を考慮する**
- 決まりの引用: S1 components/horizontal-menu/index.md 「画面幅が狭いデバイスでは、水平メニューの内容をハンバーガーメニューボタンとモバイルメニューで表示することを検討してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**30. S1 components/horizontal-menu/index.md 同じ主題のコンテンツを切り替える場合はタブを使う**
- 決まりの引用: S1 components/horizontal-menu/index.md 「同じ主題のコンテンツを、概要・仕様・レビューなどの観点で切り替える場合は、水平メニューではなくタブを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**31. S1 components/image-slider/index.md 見出しの主題に関する画像だけを入れる**
- 決まりの引用: S1 components/image-slider/index.md 「イメージスライダーには、見出しで示した主題に関する画像だけを入れてください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**32. S1 components/input-text/index.md サポートテキスト**
- 決まりの引用: S1 components/input-text/index.md 「必要十分なサポートテキストをあらかじめ提示しなければなりません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**33. S1 components/input-text/index.md 入力値の文字種を限定しない**
- 決まりの引用: S1 components/input-text/index.md 「半角カタカナ、全角英数、ハイフンまたは長音記号等の入力を求める場合、それら文字種の入力のしにくさを鑑みて、自動変換による入力支援を行うことを推奨します。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**34. S1 components/input-text/index.md 入力値の文字種を限定しない**
- 決まりの引用: S1 components/input-text/index.md 「自動変換するタイミングは、送信ボタン押下時または確認画面表示時が望ましい。」
- 入れなかった理由: DESIGN.md の 8 つの節のどれにも当たらない

**35. S1 components/language-selector/index.md デザインスタイルのバリエーション**
- 決まりの引用: S1 components/language-selector/index.md 「必要な場合はサイトやアプリケーションのデザインスタイルに合わせて角の形状やカラーを調整し、全体としてのデザインの一貫性を常に保つよう心掛けてください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**36. S1 components/language-selector/index.md フォームで言語を選ぶときは、セレクトボックスを使う**
- 決まりの引用: S1 components/language-selector/index.md 「申請フォームで希望する言語を選ぶ場合など、入力項目として言語を扱うときは、セレクトボックスを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**37. S1 components/language-selector/index.md 言語以外の項目を切り替えるときは、メニューリストボックスを使う**
- 決まりの引用: S1 components/language-selector/index.md 「言語以外の項目を同じ形で切り替える場合は、メニューリストボックスを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**38. S1 components/list/index.md 項番タイプ / 階層と表示**
- 決まりの引用: S1 components/list/index.md 「3桁以上になり得る場合は必要に応じて幅を広げてください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**39. S1 components/menu-list-box/index.md 表示言語の切り替えには、ランゲージセレクターを使う**
- 決まりの引用: S1 components/menu-list-box/index.md 「表記や配置が決まっているため、表示言語の切り替えには、ランゲージセレクターを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**40. S1 components/modal-dialog/index.md 告知情報の表示にモーダルダイアログを使わない**
- 決まりの引用: S1 components/modal-dialog/index.md 「告知情報は一時的に表示するのではなく、ページ内で常に伝える必要があります。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**41. S1 components/notice-block/index.md 本文の調子を変えるための装飾として使ってはいけません**
- 決まりの引用: S1 components/notice-block/index.md 「コラムのように文脈を切り替えたり、本文を強調したりする目的では使用しないでください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**42. S1 components/notice-block/index.md 必ず読んでほしい情報には使わない**
- 決まりの引用: S1 components/notice-block/index.md 「注釈ブロックが読み飛ばされても、本文だけで内容が分かるようにしてください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**43. S1 components/notice-block/index.md 補足情報を折りたたんで提示するときはディスクロージャーを組み合わせて使う**
- 決まりの引用: S1 components/notice-block/index.md 「ただし、ディスクロージャーの内容が重要な情報で、必ず展開しないといけないような場合は、ディスクロージャーを使用することができません。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**44. S1 components/notification-banner/index.md ノティフィケーションバナーにリンクがない場合**
- 決まりの引用: S1 components/notification-banner/index.md 「また、ユーザー自身の操作で再度表示できるようにする救済措置も必要になることに留意してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**45. S1 components/notification-banner/index.md ページ上部への配置**
- 決まりの引用: S1 components/notification-banner/index.md 「通常ノティフィケーションバナーはページの上部のファーストビューで必ずユーザーに見える箇所へ配置し、視認性を高めます。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**46. S1 components/page-navigation/index.md 一連の手続きを示す場合はステップナビゲーションを使う**
- 決まりの引用: S1 components/page-navigation/index.md 「複数のステップからなる手続き全体の現在位置と流れを提示する場合は、ページナビゲーションではなくステップナビゲーションを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**47. S1 components/progress-indicator/index.md 手続き全体の進行状況を示す場合はステップナビゲーションを使う**
- 決まりの引用: S1 components/progress-indicator/index.md 「申請手続きや登録フローなど、複数のステップからなる手続き全体の現在位置と流れを提示する場合は、ステップナビゲーションを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**48. S1 components/resource-list/index.md データの比較や分析にはテーブルを使う**
- 決まりの引用: S1 components/resource-list/index.md 「リソースリストは各アイテムが独立した情報として提示される場合に使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**49. S1 components/resource-list/index.md シンプルな項目の列挙には箇条書きリストを使う**
- 決まりの引用: S1 components/resource-list/index.md 「タイトルだけを列挙する場合や、複数の属性を持たないシンプルな項目を並べる場合は、箇条書きリストを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**50. S1 components/resource-list/index.md 名前と説明のペアだけを示す場合は説明リストを使う**
- 決まりの引用: S1 components/resource-list/index.md 「用語と説明、名前と値などのペアを並べるだけの場合は、説明リストを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**51. S1 components/scroll-top-button/index.md \[エラー]このコンポーネントの使用は非推奨です（deprecated）**
- 決まりの引用: S1 components/scroll-top-button/index.md 「やむを得ず使用する場合は、不利益があるユーザーの存在を踏まえたうえで注意深く使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**52. S1 components/search-box/index.md データテーブルの絞り込みにはテーブルコントロールを使う**
- 決まりの引用: S1 components/search-box/index.md 「ただし、複数の条件を組み合わせて検索するときは、詳細検索パネルを備えた検索ボックスを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**53. S1 components/step-navigation/index.md 一時的な処理の待機状態にはプログレスインジケーターを使う**
- 決まりの引用: S1 components/step-navigation/index.md 「データの読み込みや処理の完了を待つ場合など、手続き全体ではなく一時的な処理中の状態を示す場合は、プログレスインジケーターを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**54. S1 components/step-navigation/index.md ページやコンテンツの前後移動にはページナビゲーションを使う**
- 決まりの引用: S1 components/step-navigation/index.md 「順番に並んだページやコンテンツを前後に移動する場合は、ページナビゲーションを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**55. S1 components/switch/index.md その場で結果が分からない場合はチェックボックスやラジオボタンを使う**
- 決まりの引用: S1 components/switch/index.md 「スイッチを操作したその場で結果が分からないものには、スイッチを使わずチェックボックスやラジオボタンを使ってください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**56. S1 components/tab/index.md 複数のセクションを同時に表示したい場合はアコーディオンを使う**
- 決まりの引用: S1 components/tab/index.md 「複数のセクションを同時に開いて比較したい場合は、アコーディオンを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**57. S1 components/tab/index.md 一連の手続きの進行を示す場合はステップナビゲーションを使う**
- 決まりの引用: S1 components/tab/index.md 「完了までに必要な作業を順序立てて示し、現在の進行状況を把握できるようにする場合は、ステップナビゲーションを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**58. S1 components/tab/index.md フィルタリングにはタブを使わない**
- 決まりの引用: S1 components/tab/index.md 「条件で項目を絞り込む操作には、目的に合ったフォームコントロールを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**59. S1 components/table-control/index.md テーブル内で完結する操作はテーブルの機能を使う**
- 決まりの引用: S1 components/table-control/index.md 「行の選択や列の並び替えなど、テーブル内で完結する操作はテーブル／データテーブルの機能を使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**60. S1 components/table-control/index.md 複数の条件を組み合わせて検索するときは、詳細検索パネルを備えた検索ボックスを使う**
- 決まりの引用: S1 components/table-control/index.md 「検索対象や条件を複数組み合わせた詳細な検索が必要な場合は、詳細検索パネルを備えた検索ボックスを使用してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**61. S1 components/textarea/index.md 文字数カウンター**
- 決まりの引用: S1 components/textarea/index.md 「最大文字数が、おおむね20文字を超える、もしくは、入力フィールド内でスクロールが必要な文字数以上の場合は、文字数カウンターを合わせて表示することで、入力者が目視で入力した文字数を把握できるようにします。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**62. S1 components/toc/index.md 見出しの階層構造が複雑な場合は階層を絞ってください**
- 決まりの引用: S1 components/toc/index.md 「必要に応じて、含める見出しの階層を限定してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**63. S1 components/utility-link/index.md 参考例**
- 決まりの引用: S1 components/utility-link/index.md 「ユーティリティリンクに配置されるリンクはユーザーが頻繁にアクセスするリンク、例えば、「お問合わせ」、「よくあるご質問」、「ヘルプ」、「アクセス」など、また法的に必要性のある「プライバシーポリシー」などが含まれます。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**64. S1 foundations/color/index.md キーカラーの例**
- 決まりの引用: S1 foundations/color/index.md 「スクリーンショット：青（Blue）のキーカラーの例を示すカラーチップ。プライマリーカラー、セカンダリーカラー、ターシャリカラー、および背景色で、明るさによる違いをもつ。」
- 入れなかった理由: 図や画像の中の値を文で書き直せない

**65. S1 foundations/color/index.md 検索ハイライトカラー**
- 決まりの引用: S1 foundations/color/index.md 「検索ハイライトのカラーです。シアンまたはマゼンタから選べます。」
- 入れなかった理由: 図や画像の中の値を文で書き直せない

**66. S1 foundations/color/index.md アクセントカラー**
- 決まりの引用: S1 foundations/color/index.md 「アクセントカラーを多用するとカラースキームの一貫性を損ねた印象を与える場合があるので注意が必要です。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**67. S1 foundations/color/index.md カラー （ カラーパレット ）**
- 決まりの引用: S1 foundations/color/index.md 「実際のカラーのデータはデザインデータ（Figma）を参照してください。」
- 入れなかった理由: 図や画像の中の値を文で書き直せない

**68. S1 foundations/color/index.md 色覚多様性への配慮**
- 決まりの引用: S1 foundations/color/index.md 「カラーユニバーサルデザイン推奨配色セットを参考にして、キーカラー等のカラーパレットを選定する」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**69. S1 foundations/corner-shapes/index.md 角の形状 （ 概要 ）**
- 決まりの引用: S1 foundations/corner-shapes/index.md 「その場合は、コンポーネントごとに角丸半径を調整し、視覚的に統一感と一貫性を保てるようにして下さい。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**70. S1 foundations/elevation/index.md ドロップシャドウとエレベーション**
- 決まりの引用: S1 foundations/elevation/index.md 「サービス全体で使用するコンポーネントがそれぞれどのような高さレベルをもつかを定義し、高さレベルに応じたStyle 1～8のドロップシャドウを適用してください。」
- 入れなかった理由: 図や画像の中の値を文で書き直せない

**71. S1 foundations/elevation/index.md 高さレベルの基準**
- 決まりの引用: S1 foundations/elevation/index.md 「ただし、過度なエレベーション定義は避けてください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**72. S1 foundations/elevation/index.md ダークモードのエレベーション**
- 決まりの引用: S1 foundations/elevation/index.md 「ダークモードを考慮したデザイン設計を行う場合は、あらかじめ、ダイアログなどのオーバーレイ要素の高さや、オーバーレイシェードのような視線遮断のための表現をどのようにするのかを、コントラストの考慮を含め、最初から策定しておく必要があります。」
- 入れなかった理由: DESIGN.md の 8 つの節のどれにも当たらない

**73. S1 foundations/layout/index.md ブレークポイント**
- 決まりの引用: S1 foundations/layout/index.md 「デジタル庁デザインシステムでは、ブレークポイントを1つ設定する想定で、作例などにおいてデスクトップ向けと、モバイルデバイス等のそれ以外の環境向けの、ふたつのレイアウトを提供しています。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**74. S1 foundations/layout/index.md グリッドを基本としたレイアウト**
- 決まりの引用: S1 foundations/layout/index.md 「目的や用途に応じた最適なカラムレイアウトを選択してください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**75. S1 foundations/link-text/index.md 新規タブを開くリンク、ウェブページ以外へのリンク**
- 決まりの引用: S1 foundations/link-text/index.md 「サイトごとのポリシーに従って、どういったリンクの場合に新規タブを開くリンクとするかを決定してください。」
- 入れなかった理由: DESIGN.md の 8 つの節のどれにも当たらない

**76. S1 foundations/link-text/index.md リンクの目的を明確にする**
- 決まりの引用: S1 foundations/link-text/index.md 「リンク先の情報を具体的に判断可能なテキストをリンクテキスト自体とするようにします。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**77. S1 foundations/spacing/index.md 余白のルールの考え方**
- 決まりの引用: S1 foundations/spacing/index.md 「余白の一貫性を保ち、統一感のあるレイアウトを作成します。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**78. S1 foundations/typography/index.md Standard (Std)**
- 決まりの引用: S1 foundations/typography/index.md 「見出しは大きさの段階によって数種必要となりますが、見出しとして常に本文との違いが視覚的に明確になるように設定します。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**79. S1 foundations/typography/index.md 閲覧者による表示フォントの変更**
- 決まりの引用: S1 foundations/typography/index.md 「テキストサイズが変更されてもページの読みやすさや提供される機能が変わらないようにしてください。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**80. S1 foundations/typography/index.md テキスト表示に関する留意事項**
- 決まりの引用: S1 foundations/typography/index.md 「タイポグラフィの設計に関わらず、読み書き障害又は視覚の障害のある人のコンテンツ閲覧を考慮し、テキストブロックのグリフ幅は半角80文字（全角40文字）程度を目安とすることが求められています。」
- 入れなかった理由: 画面のファイルでも画面でも合否が 1 つに決まらない

**81. S1 guidance/accessibility/index.md デジタル庁デザインシステムとアクセシビリティの関係**
- 決まりの引用: S1 guidance/accessibility/index.md 「一方で、デザインシステムを利用して開発されるウェブサイトが独自にもつコンテンツ自体のアクセシビリティは、各ウェブサイトの制作者の側にて確保する必要があります。」
- 入れなかった理由: DESIGN.md の 8 つの節のどれにも当たらない
