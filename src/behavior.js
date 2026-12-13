// Kedinin davranış motoru: hangi animasyonun oynayacağına, ne kadar süreceğine
// ve kedinin nereye yürüyeceğine karar verir. Çizimle ilgilenmez.
(function () {
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (weights) => {
    const total = Object.values(weights).reduce((s, w) => s + w, 0);
    let r = Math.random() * total;
    for (const [k, w] of Object.entries(weights)) {
      if ((r -= w) <= 0) return k;
    }
    return Object.keys(weights)[0];
  };

  // Süreler saniye cinsinden.
  const DURATIONS = { idle: [6, 20], loaf: [20, 60], sleep: [45, 180] };
  // Oturma süresi bitince ne yapacağı (ağırlıklar).
  const FROM_IDLE = { walk: 45, yawn: 15, lie: 30, stay: 10 };

  class CatBrain {
    constructor(character) {
      this.ch = character;
      this.scale = 1;
      this.hold = false;
      this.ball = null; // bırakılan top: { x, r } (css px)
      this.seeking = false; // topa gidiyor (ya da gidecek)
      this.guarding = false; // topun önünde duruyor
      this.ballSide = 1; // topun önünde dururken baktığı yön
      this.minX = 0;
      this.maxX = 1000;
      this.x = 0;
      this.facing = 1; // 1: sağa, -1: sola
      this.walkTarget = null;
      this.toIdle();
    }

    // ---- dış ayarlar ----
    setScale(s) { this.scale = s; }
    // Hatırlatıcı balonu açıkken kedi olduğu yerde kalır: yürümez, kendiliğinden poz değiştirmez.
    setHold(on) {
      this.hold = on;
      if (on && this.anim === 'walk') this.toIdle();
      if (!on && this.seeking) this.command('ball'); // yarım kalan yolu tamamla
    }
    setBounds(minX, maxX, init = false) {
      this.minX = minX;
      this.maxX = Math.max(minX, maxX);
      if (init) this.x = rand(this.minX, this.maxX);
      this.x = this.clampX(this.x);
      if (this.walkTarget !== null) this.walkTarget = this.clampX(this.walkTarget);
    }
    // Kenardaki topa yetişebilmek için, yüzü kenara dönükken normal sınırın biraz ötesine geçebilir
    // (önü arkasından, yani kuyruk tarafından kısa).
    clampX(x) {
      const slack = Math.abs(2 * this.ch.anchorX - this.ch.frameWidth) * this.scale;
      return Math.min(this.maxX + slack, Math.max(this.minX - slack, x));
    }

    // ---- top ----
    // ball: { x, r } bırakıldı, null: kullanıcı topu eline aldı
    setBall(ball) {
      this.ball = ball;
      if (ball) return this.command('ball');
      if (this.seeking && this.anim === 'walk') this.toIdle();
      this.seeking = false;
    }
    removeBall() {
      this.setBall(null);
      this.guarding = false;
    }
    // Topun kediye yakın tarafında, burnu topa değecek kadar yakında durur.
    goToBall() {
      if (!this.ball || this.hold) return this.toIdle();
      const front = (this.ch.animations.idle.box[2] - this.ch.anchorX) * this.scale;
      const gap = front + this.ball.r + 3;
      let side = this.ball.x >= this.x ? 1 : -1;
      if (this.clampX(this.ball.x - side * gap) !== this.ball.x - side * gap) side = -side;
      const target = this.clampX(this.ball.x - side * gap);
      this.ballSide = side;
      if (Math.abs(target - this.x) < 2) return this.arriveAtBall();
      this.facing = target > this.x ? 1 : -1;
      this.walkTarget = target;
      this.play('walk');
    }
    arriveAtBall() {
      this.seeking = false;
      this.guarding = true;
      this.facing = this.ballSide;
      this.toIdle();
    }

    // ---- oynatma ----
    play(name, { reverse = false, duration = null, then = null } = {}) {
      const a = this.ch.animations[name];
      this.anim = name;
      this.def = a;
      this.reverse = reverse;
      this.step = 0; // oynatma sırasındaki adım
      this.frameElapsed = 0;
      this.stateElapsed = 0;
      this.duration = duration; // döngüler için ms
      this.then = then;
    }

    frameMs(step) {
      const f = this.def.frameMs;
      return Array.isArray(f) ? f[step % f.length] : f;
    }

    get frame() {
      const n = this.def.frames;
      const i = this.def.loop ? this.step % n : Math.min(this.step, n - 1);
      return this.reverse ? n - 1 - i : i;
    }

    get pose() {
      if (this.anim === 'walk') return 'walking';
      if (this.anim === 'loaf') return 'lying';
      if (this.anim === 'sleep') return 'sleeping';
      if (['sit_to_loaf', 'loaf_to_sleep', 'wake_up'].includes(this.anim)) return 'moving';
      return 'sitting';
    }

    timeFor(kind) {
      const [a, b] = DURATIONS[kind];
      return rand(a, b) * 1000;
    }

    // ---- durumlar ----
    toIdle() {
      this.walkTarget = null;
      this.play('idle', { duration: this.timeFor('idle'), then: () => this.decideFromIdle() });
    }
    decideFromIdle() {
      const choice = pick(FROM_IDLE);
      if (choice === 'walk') this.startWalk();
      else if (choice === 'yawn') this.play('yawn', { then: () => this.toIdle() });
      else if (choice === 'lie') this.lieDown();
      else this.toIdle();
    }
    lieDown() {
      this.play('sit_to_loaf', { then: () => this.toLoaf() });
    }
    toLoaf() {
      this.play('loaf', { duration: this.timeFor('loaf'), then: () => this.decideFromLoaf() });
    }
    decideFromLoaf() {
      if (Math.random() < 0.6) this.play('loaf_to_sleep', { then: () => this.toSleep() });
      else this.play('sit_to_loaf', { reverse: true, then: () => this.toIdle() });
    }
    toSleep() {
      this.play('sleep', { duration: this.timeFor('sleep'), then: () => this.wake() });
    }
    wake() {
      this.play('wake_up', { then: () => this.play('wake_settle', { then: () => this.toIdle() }) });
    }
    startWalk() {
      const range = this.maxX - this.minX;
      if (range < 20 || this.hold) return this.toIdle();
      const dist = rand(Math.min(120, range * 0.2), Math.min(600, range * 0.7));
      // Kenara yakınsa ters yöne dön, değilse çoğunlukla aynı yöne devam et.
      let dir = Math.random() < 0.6 ? this.facing : -this.facing;
      if (this.x - this.minX < dist && dir < 0) dir = 1;
      if (this.maxX - this.x < dist && dir > 0) dir = -1;
      this.facing = dir;
      this.walkTarget = Math.min(this.maxX, Math.max(this.minX, this.x + dir * dist));
      this.play('walk');
    }

    // Panelin Eylemler sayfasından gelen komutlar.
    // Kedi hangi pozdaysa önce uygun geçişle o eyleme hazırlanır (ör. yatıyorsa önce kalkar).
    command(cmd) {
      const pose = this.pose;
      if (cmd === 'ball') {
        if (!this.ball) return;
        this.seeking = true;
        this.guarding = false;
      } else {
        this.seeking = false;
        // Başka bir yere gitmesi ya da yatması istendiyse topu beklemeyi bırakır.
        if (['walk', 'loaf', 'sleep'].includes(cmd)) this.guarding = false;
      }
      // Bir geçiş animasyonunun ortasındaysa yarıda kesme: geçiş bitince eylemi uygula.
      if (pose === 'moving') {
        const next = this.then;
        this.then = () => {
          if (next) next();
          else this.toIdle();
          this.command(cmd);
        };
        return;
      }
      const standUp = (then) => this.play('sit_to_loaf', { reverse: true, then });
      switch (cmd) {
        case 'ball':
          if (pose === 'lying') standUp(() => this.goToBall());
          else if (pose === 'sleeping') this.play('wake_up', { then: () => this.play('wake_settle', { then: () => this.goToBall() }) });
          else this.goToBall();
          break;
        case 'idle':
          if (pose === 'sleeping') this.wake();
          else if (pose === 'lying') this.play('sit_to_loaf', { reverse: true, then: () => this.toIdle() });
          else this.toIdle();
          break;
        case 'walk':
          if (pose === 'sitting' || pose === 'walking') this.startWalk();
          else if (pose === 'sleeping') this.play('wake_up', { then: () => this.play('wake_settle', { then: () => this.startWalk() }) });
          else if (pose === 'lying') this.play('sit_to_loaf', { reverse: true, then: () => this.startWalk() });
          break;
        case 'yawn':
          if (pose === 'sitting' || pose === 'walking') this.play('yawn', { then: () => this.toIdle() });
          // Yatıyorsa önce doğrulup oturur, sonra esner.
          else if (pose === 'lying') standUp(() => this.play('yawn', { then: () => this.toIdle() }));
          // Uyuyorsa uyanma animasyonu zaten esneyerek kalkıyor.
          else if (pose === 'sleeping') this.wake();
          break;
        case 'loaf':
          if (pose === 'sitting' || pose === 'walking') this.lieDown();
          // Uyurken uykuya dalma animasyonunu tersten oynatıp başını kaldırır.
          else if (pose === 'sleeping') this.play('loaf_to_sleep', { reverse: true, then: () => this.toLoaf() });
          break;
        case 'sleep':
          if (pose === 'lying') this.play('loaf_to_sleep', { then: () => this.toSleep() });
          else if (pose === 'sitting' || pose === 'walking')
            this.play('sit_to_loaf', { then: () => this.play('loaf_to_sleep', { then: () => this.toSleep() }) });
          break;
        case 'wake':
          if (pose === 'sleeping') this.wake();
          break;
      }
    }

    // ---- zaman adımı ----
    update(dt) {
      this.stateElapsed += dt;
      this.frameElapsed += dt;
      while (this.frameElapsed >= this.frameMs(this.step)) {
        this.frameElapsed -= this.frameMs(this.step);
        this.step++;
        if (!this.def.loop && this.step >= this.def.frames) {
          this.step = this.def.frames - 1;
          const next = this.then;
          this.then = null;
          if (next) next();
          else this.toIdle();
          return;
        }
      }

      if (this.anim === 'walk' && this.walkTarget !== null) {
        const speed = this.ch.walkSpeed * this.scale; // css px / sn
        const move = (speed * dt) / 1000;
        const left = this.walkTarget - this.x;
        if (Math.abs(left) <= move) {
          this.x = this.walkTarget;
          if (this.seeking) this.arriveAtBall();
          else this.toIdle();
        } else {
          this.x += Math.sign(left) * move;
        }
        return;
      }

      if (!this.hold && !this.guarding && this.def.loop && this.duration !== null && this.stateElapsed >= this.duration && this.then) {
        const next = this.then;
        this.then = null;
        next();
      }
    }
  }

  window.CatBrain = CatBrain;
})();
