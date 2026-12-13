// Hatırlatıcı balonu: yazıyı gösterir, ölçüsünü ana sürece bildirir, Tamam'a basılınca haber verir.
(function () {
  const wrap = document.getElementById('wrap');
  let id = null;

  window.bubble.onShow(async (r) => {
    id = r.id;
    document.getElementById('time').textContent = r.time;
    document.getElementById('title').textContent = r.title;
    await document.fonts.ready; // ölçü, yazı tipi yüklendikten sonra alınmalı
    const b = wrap.getBoundingClientRect();
    window.bubble.reportSize({ id, width: Math.ceil(b.width), height: Math.ceil(b.height) });
  });
  window.bubble.onTail((x) => wrap.style.setProperty('--tail', `${x}px`));
  document.getElementById('ok').addEventListener('click', () => window.bubble.ok(id));
})();
