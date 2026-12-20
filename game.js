(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const GROUND_Y = 250;           // y coordinate of the ground line
  const GRAVITY = 0.65;
  const JUMP_VELOCITY = -12.5;
  const START_SPEED = 6;
  const MAX_SPEED = 15;

  // ---------- State ----------
  const badger = {
    x: 60,
    w: 56,
    stand_h: 34,
    duck_h: 22,
    y: GROUND_Y,                  // y of the feet (bottom)
    vy: 0,
    ducking: false,
    onGround: true,
    frame: 0,
  };

  let obstacles = [];
  let clouds = [];
  let groundDots = [];
  let speed, score, distanceToNext, gameOver, lastTime, nightness, nightTarget;
  let started = false;
  let gameOverAt = 0;
  let highScore = Number(localStorage.getItem("badgerHighScore") || 0);

  function newCloud(x) {
    return { x, y: 30 + Math.random() * 90, w: 40 + Math.random() * 30 };
  }

  function reset() {
    obstacles = [];
    clouds = [];
    groundDots = [];
    for (let i = 0; i < 4; i++) clouds.push(newCloud(Math.random() * W));
    for (let i = 0; i < 40; i++) {
      groundDots.push({ x: Math.random() * W, y: GROUND_Y + 6 + Math.random() * 40, w: 1 + Math.random() * 3 });
    }
    speed = START_SPEED;
    score = 0;
    distanceToNext = 500;
    badger.y = GROUND_Y;
    badger.vy = 0;
    badger.ducking = false;
    badger.onGround = true;
    nightness = 0;
    nightTarget = 0;
    gameOver = false;
  }

  // ---------- Input ----------
  const keys = {};

  function restartIfReady() {
    if (performance.now() - gameOverAt > 400) {
      reset();
      started = true;
    }
  }

  function jump() {
    if (gameOver) { restartIfReady(); return; }
    started = true;
    if (badger.onGround) {
      badger.vy = JUMP_VELOCITY;
      badger.onGround = false;
    }
  }

  window.addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (!keys[e.code]) jump();
    }
    if (e.code === "ArrowDown" || e.code === "KeyS") badger.ducking = true;
    if (e.code === "KeyR" && gameOver) restartIfReady();
    keys[e.code] = true;
  });
  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") badger.ducking = false;
  });
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    jump();
  });

  // ---------- Full screen button ----------
  // Shown on touch devices that can do it (Android, iPad). iPhone Safari can't for web pages,
  // so the button stays hidden there (use Share > Add to Home Screen; see manifest.webmanifest).
  function setupFullscreen() {
    const btn = document.getElementById("fs");
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const allowed = document.fullscreenEnabled || document.webkitFullscreenEnabled;
    const installed = window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches
      || navigator.standalone;
    if (!btn || !request || !exit || !allowed || installed) return;

    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const sync = () => { btn.textContent = isFull() ? "EXIT" : "FULL"; };
    btn.hidden = false;
    sync();
    btn.addEventListener("click", () => {
      if (isFull()) { exit.call(document); return; }
      try { request.call(root); } catch (err) { /* not allowed right now */ }
    });
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);

    // Turning the device to portrait leaves full screen.
    // Listens to several events because browsers differ in which ones fire while in full screen.
    const portrait = window.matchMedia("(orientation: portrait)");
    const onTurn = () => {
      if ((portrait.matches || window.innerHeight > window.innerWidth) && isFull()) exit.call(document);
    };
    if (portrait.addEventListener) portrait.addEventListener("change", onTurn);
    else if (portrait.addListener) portrait.addListener(onTurn);
    window.addEventListener("resize", onTurn);
    window.addEventListener("orientationchange", onTurn);
  }
  if (window.matchMedia("(pointer: coarse)").matches) setupFullscreen();

  // ---------- Obstacles ----------
  // Types: rock, log, thorn, owl
  function spawnObstacle() {
    const roll = Math.random();
    const canFly = score > 250;
    let o;
    if (canFly && roll < 0.25) {
      // Owl: hits a standing badger; a ducking badger passes under the low one.
      o = { type: "owl", w: 36, h: 24, x: W + 20, y: GROUND_Y - 44 };
      if (Math.random() < 0.4) o.y = GROUND_Y - 90;   // high owl: can be ignored
    } else if (roll < 0.5) {
      o = { type: "rock", w: 30, h: 26, x: W + 20, y: GROUND_Y - 26 };
    } else if (roll < 0.8) {
      const n = Math.random() < 0.5 ? 1 : 2;
      o = { type: "thorn", w: 24 * n, h: 34, x: W + 20, y: GROUND_Y - 34, n };
    } else {
      o = { type: "log", w: 60, h: 24, x: W + 20, y: GROUND_Y - 24 };
    }
    obstacles.push(o);
    // Gap grows with speed so jumps stay fair
    distanceToNext = 260 + speed * 22 + Math.random() * 280;
  }

  // ---------- Update ----------
  function endGame() {
    gameOver = true;
    gameOverAt = performance.now();
    const s = Math.floor(score);
    if (s > highScore) {
      highScore = s;
      localStorage.setItem("badgerHighScore", String(highScore));
    }
  }

  function update(dt) {
    // dt is measured in "60fps frames"
    if (!started || gameOver) return;

    speed = Math.min(MAX_SPEED, speed + 0.002 * dt);
    score += speed * dt * 0.1;

    // Badger physics
    if (!badger.onGround) {
      const extra = badger.ducking ? 1.8 : 1;       // fast-fall when ducking in the air
      badger.vy += GRAVITY * extra * dt;
      badger.y += badger.vy * dt;
      if (badger.y >= GROUND_Y) {
        badger.y = GROUND_Y;
        badger.vy = 0;
        badger.onGround = true;
      }
    }
    badger.frame += dt * speed * 0.03;

    // Obstacles
    distanceToNext -= speed * dt;
    if (distanceToNext <= 0) spawnObstacle();
    for (const o of obstacles) {
      o.x -= speed * dt * (o.type === "owl" ? 1.15 : 1);
    }
    obstacles = obstacles.filter(o => o.x + o.w > -10);

    // Scenery
    for (const c of clouds) {
      c.x -= speed * 0.15 * dt;
      if (c.x + c.w < 0) Object.assign(c, newCloud(W + Math.random() * 100));
    }
    for (const d of groundDots) {
      d.x -= speed * dt;
      if (d.x + d.w < 0) {
        d.x = W + Math.random() * 50;
        d.y = GROUND_Y + 6 + Math.random() * 40;
      }
    }

    // Day / night cycle every 700 points
    nightTarget = Math.floor(score / 700) % 2 === 1 ? 1 : 0;
    nightness += (nightTarget - nightness) * 0.02 * dt;

    // Collision (hitboxes are slightly shrunk to be forgiving)
    const bh = badger.ducking && badger.onGround ? badger.duck_h : badger.stand_h;
    const bx1 = badger.x + 6, bx2 = badger.x + badger.w - 4;
    const by1 = badger.y - bh + 4, by2 = badger.y - 2;
    for (const o of obstacles) {
      const ox1 = o.x + 4, ox2 = o.x + o.w - 4;
      const oy1 = o.y + 3, oy2 = o.y + o.h - 2;
      if (bx1 < ox2 && bx2 > ox1 && by1 < oy2 && by2 > oy1) {
        endGame();
        break;
      }
    }
  }

  // ---------- Drawing ----------
  function mix(a, b, t) {
    const pa = a.match(/\w\w/g).map(h => parseInt(h, 16));
    const pb = b.match(/\w\w/g).map(h => parseInt(h, 16));
    return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }

  function drawBadger() {
    const h = badger.ducking && badger.onGround ? badger.duck_h : badger.stand_h;
    ctx.save();
    ctx.translate(badger.x, badger.y);
    ctx.scale(1, h / badger.stand_h);   // squash vertically when ducking (feet stay on the ground)

    // Legs (alternate while running on the ground)
    const step = badger.onGround && started && !gameOver ? Math.floor(badger.frame) % 2 : 0;
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(8, -8, 6, step ? 8 : 4);
    ctx.fillRect(16, -8, 6, step ? 4 : 8);
    ctx.fillRect(28, -8, 6, step ? 8 : 4);
    ctx.fillRect(36, -8, 6, step ? 4 : 8);

    // Tail
    ctx.fillStyle = "#6a6d72";
    ctx.fillRect(-2, -22, 8, 8);

    // Body
    ctx.fillStyle = "#4a4d52";
    ctx.fillRect(4, -26, 38, 20);
    ctx.fillStyle = "#8b8f95";            // grizzled grey back
    ctx.fillRect(6, -26, 34, 6);
    ctx.fillStyle = "#2b2b2b";            // dark belly
    ctx.fillRect(6, -10, 34, 4);

    // Head (white with the classic dark stripe through the eye)
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(36, -31, 20, 19);
    ctx.fillRect(54, -25, 4, 9);          // snout
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(40, -26, 16, 6);
    ctx.fillStyle = "#fff";
    ctx.fillRect(48, -24, 2, 2);          // eye glint
    ctx.fillStyle = "#000";
    ctx.fillRect(56, -25, 3, 4);          // nose
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(38, -34, 6, 4);          // ear
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(39, -35, 4, 2);

    ctx.restore();
  }

  function drawObstacle(o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    switch (o.type) {
      case "rock":
        ctx.fillStyle = "#7d7d7d";
        ctx.beginPath();
        ctx.moveTo(0, o.h);
        ctx.lineTo(4, 8);
        ctx.lineTo(14, 0);
        ctx.lineTo(26, 6);
        ctx.lineTo(o.w, o.h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#a0a0a0";
        ctx.fillRect(10, 4, 8, 4);
        break;
      case "log":
        ctx.fillStyle = "#7a4e2a";
        ctx.fillRect(0, 0, o.w, o.h);
        ctx.fillStyle = "#5c3a1e";
        ctx.fillRect(0, 8, o.w, 3);
        ctx.fillRect(0, 17, o.w, 3);
        ctx.fillStyle = "#c99a62";        // cut end
        ctx.fillRect(0, 0, 6, o.h);
        break;
      case "thorn":
        for (let i = 0; i < o.n; i++) {
          const bx = i * 24;
          ctx.fillStyle = "#2f6b2f";
          ctx.beginPath();
          ctx.moveTo(bx, o.h);
          ctx.lineTo(bx + 4, 8);
          ctx.lineTo(bx + 8, o.h - 8);
          ctx.lineTo(bx + 12, 0);
          ctx.lineTo(bx + 16, o.h - 8);
          ctx.lineTo(bx + 20, 10);
          ctx.lineTo(bx + 24, o.h);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#c33";         // berries
          ctx.fillRect(bx + 9, o.h - 14, 3, 3);
          ctx.fillRect(bx + 15, o.h - 20, 3, 3);
        }
        break;
      case "owl": {
        const flap = Math.floor(performance.now() / 150) % 2;
        ctx.fillStyle = "#8a6a43";
        ctx.fillRect(10, 6, 18, 16);      // body
        ctx.fillRect(6, 0, 18, 12);       // head
        ctx.fillStyle = "#d9c7a3";
        ctx.fillRect(10, 14, 10, 8);      // belly
        ctx.fillStyle = "#fff";
        ctx.fillRect(8, 3, 5, 5);
        ctx.fillRect(17, 3, 5, 5);        // eyes
        ctx.fillStyle = "#000";
        ctx.fillRect(10, 5, 2, 2);
        ctx.fillRect(19, 5, 2, 2);
        ctx.fillStyle = "#e0a020";
        ctx.fillRect(2, 7, 5, 3);         // beak (facing left)
        ctx.fillStyle = "#6a4e2c";        // wings
        if (flap) ctx.fillRect(22, -6, 12, 14);
        else ctx.fillRect(22, 10, 12, 12);
        break;
      }
    }
    ctx.restore();
  }

  function render() {
    const bg = mix("ffffff", "14142a", nightness);
    const fg = mix("333333", "e8e8e8", nightness);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Moon at night
    if (nightness > 0.05) {
      ctx.globalAlpha = nightness;
      ctx.fillStyle = "#f3efc8";
      ctx.beginPath(); ctx.arc(680, 55, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(688, 50, 16, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Clouds
    ctx.fillStyle = mix("e4e4e4", "3a3a52", nightness);
    for (const c of clouds) {
      ctx.fillRect(c.x, c.y, c.w, 8);
      ctx.fillRect(c.x + 8, c.y - 6, c.w - 20, 6);
    }

    // Ground
    ctx.fillStyle = fg;
    ctx.fillRect(0, GROUND_Y, W, 2);
    ctx.fillStyle = mix("999999", "777788", nightness);
    for (const d of groundDots) ctx.fillRect(d.x, d.y, d.w, 2);

    for (const o of obstacles) drawObstacle(o);
    drawBadger();

    // HUD
    ctx.fillStyle = fg;
    ctx.font = "bold 18px 'Courier New', monospace";
    ctx.textAlign = "right";
    ctx.fillText(
      "HI " + String(highScore).padStart(5, "0") + "  " + String(Math.floor(score)).padStart(5, "0"),
      W - 15, 28
    );

    ctx.textAlign = "center";
    if (!started) {
      ctx.font = "bold 22px 'Courier New', monospace";
      ctx.fillText("Press SPACE or tap to start", W / 2, 130);
    }
    if (gameOver) {
      ctx.font = "bold 36px 'Courier New', monospace";
      ctx.fillText("GAME OVER", W / 2, 120);
      ctx.font = "16px 'Courier New', monospace";
      ctx.fillText("Press SPACE, R or tap to restart", W / 2, 150);
    }
  }

  // ---------- Main loop ----------
  function loop(t) {
    if (!lastTime) lastTime = t;
    const dt = Math.min((t - lastTime) / (1000 / 60), 3);   // clamp after tab switches
    lastTime = t;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  reset();
  requestAnimationFrame(loop);
})();
