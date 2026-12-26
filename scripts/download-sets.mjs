// 目的: 目的ごとにまとめて配るスキルのセットを決める。zip を作る build-downloads.mjs と、一覧を作る build-skill-catalog.mjs が読む。
// 一覧は、skills の名前の組が目的の流れのスキルと同じ目的に、スキルを入れる欄を出す。
export const PLUGINS = [
  {
    name: 'spec-ledger',
    title: '設計書の仕様の引き継ぎを確かめる',
    description: '要件、設計、コード、テストのつながりを仕様管理票にまとめ、抜けとずれを出す',
    skills: [
      ['generating-specification-ledger', '設計の文書とコードから、仕様管理票を作る'],
      ['reconciling-specification-layers', '仕様管理票をもとに、抜けとずれを出す'],
    ],
    // 共通のスクリプトが読むが、スキルごとに中身が違うファイル。値のスキルのものを shared/ にも置く
    alsoShared: { 'scripts/shape-guard.mjs': 'generating-specification-ledger' },
    needs: 'Claude Code と Node.js',
    ask: '設計の文書は docs/、コードは src/、テストは tests/ にあります。仕様管理票を作って。',
  },
];

// Safari は、保存した zip を自動で展開して zip を消す。Mac の 1 行は、zip があれば展開し、なければ展開済みのフォルダを写す
export const macCommand = (name) => `mkdir -p ~/.claude/skills && cd ~/Downloads && if [ -f ${name}.zip ]; then unzip -o ${name}.zip -d ~/.claude/skills; else cp -R ${name} ~/.claude/skills/; fi`;
export const winCommand = (name) => `Expand-Archive -Force "$HOME\\Downloads\\${name}.zip" "$HOME\\.claude\\skills"`;
