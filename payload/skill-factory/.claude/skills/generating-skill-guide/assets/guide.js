(function () {
  'use strict';
  var marks = document.querySelectorAll('.mark>button');
  function closeMarks(except) {
    Array.prototype.forEach.call(marks, function (b) {
      if (b === except) return;
      b.setAttribute('aria-expanded', 'false');
      document.getElementById(b.getAttribute('aria-controls')).hidden = true;
    });
  }
  Array.prototype.forEach.call(marks, function (b) {
    b.addEventListener('click', function () {
      var pop = document.getElementById(b.getAttribute('aria-controls'));
      closeMarks(b);
      pop.hidden = !pop.hidden;
      b.setAttribute('aria-expanded', String(!pop.hidden));
    });
  });
  var data = document.getElementById('smpdata');
  var modal = document.getElementById('modal');
  var opener = null;
  function shut() {
    modal.hidden = true;
    document.getElementById('mb').textContent = '';
    if (opener) opener.focus();
  }
  if (data) {
    var samples = JSON.parse(data.textContent);
    Array.prototype.forEach.call(document.querySelectorAll('button[data-sample]'), function (b) {
      b.addEventListener('click', function () {
        var x = samples[Number(b.getAttribute('data-sample'))];
        var body = document.getElementById('mb');
        opener = b;
        document.getElementById('mt').textContent = x.rel;
        SampleViewer.render(body, { name: x.rel, kind: x.kind, text: x.text });
        modal.hidden = false;
        body.scrollTop = 0;
        document.getElementById('mx').focus();
      });
    });
    document.getElementById('mx').addEventListener('click', shut);
    modal.addEventListener('click', function (e) { if (e.target === modal) shut(); });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (modal && !modal.hidden) shut(); else closeMarks(null);
  });
})();
