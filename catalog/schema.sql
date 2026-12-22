-- 物の表と値を決める表の形。元は別のリポジトリの DB で、catalog/データ/ の JSON は公開のコマンドが作る。
-- scripts/build-skill-catalog.mjs が、作るたびにメモリの上の SQLite へ読み込み、
-- 主キーの重なりと、ほかの表を指す値(外部キー)を確かめる。DB のファイルは残さない。
PRAGMA foreign_keys = ON;

-- 値を決める表。seq は JSON の並びの順(1 から)。
CREATE TABLE kind (name TEXT PRIMARY KEY, look TEXT NOT NULL);
CREATE TABLE src (name TEXT PRIMARY KEY, seq INTEGER NOT NULL, mark TEXT, look TEXT, line TEXT NOT NULL,
  CHECK ((mark IS NULL) = (look IS NULL)));
CREATE TABLE phase (name TEXT PRIMARY KEY, seq INTEGER NOT NULL, pair TEXT REFERENCES phase(name));
CREATE TABLE cat (name TEXT PRIMARY KEY, seq INTEGER NOT NULL);
CREATE TABLE view (name TEXT PRIMARY KEY, seq INTEGER NOT NULL, line TEXT NOT NULL);

-- 物の表。1 行が 1 つの規約かスキル。
CREATE TABLE item (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL REFERENCES kind(name),
  src TEXT NOT NULL REFERENCES src(name),
  ja TEXT NOT NULL,
  desc TEXT,
  note TEXT,
  all_phases INTEGER NOT NULL CHECK (all_phases IN (0, 1)),
  cat TEXT REFERENCES cat(name),
  url TEXT,
  ver TEXT,
  license TEXT,
  license_checked TEXT,
  author TEXT,
  license_url TEXT
);

-- 物と工程、物と観点の対応。JSON では物の配列(phases、views)に持ち、読み込むときにここへ展開する。
CREATE TABLE item_phase (item TEXT NOT NULL REFERENCES item(id), phase TEXT NOT NULL REFERENCES phase(name), PRIMARY KEY (item, phase));
CREATE TABLE item_view (item TEXT NOT NULL REFERENCES item(id), view TEXT NOT NULL REFERENCES view(name), seq INTEGER NOT NULL, PRIMARY KEY (item, view));
