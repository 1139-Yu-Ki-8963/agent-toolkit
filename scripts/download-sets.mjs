// 目的: 自分の PC に入れられる目的と、zip の名前を決める。zip を作る build-downloads.mjs と、一覧を作る build-skill-catalog.mjs が読む。
// どの zip も、同じ 1 つのプラグイン KIT のフォルダを持つ。2 つ以上の目的を入れても、共通のファイルとスキルは 1 つずつになる。
// スキルの組は、catalog/データ/目的.json の、goal と同じ名前の目的の流れから決まる。
export const KIT = 'agent-toolkit';

const BROWSER = 'npm(画面を開くスキルが、使うときに Playwright とブラウザを入れるか聞きます)';
export const PLUGINS = [
  { name: 'design-doc-check', goal: '設計書を AI に渡せるか確かめる', needs: 'Claude Code と Node.js', ask: 'docs/基本設計/貸出機能.md を基本設計として AI への入力の点検をして' },
  { name: 'spec-ledger', goal: '設計書の仕様の引き継ぎを仕様のトレーサビリティで確かめる', needs: 'Claude Code と Node.js', ask: '設計の文書は docs/、コードは src/、テストは tests/ にあります。仕様管理票を作って。' },
  { name: 'design-md-setup', goal: 'プロジェクトにデザインの仕組み(DESIGN.md と lint の hook)を入れる', needs: `Claude Code と Node.js と ${BROWSER}`, ask: 'このプロジェクトの画面の見た目の現状を調べて。' },
  { name: 'design-md-check', goal: '画面を DESIGN.md で検査して直す', needs: `Claude Code と Node.js と ${BROWSER}。プロジェクトの DESIGN.md`, ask: 'DESIGN.md で src/pages/login.tsx の画面を突き合わせて、修正まで進めて。画面のパス: /login' },
  { name: 'ui-accessibility', goal: '画面のアクセシビリティを axe-core で検査する', needs: `Claude Code と Node.js と ${BROWSER}`, ask: 'http://localhost:3000/orders の画面のアクセシビリティの違反を、axe-core で検査して。' },
  { name: 'ui-screenshot-diff', goal: '画面の見た目の差を前回の写真と比べて見つける', needs: `Claude Code と Node.js と ${BROWSER}。画面を開けるアプリと、ログインする利用者の ID とパスワード(調べる前の e2e/ の準備は、この zip のスキルで作ります)`, ask: 'このプロジェクトの既存の利用者で、E2E の利用者のファイルを作って。' },
  { name: 'design-md-feedback', goal: '繰り返し出た画面の指摘を DESIGN.md の規則に反映する仕組みを取り入れる', needs: 'Claude Code と Node.js と git。プロジェクトの DESIGN.md', ask: '繰り返し出ている指摘を DESIGN.md の規則に戻して。lint も見て。' },
  { name: 'test-cases', goal: 'テストケースを作る', needs: `Claude Code と Node.js と ${BROWSER}`, ask: 'docs/入力の定義.json を確かめて。' },
  { name: 'e2e-test', goal: 'E2E テストを流す', needs: `Claude Code と Node.js と ${BROWSER}`, ask: 'このプロジェクトの既存の利用者で、E2E の利用者のファイルを作って。' },
  { name: 'ui-breakage', goal: '画面を悪いデータで壊して、崩れを見る', needs: `Claude Code と Node.js と ${BROWSER}`, ask: 'src/会員の一覧.html の画面の崩れを、最悪のデータで確かめて。' },
  { name: 'ui-alignment', goal: '画面の部品の並びのずれを測って直す', needs: `Claude Code と Node.js と ${BROWSER}。画面を開けるアプリと、ログインする利用者の ID とパスワード(調べる前の e2e/ の準備は、この zip のスキルで作ります)`, ask: 'このプロジェクトの既存の利用者で、E2E の利用者のファイルを作って。' },
  { name: 'text-check', goal: 'AI の書く文を読みやすく揃える', needs: 'Claude Code と Node.js と npm(textlint を使うスキルが、使うときに入れるか聞きます)', ask: 'textlint の禁止語に「爆速」を追加して。設定のフォルダは config/textlint。' },
  { name: 'skill-guide', goal: 'スキルの案内を作る', needs: 'Claude Code と Node.js', ask: '.claude/skills/summarizing-logs の guide.html を作って。' },
  { name: 'skill-inspection', goal: 'スキルの重なりと危険を調べる', needs: 'Claude Code と Node.js', ask: '.claude/skills/summarizing-logs の構造と危険を調べて。' },
  { name: 'skill-run', goal: '作り終えたスキルを題材で流して確かめる', needs: 'Claude Code と Node.js', ask: 'この検証計画書で検証を進めて docs/検証/検証計画.md' },
  { name: 'session-watch', goal: '並行するセッションを見回る', needs: 'Claude Code と Node.js', ask: 'セッションを整理して。' },
  { name: 'daily-report', goal: '本日の成果を報告する', needs: 'Claude Code と Node.js と git', ask: '今日の成果を報告して。' },
  { name: 'mermaid-html', goal: 'Mermaid の図を読める HTML にする', needs: 'Claude Code と Node.js と npm(使うときに Hugo を入れるか聞きます)', ask: 'docs/flow.md を HTML に変換して。出力先は docs/flow-html。' },
  { name: 'handover-page', goal: 'プロジェクトへ渡すフォルダの説明を作る', needs: `Claude Code と Node.js と ${BROWSER}`, ask: '渡す一式/一式の設定.json から、渡す一式/ の説明の HTML を作って。' },
];

// フォルダを丸ごと配るセット。スキルが、同じフォルダの規約、hook、画面、output/ を使うので、KIT には入れず、開いて使う作業フォルダとして配る。
// dir は payload の下のフォルダ。zip の中は <zip の名前>/ の形で、~/<zip の名前>/ に置く
export const FOLDERS = [
  { name: 'skill-factory', goal: 'スキルを作る', dir: 'skill-factory', needs: 'Claude Code と Node.js と npm(フォルダを置くときに、検査用の部品を npm から入れます)', ask: '会議のメモを要約するスキルを作って' },
];
export const folderMac = (name) => `cd ~/Downloads && if [ -f ${name}.zip ]; then unzip -oq ${name}.zip; fi && mkdir -p ~/${name} && cp -R ${name}/. ~/${name}/ && node ~/${name}/shared-scripts/install-tools/install-tools.mjs`;
export const folderWin = (name) => `cd "$HOME\\Downloads"; Expand-Archive -Force ${name}.zip .; mkdir -Force "$HOME\\${name}" | Out-Null; Copy-Item -Recurse -Force ${name}\\* "$HOME\\${name}\\"; node "$HOME\\${name}\\shared-scripts\\install-tools\\install-tools.mjs"`;
export const folderOpen = (name) => `cd ~/${name} && claude`;

// zip の中は <zip の名前>/<KIT>/ の形。Safari は、保存した zip を自動で展開して zip を消すので、zip があれば展開してから、展開したフォルダの中の KIT を写す
export const macCommand = (name) => `cd ~/Downloads && if [ -f ${name}.zip ]; then unzip -oq ${name}.zip; fi && mkdir -p ~/.claude/skills && cp -R ${name}/${KIT} ~/.claude/skills/`;
export const winCommand = (name) => `cd "$HOME\\Downloads"; Expand-Archive -Force ${name}.zip .; mkdir -Force "$HOME\\.claude\\skills" | Out-Null; Copy-Item -Recurse -Force ${name}\\${KIT} "$HOME\\.claude\\skills\\"`;
