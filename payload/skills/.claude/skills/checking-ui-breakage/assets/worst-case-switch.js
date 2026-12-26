// 点検用のデータの切り替え。ブラウザで読む素の JS。点検用のデータと同じフォルダに写して使い、写した先では書き換えない。
// URL のパラメータ ?data=(sample、worst、empty、one、many、stop)で状態を選び、画面の下の中央に切り替えを出す。?data= がないときは何もしない。
// 置くもの: window.worstCaseState(選ばれた状態か null)、window.worstCasePick(normal, sets, enabled)、window.worstCaseUrl(url)。
(function () {
  'use strict';
  var STATES = [['sample', 'ふだんのデータ'], ['worst', '点検用のデータ'], ['empty', '0 件'], ['one', '1 件'], ['many', '1,000 件'], ['stop', '処理が止まる値']];
  var enabled = true;
  var state = null;
  try {
    // URL のほかの指定の値を混ぜずに、data の値だけを取り出すため。
    var m = /[?&]data=([^&#]*)/.exec(window.location.search || '');
    var v = m ? decodeURIComponent(m[1]) : null;
    for (var i = 0; i < STATES.length; i++) if (STATES[i][0] === v) state = v;
  } catch (e) { state = null; }
  window.worstCaseState = state;

  window.worstCasePick = function (normal, sets, enabledFlag) {
    if (enabledFlag === false) { enabled = false; remove(); return normal; }
    if (state === null || state === 'sample' || !sets || sets[state] === undefined) return normal;
    return sets[state];
  };

  window.worstCaseUrl = function (url) {
    // ? や # の付いた URL でも、拡張子の前だけを点検用の名前に変え、2 回呼ばれても 2 重に変えないため。
    return String(url).replace(/(?<!\.worst-case)\.json(?=[?#]|$)/, '.worst-case.json');
  };

  function remove() {
    try { var el = window.document.querySelector('[data-worst-case-switch]'); if (el && el.remove) el.remove(); } catch (e) { /* 何もしない */ }
  }

  function go(key) {
    var u = new URL(window.location.href);
    u.searchParams.set('data', key);
    window.location.href = u.toString();
  }

  function render() {
    if (state === null || !enabled) return;
    var d = window.document;
    if (d.querySelector('[data-worst-case-switch]')) return;
    var box = d.createElement('div');
    box.setAttribute('data-worst-case-switch', '');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '表示するデータの切り替え');
    box.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:2px;padding:2px;background:#d9d9de;border-radius:999px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;line-height:1;';
    STATES.forEach(function (s) {
      var b = d.createElement('button');
      b.type = 'button';
      b.textContent = s[1];
      b.setAttribute('data-state', s[0]);
      b.setAttribute('aria-pressed', s[0] === state ? 'true' : 'false');
      b.style.cssText = 'border:0;border-radius:999px;padding:7px 12px;cursor:pointer;font:inherit;white-space:nowrap;transition:none;color:#1c1c1e;background:' + (s[0] === state ? '#fff' : 'transparent') + ';';
      b.addEventListener('click', function () { go(s[0]); });
      box.appendChild(b);
    });
    (d.body || d.documentElement).appendChild(box);
  }

  // 画面を描く処理と独立に出す。描く処理が止まっても、この登録は残る。
  try {
    if (state !== null) {
      if (window.document.readyState === 'loading') window.document.addEventListener('DOMContentLoaded', render);
      else render();
    }
  } catch (e) { /* 何もしない */ }
})();
