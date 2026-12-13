// Fare kedinin üzerindeyken etrafında çıkan küçük kalpler.
// Kedinin davranışına ve pozuna dokunmaz, yalnızca üstüne çizilir.
(function () {
  const rand = (a, b) => a + Math.random() * (b - a);
  const EVERY = [160, 320]; // iki kalp arası, ms
  const LIFE = [900, 1400]; // bir kalbin ömrü, ms

  class Hearts {
    constructor(image) {
      this.image = image;
      this.list = [];
      this.wait = 0;
    }

    get active() { return this.list.length > 0; }

    // box: kedinin ekrandaki kutusu {left, top, right, bottom}, css px. Fare üzerinde değilse null.
    update(dt, box) {
      for (const h of this.list) h.age += dt;
      this.list = this.list.filter((h) => h.age < h.life);
      if (!box) {
        this.wait = 0; // bir sonraki gelişte hemen başlasın
        return;
      }
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = rand(...EVERY);
      // Yüzü kapatmasın diye kutunun ortasında değil, yanlarında ve üst kenarında doğar.
      const side = Math.random();
      const h = box.bottom - box.top;
      let x, y;
      if (side < 0.35) [x, y] = [box.left + rand(-8, 4), box.top + rand(0.1, 0.6) * h];
      else if (side < 0.7) [x, y] = [box.right + rand(-4, 8), box.top + rand(0.1, 0.6) * h];
      else [x, y] = [rand(box.left, box.right), box.top + rand(-4, 4)];
      this.list.push({
        x, y, age: 0,
        life: rand(...LIFE),
        size: rand(10, 15),
        rise: rand(16, 28),
        sway: rand(2, 4) * (Math.random() < 0.5 ? -1 : 1),
      });
    }

    draw(ctx, dpr) {
      for (const h of this.list) {
        const t = h.age / h.life;
        const grow = Math.min(1, t * 6); // küçükten büyüyerek belirir
        const w = h.size * grow * dpr;
        const ht = (w * this.image.height) / this.image.width;
        const x = (h.x + Math.sin(t * Math.PI * 2) * h.sway) * dpr;
        const y = (h.y - h.rise * t) * dpr;
        ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
        ctx.drawImage(this.image, x - w / 2, y - ht / 2, w, ht);
      }
      ctx.globalAlpha = 1;
    }
  }

  window.Hearts = Hearts;
})();
