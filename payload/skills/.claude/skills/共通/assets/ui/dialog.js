/* 重ねて出す窓。使う属性: dialog に data-so-dialog、閉じるボタンに data-so-dialog-close、開くボタンに data-so-dialog-open(開く dialog の id)。窓の外を押しても閉じる */
(function (SO) {
  function open(d) { if (d && !d.open) d.showModal(); }
  function close(d) { if (d && d.open) d.close(); }
  SO.dialog = { open: open, close: close };
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var opener = e.target.closest('[data-so-dialog-open]');
    if (opener) { open(document.getElementById(opener.getAttribute('data-so-dialog-open'))); return; }
    if (e.target.matches('dialog[data-so-dialog]') || e.target.closest('[data-so-dialog-close]')) close(e.target.closest('dialog[data-so-dialog]'));
  });
})(window.SO = window.SO || {});
