// Ana süreç: ekranın altında, görev çubuğu / Dock'un hemen üstünde duran
// şeffaf, tıklamaları geçiren, hep üstte bir şerit pencere açar.
// Kedi bu şeridin içinde çizilir ve sağa sola yürür.
const { app, BrowserWindow, Tray, screen, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const isMac = process.platform === 'darwin';
const ASSETS = path.join(__dirname, '..', 'assets');

// ---- Ayarlar --------------------------------------------------------------
// reminders: [{ id, title, at }], at: ms cinsinden zaman
const DEFAULTS = { scale: 0.6, paused: false, groundOffset: 0, reminders: [] };
const SCALES = [
  { label: 'Küçük', value: 0.4 },
  { label: 'Orta', value: 0.6 },
  { label: 'Büyük', value: 0.85 },
  { label: 'Çok büyük', value: 1.1 },
];
let settingsFile;
let settings = { ...DEFAULTS };

function loadSettings() {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) };
  } catch {
    settings = { ...DEFAULTS };
  }
  // eski sürümlerden kalan ayarlar
  delete settings.activity;
  delete settings.hidden;
  if (!Array.isArray(settings.reminders)) settings.reminders = [];
}
function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
  } catch (e) {
    console.error('Ayarlar kaydedilemedi:', e);
  }
}

const character = JSON.parse(fs.readFileSync(path.join(ASSETS, 'cat', 'character.json'), 'utf8'));

// ---- Pencere -------------------------------------------------------------
let win = null;
let tray = null;

// Kedinin başının üstünde kalpler için bırakılan boşluk
const HEADROOM = 44;

// Pencerede zemin çizgisinin altında kalan yükseklik (renderer.js ile aynı formül)
function belowGround(scale) {
  return Math.ceil((character.frameHeight - character.groundY) * scale) + 2;
}

function stripBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  // Pencere yüksekliği: kedinin en uzun karesi + üstte kalpler için boşluk + biraz pay.
  // Patiler çalışma alanının alt kenarına basar; zeminin altına sarkan kısım
  // (ör. uzanırken kuyruk) görev çubuğunun / Dock'un üstüne birkaç piksel taşar.
  const height = Math.ceil(character.frameHeight * settings.scale) + 4 + HEADROOM;
  const below = belowGround(settings.scale);
  return {
    x: workArea.x,
    y: workArea.y + workArea.height - (height - below) + settings.groundOffset,
    width: workArea.width,
    height,
  };
}

function createWindow() {
  win = new BrowserWindow({
    ...stripBounds(),
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  // Hep üstte. Windows'ta görev çubuğunun da üstünde kalması için yüksek seviye.
  win.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Tüm tıklamalar alttaki pencerelere geçsin.
  win.setIgnoreMouseEvents(true);

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
}

function relayout() {
  if (!win) return;
  win.setBounds(stripBounds());
  sendSettings();
  placeBubble();
  relayoutBall();
}

// Pencere tıklamaları geçirdiği için fareyi kendisi göremez; imlecin yerini buradan bildiriyoruz.
let cursorInside = false;
function trackCursor() {
  if (!win || !win.isVisible()) return;
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  if (inside) win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
  else if (cursorInside) win.webContents.send('cursor', null);
  cursorInside = inside;
}

function sendSettings() {
  if (win) win.webContents.send('settings', settings);
}

function update(patch) {
  Object.assign(settings, patch);
  saveSettings();
  if ('scale' in patch || 'groundOffset' in patch) relayout();
  else sendSettings();
  sendPanelState();
}

// ---- Hatırlatıcılar ---------------------------------------------------------
// Saati gelen hatırlatıcı kedinin üstünde balonla çıkar ve Tamam'a basılana kadar kalır.
// Listeden de ancak Tamam'a basılınca silinir; uygulama kapatılıp açılsa bile kaybolmaz.
const TITLE_MAX = 60;
let bubble = null;
let bubbleReady = null;
let activeReminder = null;
let bubbleSize = null;
let catHead = null; // kedinin başı, şerit penceresine göre

const clock = (at) => new Date(at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

function addReminder({ title, hour, minute } = {}) {
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return;
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  if (at <= new Date()) at.setDate(at.getDate() + 1); // bugün geçtiyse yarın
  const reminder = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: String(title || '').trim().slice(0, TITLE_MAX) || 'Hatırlatıcı',
    at: at.getTime(),
  };
  update({ reminders: [...settings.reminders, reminder].sort((a, b) => a.at - b.at) });
}

function removeReminder(id) {
  update({ reminders: settings.reminders.filter((r) => r.id !== id) });
  if (activeReminder && activeReminder.id === id) closeBubble();
}

function checkReminders() {
  if (activeReminder) return;
  const due = settings.reminders.find((r) => r.at <= Date.now());
  if (due) openBubble(due);
}

function createBubble() {
  bubble = new BrowserWindow({
    width: 300,
    height: 260,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false, // yazı yazarken odağı çalmasın; düğmeye yine tıklanabilir
    acceptFirstMouse: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'bubble-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  bubble.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
  if (isMac) bubble.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  bubbleReady = bubble.loadFile(path.join(__dirname, 'bubble.html'));
}

async function openBubble(reminder) {
  activeReminder = reminder;
  bubbleSize = null;
  catHead = null;
  win.webContents.send('hold', true);
  if (!bubble) createBubble();
  await bubbleReady;
  if (activeReminder !== reminder) return;
  bubble.webContents.send('bubble-show', { id: reminder.id, title: reminder.title, time: clock(reminder.at) });
}

function closeBubble() {
  activeReminder = null;
  if (bubble) bubble.hide();
  win.webContents.send('hold', false);
  checkReminders(); // aynı anda birden fazlası geldiyse sıradakini göster
}

// Balonun ölçüsü ve kedinin başı belli olunca balonu başın üstüne yerleştirir.
function placeBubble() {
  if (!activeReminder || !bubbleSize || !catHead) return;
  const { workArea: wa } = screen.getPrimaryDisplay();
  const strip = win.getBounds();
  const { width, height } = bubbleSize;
  const headX = strip.x + catHead.x;
  const x = Math.max(wa.x + 4, Math.min(Math.round(headX - width / 2), wa.x + wa.width - width - 4));
  const y = Math.max(wa.y + 4, strip.y + catHead.y - height - 4);
  bubble.setBounds({ x, y, width, height });
  // Balon ekran kenarında kaydırıldıysa kuyruğu yine kediyi göstersin.
  bubble.webContents.send('bubble-tail', Math.max(22, Math.min(headX - x, width - 22)));
  if (!bubble.isVisible()) bubble.showInactive();
}

// ---- Top --------------------------------------------------------------------
// Kendi küçük penceresinde durur; fareyle tutulup sürüklenir. Nerede bırakılırsa bırakılsın
// kedinin yürüdüğü çizgiye düşer, kedi de yanına gidip önünde durur.
const BALL_SIZE = 38; // ölçek 1 iken çap
const BALL_WIN = 60; // pencere hep bu boyda: Windows çok küçük pencereleri kendisi büyütüyor
const GRAVITY = 3200; // px / sn²
const BOUNCE = 0.45;
let ball = null; // { win, x: merkez, y: alt kenar, size, vy, state: 'rest' | 'held' | 'fall', called }
let ballTimer = null;

function groundLine() {
  const { workArea: wa } = screen.getPrimaryDisplay();
  return wa.y + wa.height + settings.groundOffset;
}

// Topu kedinin bulunduğu ekranın içinde ve zeminin üstünde tutar.
function placeBall() {
  const { workArea: wa } = screen.getPrimaryDisplay();
  const { size } = ball;
  ball.x = Math.max(wa.x + size / 2, Math.min(ball.x, wa.x + wa.width - size / 2));
  ball.y = Math.max(wa.y + size, Math.min(ball.y, groundLine()));
  ball.win.setBounds({
    x: Math.round(ball.x - BALL_WIN / 2),
    y: Math.round(ball.y - BALL_WIN),
    width: BALL_WIN,
    height: BALL_WIN,
  });
}

function toggleBall() {
  if (ball) return removeBall();
  if (settings.paused) update({ paused: false });
  hidePanel(); // panel topun üstünü kapatmasın
  win.webContents.send('where-ball'); // cevabı: ball-spawn
}

function spawnBall(stripX) {
  if (ball) return;
  const size = Math.round(BALL_SIZE * settings.scale);
  const w = new BrowserWindow({
    width: BALL_WIN,
    height: BALL_WIN,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    acceptFirstMouse: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'ball-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  w.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
  if (isMac) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  ball = { win: w, x: win.getBounds().x + stripX, y: groundLine(), size, vy: 0, state: 'rest', called: false };
  placeBall();
  w.webContents.once('did-finish-load', () => {
    if (!ball || ball.win !== w) return;
    w.webContents.send('ball-size', ball.size);
    w.showInactive();
  });
  w.loadFile(path.join(__dirname, 'ball.html'));
  sendPanelState();
}

function removeBall() {
  clearInterval(ballTimer);
  ball.win.destroy();
  ball = null;
  win.webContents.send('ball', 'gone');
  sendPanelState();
}

function grabBall() {
  if (!ball) return;
  const p = screen.getCursorScreenPoint();
  const grip = { x: ball.x - p.x, y: ball.y - p.y };
  ball.state = 'held';
  ball.called = false;
  win.webContents.send('ball', null);
  clearInterval(ballTimer);
  ballTimer = setInterval(() => {
    const c = screen.getCursorScreenPoint();
    ball.x = c.x + grip.x;
    ball.y = c.y + grip.y;
    placeBall();
  }, 16);
}

function dropBall() {
  if (!ball || ball.state !== 'held') return;
  clearInterval(ballTimer);
  ball.state = 'fall';
  ball.vy = 0;
  let last = Date.now();
  ballTimer = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(now - last, 50) / 1000;
    last = now;
    ball.vy += GRAVITY * dt;
    ball.y += ball.vy * dt;
    if (ball.y >= groundLine()) {
      ball.y = groundLine();
      ball.vy = -ball.vy * BOUNCE;
      callCat(); // yere ilk değdiğinde kedi yola çıkar
      if (Math.abs(ball.vy) < 120) {
        clearInterval(ballTimer);
        ball.state = 'rest';
      }
    }
    placeBall();
  }, 16);
}

function callCat() {
  if (ball.called) return;
  ball.called = true;
  win.webContents.send('ball', { x: ball.x - win.getBounds().x, r: ball.size / 2 });
}

// Boyut ya da ekran değişince top da uyum sağlar, kedi yeni yerine göre yanaşır.
function relayoutBall() {
  if (!ball) return;
  ball.size = Math.round(BALL_SIZE * settings.scale);
  ball.win.webContents.send('ball-size', ball.size);
  if (ball.state === 'rest') ball.y = groundLine();
  placeBall();
  if (ball.called) {
    ball.called = false;
    callCat();
  }
}

// ---- Tepsi / menü çubuğu ---------------------------------------------------
function trayImage() {
  // tray.png (16px) ve tray@2x.png (32px) birlikte yüklenir; ekran yoğunluğuna göre seçilir.
  return nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
}

function createTray() {
  tray = new Tray(trayImage());
  tray.setToolTip('Enkidu');
  // Sol ve sağ tık ikisi de paneli açar/kapatır.
  // setContextMenu kullanılmıyor, çünkü Mac'te sol tıkı menüye çevirir.
  tray.on('click', togglePanel);
  tray.on('right-click', togglePanel);
}

// ---- Tepsi paneli ----------------------------------------------------------
// Tasarım ölçüsünde (750x352) çizilir ve PANEL_ZOOM ile küçültülerek gösterilir.
const PANEL_W = 750;
const PANEL_H = 352;
const PANEL_ZOOM = 0.75;
let panel = null;
let panelHiddenAt = 0;
let catPose = 'sitting';

function createPanel() {
  panel = new BrowserWindow({
    width: Math.round(PANEL_W * PANEL_ZOOM),
    height: Math.round(PANEL_H * PANEL_ZOOM),
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'panel-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      zoomFactor: PANEL_ZOOM,
    },
  });
  panel.setAlwaysOnTop(true, isMac ? 'pop-up-menu' : 'screen-saver');
  if (isMac) panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panel.loadFile(path.join(__dirname, 'panel.html'));
  // Panelin dışına tıklanınca kapan.
  panel.on('blur', () => hidePanel());
}

function hidePanel() {
  if (panel && panel.isVisible()) {
    panel.hide();
    panelHiddenAt = Date.now();
    panel.webContents.send('panel-reset');
  }
}

function positionPanel() {
  const tb = tray.getBounds();
  const [w, h] = panel.getSize();
  const point = { x: Math.round(tb.x + tb.width / 2), y: Math.round(tb.y + tb.height / 2) };
  const { workArea: wa, bounds: db } = screen.getDisplayNearestPoint(point);
  const gap = 6;
  // Simge ekranın alt yarısındaysa (Windows görev çubuğu) panel üstüne, değilse (Mac menü çubuğu) altına açılır.
  let y = point.y > db.y + db.height / 2 ? tb.y - h - gap : tb.y + tb.height + gap;
  let x = point.x - Math.round(w / 2);
  // Görev çubuğu yanda olabilir; her durumda çalışma alanının içinde tut.
  x = Math.max(wa.x + gap, Math.min(x, wa.x + wa.width - w - gap));
  y = Math.max(wa.y + gap, Math.min(y, wa.y + wa.height - h - gap));
  panel.setPosition(x, y, false);
}

function showPanel() {
  if (!panel) createPanel();
  positionPanel();
  sendPanelState();
  panel.show();
  panel.focus();
}

function togglePanel() {
  if (panel && panel.isVisible()) return hidePanel();
  // Panel açıkken simgeye tıklanınca önce blur onu kapatır; hemen yeniden açmayalım.
  if (Date.now() - panelHiddenAt < 300) return;
  showPanel();
}

function panelState() {
  const scale = SCALES.find((s) => s.value === settings.scale) || SCALES[1];
  const today = new Date().toDateString();
  return {
    paused: settings.paused,
    ball: !!ball,
    scaleLabel: scale.label,
    reminders: settings.reminders.map((r) => ({
      id: r.id,
      title: r.title,
      time: clock(r.at),
      tomorrow: r.at > Date.now() && new Date(r.at).toDateString() !== today,
    })),
    sleeping: catPose === 'sleeping',
  };
}

function sendPanelState() {
  if (panel) panel.webContents.send('panel-state', panelState());
}

function cycle(list, current) {
  const i = list.findIndex((x) => x.value === current);
  return list[(i + 1) % list.length].value;
}

function panelAction(action) {
  // Eylemler sayfası: kediye bir şey yaptır. Duraklatılmışsa önce devam ettir.
  if (action.startsWith('do:')) {
    let cmd = action.slice(3);
    if (cmd === 'sleep' && catPose === 'sleeping') cmd = 'wake';
    if (settings.paused) update({ paused: false });
    if (win) win.webContents.send('command', cmd);
    return;
  }
  switch (action) {
    case 'pause':
      return update({ paused: !settings.paused });
    case 'ball':
      return toggleBall();
    case 'scale':
      return update({ scale: cycle(SCALES, settings.scale) });
    case 'quit':
      return app.quit();
  }
}

// ---- IPC -----------------------------------------------------------------
ipcMain.handle('get-config', () => ({ character, settings, hold: !!activeReminder }));
ipcMain.handle('panel-get-state', () => panelState());
ipcMain.on('panel-action', (_e, action) => panelAction(action));
ipcMain.on('reminder-add', (_e, r) => addReminder(r));
ipcMain.on('reminder-remove', (_e, id) => removeReminder(id));
ipcMain.on('bubble-ok', (_e, id) => removeReminder(id));
ipcMain.on('bubble-size', (_e, { id, width, height }) => {
  if (!activeReminder || activeReminder.id !== id) return;
  bubbleSize = { width, height };
  placeBubble();
});
ipcMain.on('ball-spawn', (_e, x) => spawnBall(x));
ipcMain.on('ball-grab', () => grabBall());
ipcMain.on('ball-drop', () => dropBall());
ipcMain.on('cat-head', (_e, head) => {
  catHead = head;
  placeBubble();
});
ipcMain.on('cat-pose', (_e, pose) => {
  if (pose === catPose) return;
  catPose = pose;
  sendPanelState();
});

// ---- Geliştirici testi ---------------------------------------------------
// ENKIDU_SNAPSHOT=<klasör> ile çalıştırılırsa birkaç durumun görüntüsünü kaydedip çıkar.
async function selfTest(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (w, name) => {
    fs.writeFileSync(path.join(dir, `${name}.png`), (await w.webContents.capturePage()).toPNG());
  };
  const check = (label, ok, info = '') => console.log(ok ? 'TAMAM' : 'HATA ', label, info);
  const command = (c) => win.webContents.send('command', c);
  const inPanel = (js) => panel.webContents.executeJavaScript(js);
  const makeDue = () => {
    for (const r of settings.reminders) r.at = Date.now() - 1000;
  };
  const clickOk = async () => {
    const p = await bubble.webContents.executeJavaScript(
      `(() => { const b = document.getElementById('ok').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`
    );
    bubble.webContents.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 });
    bubble.webContents.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 });
    await wait(700);
  };
  win.webContents.on('console-message', (e) => console.log('[kedi]', e.message));

  try {
    await wait(2000);
    await shot(win, 'idle');

    // Kalpler: imleci kedinin üstündeymiş gibi göster.
    win.webContents.send('hold', true);
    await wait(500);
    const realCursor = screen.getCursorScreenPoint;
    const b = win.getBounds();
    const at = { x: b.x + catHead.x, y: b.y + catHead.y + 25 };
    screen.getCursorScreenPoint = () => at;
    await wait(1500);
    await shot(win, 'hearts');
    check('kalpler pozu değiştirmiyor', catPose === 'sitting', catPose);
    screen.getCursorScreenPoint = () => ({ x: b.x + 2, y: b.y - 300 });
    await wait(1800);
    await shot(win, 'hearts-gone');
    screen.getCursorScreenPoint = realCursor;
    win.webContents.send('hold', false);

    // Panel: hatırlatıcıyı formdan kur.
    showPanel();
    panel.webContents.on('console-message', (e) => console.log('[panel]', e.message));
    await wait(1000);
    await shot(panel, 'panel');
    await inPanel(`document.querySelector('[data-view-open="reminder"]').click()`);
    await wait(200);
    await shot(panel, 'panel-reminder-empty');
    const add = (title, h, m) => inPanel(`
      document.getElementById('r-title').value = ${JSON.stringify(title)};
      document.getElementById('r-hour').value = '${h}';
      document.getElementById('r-minute').value = '${m}';
      document.querySelector('.reminder button[type="submit"]').click();`);
    await add('Su iç', '23', '59');
    await add('Çayın altını kapat ve pencereyi açıp biraz hava al, ışığı söndür', '00', '00');
    await wait(300);
    await shot(panel, 'panel-reminder-list');
    check('iki hatırlatıcı kuruldu', settings.reminders.length === 2);
    check('başlık en fazla 60 karakter', settings.reminders.every((r) => r.title.length <= TITLE_MAX));
    check('saatler ileride', settings.reminders.every((r) => r.at > Date.now()));
    check('diske yazıldı', JSON.parse(fs.readFileSync(settingsFile, 'utf8')).reminders.length === 2);
    hidePanel();

    // Saati gelsin: kedi yürüyorken bile balon çıkmalı.
    command('walk');
    await wait(400);
    makeDue();
    await wait(2500);
    check('balon açık', bubble && bubble.isVisible(), JSON.stringify(bubble && bubble.getBounds()));
    check('kedi durdu', catPose !== 'walking', catPose);
    await shot(win, 'bubble1-cat');
    await shot(bubble, 'bubble1');
    console.log('konum', JSON.stringify({ strip: win.getBounds(), head: catHead, bubble: bubble.getBounds() }));
    command('loaf');
    await wait(3000);
    check('uzanınca balon hâlâ açık', bubble.isVisible(), JSON.stringify(bubble.getBounds()));
    command('walk');
    await wait(2500);
    check('balon varken yürümüyor', catPose === 'sitting', catPose);
    await clickOk();
    check('Tamam ilkini sildi, ikincisi çıktı', settings.reminders.length === 1 && bubble.isVisible());
    await wait(500);
    await shot(bubble, 'bubble2');
    catHead = { x: 5, y: catHead.y }; // ekranın sol kenarı
    placeBubble();
    await wait(300);
    await shot(bubble, 'bubble2-edge');
    check('kenarda ekran içinde', bubble.getBounds().x >= 0, JSON.stringify(bubble.getBounds()));
    await clickOk();
    check('ikincisi de kapandı', settings.reminders.length === 0 && !bubble.isVisible());
    command('walk');
    await wait(400);
    check('kedi yeniden yürüyebiliyor', catPose === 'walking', catPose);

    // Duraklatılmışken de çıkmalı.
    update({ paused: true });
    addReminder({ title: 'Duraklatılmış', hour: 12, minute: 0 });
    makeDue();
    await wait(2000);
    check('duraklatılmışken balon çıktı', bubble.isVisible());
    await clickOk();

    // Top: gerçek pencere olaylarıyla tut, en tepeye taşı, bırak.
    for (const ev of ['ball-grab', 'ball-drop']) ipcMain.on(ev, () => console.log('  olay', ev));
    const catAt = async () => {
      win.webContents.send('hold', true); // konumu bildirsin
      await wait(300);
      win.webContents.send('hold', false);
      return win.getBounds().x + catHead.x;
    };
    const mouse = (type) =>
      ball.win.webContents.sendInputEvent({ type, x: BALL_WIN / 2, y: BALL_WIN - 8, button: 'left', clickCount: 1 });
    const drag = async (x, y) => {
      let p = { x: Math.round(ball.x), y: Math.round(ball.y - 8) };
      screen.getCursorScreenPoint = () => p;
      mouse('mouseDown');
      await wait(150);
      p = { x, y };
      await wait(150);
    };
    const settle = async () => {
      for (let i = 0; i < 300 && (ball.state !== 'rest' || catPose !== 'walking'); i++) await wait(20);
      for (let i = 0; i < 900 && catPose !== 'sitting'; i++) await wait(100);
      await wait(400);
    };
    const { workArea: wa } = screen.getPrimaryDisplay();
    showPanel();
    await wait(300);
    await inPanel(`document.querySelector('[data-view-open="main"]').click(); document.querySelector('[data-action="ball"]').click()`);
    await wait(1200);
    check('top yerde belirdi', ball && ball.win.isVisible() && ball.y === groundLine(), JSON.stringify(ball.win.getBounds()));
    check('top pencere ölçüsü doğru', ball.win.getBounds().width === BALL_WIN && ball.win.getBounds().height === BALL_WIN);
    check('devam ediyor', !settings.paused);
    await shot(ball.win, 'ball');
    for (const [name, x] of [['orta', wa.x + Math.round(wa.width / 2)], ['sol kenar', wa.x], ['sağ kenar', wa.x + wa.width]]) {
      await drag(x, wa.y + 5);
      check(`${name}: top elde, tepede`, ball.state === 'held' && ball.y < wa.y + 60, ball.y);
      mouse('mouseUp');
      await settle();
      check(`${name}: yere düştü`, ball.state === 'rest' && ball.y === groundLine());
      const head = await catAt();
      const d = Math.abs(head - ball.x);
      check(`${name}: kedi topun önünde`, d < 60, `uzaklık ${Math.round(d)}`);
      await shot(win, `ball-cat-${name.replace(' ', '-')}`);
      console.log('top', JSON.stringify(ball.win.getBounds()));
    }
    await wait(21000); // normalde en geç 20 sn'de başka bir şeye geçer
    check('topun önünde bekliyor', catPose === 'sitting', catPose);
    update({ scale: 1.1 });
    await settle();
    check('boyut değişince yine yanında', Math.abs((await catAt()) - ball.x) < 100 && ball.size === Math.round(BALL_SIZE * 1.1), ball.size);
    update({ scale: 0.6 });
    // Uyurken top atılırsa kalkıp gitmeli.
    command('sleep');
    for (let i = 0; i < 100 && catPose !== 'sleeping'; i++) await wait(100);
    check('topun yanında uyuyabiliyor', catPose === 'sleeping', catPose);
    await drag(wa.x + wa.width - 400, wa.y + 300);
    mouse('mouseUp');
    await settle();
    check('uyanıp topa gitti', Math.abs((await catAt()) - ball.x) < 60, catPose);
    showPanel();
    await wait(400);
    await shot(panel, 'panel-ball');
    await inPanel(`document.querySelector('[data-action="ball"]').click()`);
    await wait(400);
    check('top kalktı', ball === null);
    command('walk');
    await wait(400);
    check('top kalkınca yürüyebiliyor', catPose === 'walking', catPose);
    screen.getCursorScreenPoint = realCursor;
  } catch (e) {
    console.log('HATA ', e);
  }
  app.quit();
}

// ---- Uygulama yaşam döngüsü -----------------------------------------------
// Test, gerçek ayarlara ve açık olan uygulamaya dokunmasın diye kendi ayar klasörünü kullanır.
if (process.env.ENKIDU_SNAPSHOT) {
  app.setPath('userData', path.join(path.resolve(process.env.ENKIDU_SNAPSHOT), 'userData'));
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (isMac && app.dock) app.dock.hide();
    loadSettings();
    createWindow();
    createTray();
    setInterval(trackCursor, 80);
    // Saniyede bir bakmak, bilgisayar uykudan uyandığında da geciken hatırlatıcıyı yakalar.
    setInterval(checkReminders, 1000);
    screen.on('display-metrics-changed', relayout);
    screen.on('display-added', relayout);
    screen.on('display-removed', relayout);
    if (process.env.ENKIDU_SNAPSHOT) selfTest(process.env.ENKIDU_SNAPSHOT);
  });
  // Tepside yaşayan bir uygulama: pencere kapanınca çıkma.
  app.on('window-all-closed', (e) => e.preventDefault());
}
