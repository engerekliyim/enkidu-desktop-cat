// Tepsi paneli: düğmeler ana sürece eylem gönderir, ana süreç de güncel durumu yollar.
// Üç sayfa var: ana sayfa, Eylemler ve Hatırlatıcı. Sayfa geçişi panelin içinde yapılır.
(function () {
  const field = (name) => document.querySelector(`[data-field="${name}"]`);
  const button = (action) => document.querySelector(`[data-action="${action}"]`);

  function render(s) {
    field('pause').textContent = s.paused ? 'Devam et' : 'Duraklat';
    button('pause').classList.toggle('on', s.paused);
    field('ball').textContent = s.ball ? 'Topu kaldır' : 'Top at';
    button('ball').classList.toggle('on', s.ball);
    field('scale').textContent = s.scaleLabel;
    field('sleep').textContent = s.sleeping ? 'Uyan' : 'Uyu';
    renderReminders(s.reminders);
  }

  // ---- Hatırlatıcı sayfası ----
  const titleInput = document.getElementById('r-title');
  const hourInput = document.getElementById('r-hour');
  const minuteInput = document.getElementById('r-minute');
  const two = (n) => String(n).padStart(2, '0');

  function renderReminders(list) {
    const box = document.getElementById('r-list');
    const rows = list.map((r) => {
      const row = document.createElement('div');
      row.className = 'item';
      const time = document.createElement('span');
      time.className = 'when';
      time.textContent = r.tomorrow ? `Yarın ${r.time}` : r.time;
      const title = document.createElement('span');
      title.className = 'what';
      title.textContent = r.title;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = 'Sil';
      del.addEventListener('click', () => window.panel.removeReminder(r.id));
      row.append(time, title, del);
      return row;
    });
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Kurulu hatırlatıcı yok';
      rows.push(empty);
    }
    box.replaceChildren(...rows);
  }

  // Saat alanları: yalnızca rakam; ok tuşları ve fare tekeriyle de değişir.
  function setupNumber(input, max, next) {
    const step = (d) => {
      input.value = two(((Number(input.value) || 0) + d + max + 1) % (max + 1));
    };
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '');
      if (Number(input.value) > max) input.value = String(max);
      if (input.value.length === 2 && next) next.focus();
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('blur', () => {
      input.value = two(Number(input.value) || 0);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1);
    });
    input.addEventListener('wheel', (e) => {
      e.preventDefault();
      step(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
  }
  setupNumber(hourInput, 23, minuteInput);
  setupNumber(minuteInput, 59, null);

  // Sayfa açılınca saat, şu andan 15 dakika sonrasını gösterir.
  function openReminder() {
    const t = new Date(Date.now() + 15 * 60 * 1000);
    hourInput.value = two(t.getHours());
    minuteInput.value = two(t.getMinutes());
    titleInput.focus();
  }

  document.querySelector('[data-view="reminder"]').addEventListener('submit', (e) => {
    e.preventDefault();
    window.panel.addReminder({
      title: titleInput.value,
      hour: Number(hourInput.value),
      minute: Number(minuteInput.value),
    });
    titleInput.value = '';
    titleInput.focus();
  });

  function showView(name) {
    document.querySelectorAll('[data-view]').forEach((v) => {
      v.hidden = v.dataset.view !== name;
    });
    if (name === 'reminder') openReminder();
  }

  document.querySelectorAll('button[data-action]').forEach((b) => {
    b.addEventListener('click', () => window.panel.act(b.dataset.action));
  });
  document.querySelectorAll('button[data-view-open]').forEach((b) => {
    b.addEventListener('click', () => showView(b.dataset.viewOpen));
  });
  // Esc: alt sayfalardan ana sayfaya dön.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') showView('main');
  });

  window.panel.onState(render);
  // Panel her kapandığında bir sonraki açılış ana sayfadan başlasın.
  window.panel.onReset(() => showView('main'));
  window.panel.getState().then(render);
})();
