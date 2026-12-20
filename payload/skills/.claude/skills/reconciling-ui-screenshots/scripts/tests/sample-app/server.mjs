// テスト用の架空のアプリ。環境変数 VRT_VARIANT が b のときは、トップの見た目を変える。
import http from 'node:http';
let counter = 0;
const variant = process.env.VRT_VARIANT === 'b' ? 'b' : 'a';
const page = (head, body) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>body{font-family:sans-serif;margin:24px}${head}</style></head><body>${body}</body></html>`;
const pages = {
  '/': () => page(
    `h1{color:${variant === 'a' ? '#1f4e8c' : '#b42318'}}.box{width:240px;height:80px;background:${variant === 'a' ? '#e8eef7' : '#fdecea'};border:2px solid #333}`,
    `<h1>注文の一覧</h1><div class="box">${variant === 'a' ? '2 件' : '3 件'}</div><p>順番に並べて表示する。</p>`),
  // 時刻と乱数を描き、動き続ける部品と、1 度だけ動く部品を持つ画面。
  '/clock': () => page(
    '@keyframes spin{to{transform:rotate(360deg)}}@keyframes fade{from{opacity:0}to{opacity:1}}.spin{width:40px;height:40px;border:6px solid #999;border-top-color:#333;border-radius:50%;animation:spin 1s linear infinite}.fade{animation:fade 1s forwards;background:#cfe;padding:8px}',
    '<h1>時計</h1><p id="t"></p><p id="r"></p><div class="spin"></div><div class="fade">1 度だけ動く</div><script>document.getElementById("t").textContent=new Date().toISOString();document.getElementById("r").textContent=String(Math.random());</script>'),
  // 読み込みのたびに値が変わる画面(サーバーの数を 1 つずつ増やして描く)。隠す箇所の確かめに使う。
  '/jitter': () => page('', `<h1>揺れる画面</h1><p>値: <span id="j">${++counter}</span></p>`),
  '/tall': () => page('section{height:100vh;background:linear-gradient(#fff,#cde)}', '<section>全画面の高さの区画</section><p>最後の行</p>'),
};
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  res.setHeader('content-type', 'text/html; charset=utf-8');
  const f = pages[u.pathname];
  if (!f) { res.statusCode = 404; res.end(page('', 'なし')); return; }
  res.end(f());
}).listen(Number(process.env.PORT), '127.0.0.1');
