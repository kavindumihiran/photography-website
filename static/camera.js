// The front page. Choosing Gallery travels into the lens until its aperture opens
// onto the gallery; choosing About turns the camera round until its screen becomes
// the About page. Coming back plays the same thing the other way.
(() => {
  const studio = document.querySelector(".studio");
  const camera = studio.querySelector(".camera");
  const find = (name) => studio.querySelector(name);
  const [body, shadow] = [".lights", ".shadow"].map(find);
  const lights = ["key", "rim", "fill"].map((name) => find(`.${name}`));
  const [lens, iris, engraving, turning, screen, eye] = [".lens", ".iris", ".engraving", ".turning", ".screen", ".eye"].map(find);
  const words = [...studio.querySelectorAll(".across span")];
  const edges = [studio.querySelector(".top"), studio.querySelector(".tagline"), document.querySelector(".contact")].filter(Boolean);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (t) => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  const unit = () => camera.querySelector(".lights img").offsetWidth / 3.75;
  const picture = (name) => {
    const image = new Image();
    image.src = `${studio.dataset.pictures}${name}.webp`;
    image.ready = image.decode().then(() => { image.done = true; wake(); }, () => {});
    return image;
  };

  // ---- Everything that can move, and where it is heading ----

  const now = { zoom: 0, turn: 0, near: 0, glow: 0, x: 0, y: 0, open: 0.25, lean: 0, lit: 0 };
  const goal = { x: 0, y: 0, open: 0.25, lean: 0 };
  let busy = false; // travelling to or from another page
  let moves = 0; // how many go() are under way

  // Left alone, the ring, the lamps and the aperture slow to a standstill and nothing is
  // drawn any more. They move by this clock, which only runs while someone is about.
  const STAY = 3000;
  let clock = 0, alive = 1, until = performance.now() + STAY;
  let gone = false;

  const BLADES = 16, TURNS = 37;
  const blades = Array.from({ length: BLADES }, (_, i) => picture(`iris-${i}`));
  let turns = [];
  const loadTurns = () => {
    if (!turns.length) turns = Array.from({ length: TURNS }, (_, i) => picture(`turn-${i}`));
    return Promise.all(turns.map((image) => image.ready));
  };

  const irisPaper = iris.querySelector("canvas").getContext("2d");
  const turnPaper = turning.getContext("2d");
  let irisDrawn = -1, turnDrawn = -1;

  function drawIris(open) {
    const at = Math.round(clamp(open) * (BLADES - 1) * 12) / 12;
    if (at === irisDrawn) return;
    const i = Math.floor(at), rest = at - i, a = blades[i], b = blades[Math.min(i + 1, BLADES - 1)];
    if (!a.done || !b.done) return;
    irisDrawn = at;
    iris.querySelector("img").style.display = "none";
    irisPaper.globalCompositeOperation = "source-over";
    irisPaper.globalAlpha = 1;
    irisPaper.fillRect(0, 0, 480, 480);
    irisPaper.globalCompositeOperation = "lighter";
    irisPaper.globalAlpha = 1 - rest;
    irisPaper.drawImage(a, 0, 0);
    irisPaper.globalAlpha = rest;
    irisPaper.drawImage(b, 0, 0);
  }

  function paint() {
    const { zoom, turn, near, glow, x, y, lit } = now;
    const u = unit();
    const away = smooth(clamp(Math.max(zoom * 1.6, turn * 4)));

    // Lamps come on one after another, then follow the pointer and drift a little
    const drift = Math.sin(clock / 3100) * 0.12;
    const calm = 1 - away; // full light while travelling, to match the turning pictures
    const power = [
      smooth(clamp(lit * 3 - 1)) * (1 - calm * clamp(0.12 + x * 0.8 + drift, 0, 0.75)),
      smooth(clamp(lit * 3)) * (1 - calm * clamp(0.12 - x * 0.8 - drift, 0, 0.75)),
      smooth(clamp(lit * 3 - 2)) * (1 - calm * clamp(0.15 + y * 0.6, 0, 0.6)),
    ];
    lights.forEach((light, i) => { light.style.opacity = power[i].toFixed(3); });
    iris.style.opacity = smooth(clamp(lit * 3 - 2)).toFixed(3);

    // Into the lens the picture grows evenly to the eye; to the screen it also slides
    const wide = Math.min((innerWidth * 0.86) / (1.69 * u), (innerHeight * 0.8) / (1.126 * u));
    const scale = 5 ** zoom * mix(1, wide, near);
    const middle = innerHeight / 2 - camera.offsetTop;
    const moveX = near * 0.28 * u * wide - x * 14 * calm;
    const moveY = near * (middle - 0.24 * u * wide) - y * 10 * calm;
    camera.style.transform = `translate(${moveX.toFixed(2)}px, ${moveY.toFixed(2)}px) perspective(1600px) rotateY(${(now.lean * calm).toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    iris.style.transform = `translate(${(x * 0.022 * u * calm).toFixed(2)}px, ${(y * 0.022 * u * calm).toFixed(2)}px)`; // deeper, so it lags
    lens.style.opacity = clamp(zoom * 5).toFixed(3);
    engraving.style.opacity = (0.7 * clamp(lit * 3 - 2) * clamp(1 - turn * 12)).toFixed(3);
    engraving.style.transform = `rotate(${(clock * 0.003).toFixed(3)}deg)`; // once in two minutes
    drawIris(now.open + Math.sin(clock / 1700) * 0.05 * calm);

    shadow.style.opacity = (0.45 * (1 - away)).toFixed(3);
    turning.style.opacity = clamp(turn * 40).toFixed(3);
    // Once the turning pictures cover it, the front of the camera must not show around them
    body.style.visibility = iris.style.visibility = turn * 40 > 1 && turnDrawn >= 0 ? "hidden" : "";
    const frame = Math.round(turn * (TURNS - 1));
    if (turn > 0 && frame !== turnDrawn && turns[frame]?.done) {
      turnDrawn = frame;
      turnPaper.clearRect(0, 0, 960, 626);
      turnPaper.drawImage(turns[frame], 0, 0, 960, 626);
    }
    screen.style.opacity = glow.toFixed(3);

    // The two names step aside
    words.forEach((word, i) => {
      word.style.transform = `translateX(${((i ? 1 : -1) * away * 22).toFixed(2)}vw)`;
      word.style.opacity = (1 - away).toFixed(3);
    });
    for (const edge of edges) edge.style.opacity = (1 - away).toFixed(3);
  }

  let last = 0, drawing = false;
  function frame(time) {
    const passed = Math.min(50, Math.max(0, time - last));
    const ease = 1 - Math.exp(-passed * 0.004);
    last = time;
    alive += ((time < until ? 1 : 0) - alive) * ease * 0.6;
    if (alive < 0.01) alive = 0;
    clock += passed * alive;
    let far = false;
    if (!busy) for (const key in goal) {
      now[key] += (goal[key] - now[key]) * ease;
      if (Math.abs(goal[key] - now[key]) > 0.001) far = true;
    }
    paint();
    drawing = Boolean(moves || alive || far);
    if (drawing) requestAnimationFrame(frame);
  }
  // Draw again; `stay` also sets the small movements going
  function wake(stay = 0) {
    until = Math.max(until, performance.now() + stay);
    if (drawing) return;
    drawing = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  // Moves some of the values above over a time
  function go(to, ms, curve = smooth) {
    const from = { ...now }, start = performance.now();
    moves += 1;
    wake();
    return new Promise((done) => {
      (function step() {
        const t = clamp((performance.now() - start) / ms);
        for (const key in to) now[key] = mix(from[key], to[key], curve(t));
        if (t < 1) requestAnimationFrame(step); else { moves -= 1; done(); }
      })();
    });
  }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  // ---- Leaving ----

  const isGallery = (link) => /\/gallery\/$/.test(link.href);

  async function leave(link) {
    if (busy) { location.href = link.href; return; } // a second click skips the journey
    busy = true;
    if (isGallery(link)) {
      go({ open: 0 }, 1250);
      await go({ zoom: 1, lit: 1, lean: 0 }, 1300, (t) => t * t * (2.2 - 1.2 * t));
    } else {
      if (!turns.length || !turns.every((image) => image.done)) go({ lean: 9 }, 700); // begins at once, even if the pictures are still coming
      await Promise.race([loadTurns(), wait(1500)]);
      if (turns.every((image) => image.done)) {
        await go({ turn: 1, lit: 1, lean: 0 }, 1350);
        go({ glow: 1 }, 380);
        await go({ near: 1 }, 620);
        screen.style.viewTransitionName = "sheet";
      }
    }
    gone = true;
    location.href = link.href;
  }

  for (const link of document.querySelectorAll(".front-page .menu a, .ways a, .eye")) {
    link.addEventListener("click", (e) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      leave(link);
    });
    // Pointing at a way in: the aperture opens, or the camera begins to turn
    const hint = (on) => { if (isGallery(link)) goal.open = on ? 0.95 : 0.25; else goal.lean = on ? 9 : 0; wake(STAY); };
    link.addEventListener("pointerenter", () => { hint(true); if (!isGallery(link)) loadTurns(); });
    link.addEventListener("pointerleave", () => hint(false));
    link.addEventListener("focus", () => hint(link.matches(":focus-visible")));
    link.addEventListener("blur", () => hint(false));
  }
  if (matchMedia("(hover: hover)").matches) {
    addEventListener("pointermove", (e) => {
      goal.x = e.clientX / innerWidth - 0.5;
      goal.y = e.clientY / innerHeight - 0.5;
      wake(STAY);
    });
  }
  addEventListener("pointerdown", () => wake(STAY));
  addEventListener("resize", () => wake());

  // ---- Arriving ----

  async function arrive() {
    const from = window.navigation?.activation?.from?.url || document.referrer;
    const page = from.startsWith(new URL(".", location.href).href) ? from.split(/[?#]/)[0] : "";
    const still = "PageRevealEvent" in window; // the browser hands one page over to the other
    if (still && page.endsWith("/gallery/")) {
      busy = true;
      Object.assign(now, { zoom: 1, lit: 1, open: 0 });
      paint();
      await wait(350);
      go({ open: 0.25 }, 1200);
      await go({ zoom: 0 }, 1200, (t) => 1 - (1 - t) ** 3);
    } else if (still && page.endsWith("/about/")) {
      busy = true;
      Object.assign(now, { turn: 1, near: 1, glow: 1, lit: 1 });
      screen.style.viewTransitionName = "sheet";
      paint();
      await Promise.race([Promise.all([loadTurns(), wait(650)]), wait(2500)]);
      screen.style.viewTransitionName = "";
      go({ glow: 0 }, 450);
      await go({ near: 0 }, 500);
      await go({ turn: 0 }, 1000);
    } else {
      go({ lit: 1 }, 2300, (t) => t);
    }
    busy = false;
  }

  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    // Kept in memory by the browser while away
    if (!gone) return;
    gone = false;
    screen.style.viewTransitionName = "";
    go({ glow: 0, near: 0 }, 500).then(() => go({ turn: 0, zoom: 0, open: 0.25 }, 1100)).then(() => { busy = false; });
  });
  paint();
  wake(STAY);
  arrive();
  // About 580 KB, so a phone only fetches them once About is chosen
  if (matchMedia("(hover: hover)").matches && !navigator.connection?.saveData) addEventListener("load", () => setTimeout(loadTurns, 1500));
})();
