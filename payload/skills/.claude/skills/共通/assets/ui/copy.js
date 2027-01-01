/* 文をコピーする。使う属性: ボタンに data-so-copy(コピーする文)か data-so-copy-from(文を持つ要素の id)。結果はボタンの文字で 2 秒伝える */
(function (SO) {
  function fallback(text) {
    var t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    t.remove();
    return ok;
  }
  function write(text) {
    if (!navigator.clipboard) return Promise.resolve(fallback(text));
    return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(text); });
  }
  SO.copy = write;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-so-copy],[data-so-copy-from]');
    if (!b || b.hasAttribute('data-so-copying')) return;
    var from = b.getAttribute('data-so-copy-from'), src = from && document.getElementById(from);
    var text = from ? (src ? ('value' in src ? src.value : src.textContent) : '') : b.getAttribute('data-so-copy');
    var label = b.textContent;
    b.setAttribute('data-so-copying', '');
    write(text).then(function (ok) {
      b.textContent = ok ? 'コピーした' : 'コピーできない';
      setTimeout(function () { b.textContent = label; b.removeAttribute('data-so-copying'); }, 2000);
    });
  });
})(window.SO = window.SO || {});
