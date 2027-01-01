// 目的: 準備の検査/まとめ.sql/secrets.sql に、secrets/ が git の除外に当たるかを、git のコマンドで聞いて渡す。値の突き合わせは、決まりが 決まり/まとめ.sql/秘密の当たり.sql で行う
// 引数: なし
// 読むもの: カレントの e2e のフォルダの git の設定
// 書くもの: なし
import { spawnSync } from 'node:child_process';

const git = (...a) => spawnSync('git', a, { encoding: 'utf8' }).status === 0;

export default () => {
  // secrets/ のフォルダが除外に当たるかを聞くのは、*.env のような行だけがあるときに、secrets/ のほかのファイルが git に載るのを見つけるため。users.env も聞くのは、git に載せたあとのファイルを見つけるため
  const 中 = git('rev-parse', '--show-toplevel');
  return { 秘密: { git: { 中, フォルダの除外: 中 && git('check-ignore', '-q', '--no-index', 'secrets/'), ファイルの除外: 中 && git('check-ignore', '-q', 'secrets/users.env') } } };
};
