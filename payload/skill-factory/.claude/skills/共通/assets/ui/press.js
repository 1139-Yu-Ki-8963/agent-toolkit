/* 1 つだけ選ぶボタンの組。使う属性: 組に data-so-press、ボタンに data-so-value と aria-pressed。data-so-press に属性の名前を書くと、その属性を値として読む。選ぶと、組がイベント so:press(detail.value)を出す */
(function (SO) {
  function attr(group) { return group.getAttribute('data-so-press') || 'data-so-value'; }
  function buttons(group) { return Array.prototype.slice.call(group.querySelectorAll('[' + attr(group) + ']')); }
  function set(group, value) {
    if (!group) return;
    buttons(group).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute(attr(group)) === value)); });
  }
  function value(group) {
    var on = group && buttons(group).filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })[0];
    return on ? on.getAttribute(attr(group)) : null;
  }
  SO.press = { set: set, value: value };
  document.addEventListener('click', function (e) {
    var group = e.target.closest && e.target.closest('[data-so-press]');
    var b = group && e.target.closest('[' + attr(group) + ']');
    if (!b) return;
    set(group, b.getAttribute(attr(group)));
    group.dispatchEvent(new CustomEvent('so:press', { bubbles: true, detail: { value: b.getAttribute(attr(group)) } }));
  });
})(window.SO = window.SO || {});
