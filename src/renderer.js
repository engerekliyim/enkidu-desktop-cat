// Çizim: kareleri yükler, CatBrain'i her karede ilerletir ve kediyi tuvale çizer.
(async function () {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const { character, settings: initial, hold } = await window.enkidu.getConfig();
  let settings = initial;

  // ---- kareleri yükle ----
  const frames = {};
  const loads = [];
  for (const [name, a] of Object.entries(character.animations)) {
    frames[name] = [];
    for (let i = 0; i < a.frames; i++) {
      const img = new Image();
      img.src = `../assets/cat/${name}_${String(i).padStart(2, '0')}.png`;
      frames[name].push(img);
      loads.push(img.decode().catch(() => console.error('Kare yüklenemedi:', img.src)));
    }
  }
  const heartImg = new Image();
  heartImg.src = '../assets/ui/heart.png';
  loads.push(heartImg.decode().catch(() => console.error('Kalp görseli yüklenemedi')));
  await Promise.all(loads);

  const brain = new window.CatBrain(character);
  const hearts = new window.Hearts(heartImg);
  const W = character.frameWidth;
  const H = character.frameHeight;
  const GY = character.groundY ?? H;
  const AX = character.anchorX;

  function applySettings(init = false) {
    brain.setScale(settings.scale);
    resize(init);
  }

  function resize(init = false) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    // Kedinin ekran dışına taşmaması için iki yöndeki en geniş uzantı kadar pay bırak.
    const margin = Math.max(AX, W - AX) * settings.scale;
    brain.setBounds(margin, window.innerWidth - margin, init);
    dirty = true;
  }

  // Karedeki bir noktanın penceredeki yeri (css px); sola bakarken aynalanır.
  function toScreen(fx, fy) {
    const s = settings.scale;
    const dir = (character.baseFacing === 'right') === (brain.facing > 0) ? 1 : -1;
    const below = Math.ceil((H - GY) * s) + 2;
    return { x: brain.x + (fx - AX) * s * dir, y: window.innerHeight - below + (fy - GY) * s };
  }

  function catBox() {
    const [l, t, r, b] = brain.def.box;
    const p = toScreen(l, t);
    const q = toScreen(r, b);
    return { left: Math.min(p.x, q.x), right: Math.max(p.x, q.x), top: p.y, bottom: q.y };
  }

  let cursor = null; // farenin penceredeki yeri; şeridin dışındaysa null
  function hoveredBox() {
    if (!cursor) return null;
    const b = catBox();
    return cursor.x >= b.left && cursor.x <= b.right && cursor.y >= b.top && cursor.y <= b.bottom ? b : null;
  }

  // Balon açıkken başın yerini bildir. Geçiş animasyonlarında bekle ki balon zıplamasın.
  let lastHead = '';
  function reportHead() {
    if (!brain.hold || (brain.pose === 'moving' && !settings.paused)) return;
    const p = toScreen(...brain.def.head);
    const head = { x: Math.round(p.x), y: Math.round(p.y) };
    const key = `${head.x}:${head.y}`;
    if (key === lastHead) return;
    lastHead = key;
    window.enkidu.reportHead(head);
  }

  let dirty = true;
  let lastKey = '';

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const s = settings.scale * dpr;
    const img = frames[brain.anim][brain.frame];
    const key = `${brain.anim}:${brain.frame}:${Math.round(brain.x * dpr)}:${brain.facing}:${s}`;
    if (!dirty && key === lastKey) return;
    lastKey = key;
    dirty = false;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const dw = Math.round(W * s);
    const dh = Math.round(H * s);
    const x = Math.round(brain.x * dpr);
    // Patiler zemin çizgisine basar; çizginin altı (sarkan kuyruk) pencerenin alt payına düşer.
    const below = Math.ceil((H - GY) * settings.scale) + 2; // main.js'teki belowGround ile aynı
    const groundPx = Math.round((window.innerHeight - below) * dpr);
    const y = groundPx - Math.round(GY * s);
    // Kareler sağa bakar; sola giderken yatay aynala. Çapa noktası (AX) aynı yerde kalır.
    const facingRight = (character.baseFacing === 'right') === (brain.facing > 0);
    if (facingRight) {
      ctx.drawImage(img, x - Math.round(AX * s), y, dw, dh);
    } else {
      ctx.save();
      ctx.translate(x + Math.round(AX * s), y);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, dw, dh);
      ctx.restore();
    }
    hearts.draw(ctx, dpr);
  }

  let last = performance.now();
  let lastPose = null;
  function tick(now) {
    const dt = Math.min(now - last, 100); // uyku/askıdan dönüşte büyük sıçramaları önle
    last = now;
    if (!settings.paused) brain.update(dt);
    if (brain.pose !== lastPose) {
      lastPose = brain.pose;
      window.enkidu.reportPose(lastPose);
    }
    reportHead();
    const hadHearts = hearts.active;
    hearts.update(dt, hoveredBox());
    if (hadHearts || hearts.active) dirty = true;
    draw();
    requestAnimationFrame(tick);
  }

  window.enkidu.onSettings((s) => {
    settings = s;
    applySettings();
  });
  window.enkidu.onCommand((cmd) => {
    brain.command(cmd);
    dirty = true;
  });
  window.enkidu.onCursor((p) => {
    cursor = p;
  });
  window.enkidu.onBall((ball) => {
    if (ball === 'gone') brain.removeBall();
    else brain.setBall(ball);
    dirty = true;
  });
  // Yeni top, kedinin baktığı tarafta biraz ileride belirir; orada yer yoksa öbür tarafta.
  window.enkidu.onWhereBall(() => {
    const far = 260 * settings.scale;
    let x = brain.x + brain.facing * far;
    if (x < 30 || x > window.innerWidth - 30) x = brain.x - brain.facing * far;
    window.enkidu.spawnBall(x);
  });
  window.enkidu.onHold((on) => {
    lastHead = '';
    brain.setHold(on);
  });
  window.addEventListener('resize', () => resize());

  applySettings(true);
  brain.setHold(hold); // açılışta bekleyen hatırlatıcı varsa
  requestAnimationFrame(tick);
})();
