// Top: yalnızca tutma ve bırakmayı haber verir. Taşıma ve düşme main.js'te yapılır.
(function () {
  const el = document.getElementById('ball');
  let held = false;

  window.ball.onSize((px) => el.style.setProperty('--size', `${px}px`));
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    held = true;
    el.setPointerCapture(e.pointerId); // imleç pencereden hızlı çıksa bile bırakmayı yakala
    el.classList.add('held');
    window.ball.grab();
  });
  const release = () => {
    if (!held) return;
    held = false;
    el.classList.remove('held');
    window.ball.drop();
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
})();
