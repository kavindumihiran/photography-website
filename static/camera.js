// The front page. Choosing Gallery travels into the lens until its aperture opens
// onto the gallery; choosing About turns the camera round until its screen becomes
// the About page. Coming back plays the same thing the other way.
(() => {
  const studio = document.querySelector(".studio");
  const camera = studio.querySelector(".camera");
  const find = (name) => studio.querySelector(name);
  const paper = find(".picture"), ink = paper.getContext("2d");
  const [engraving, screen, eye] = [".engraving", ".screen", ".eye"].map(find);
  const words = [...studio.querySelectorAll(".across span")];
  const edges = [studio.querySelector(".top"), studio.querySelector(".tagline"), document.querySelector(".contact")].filter(Boolean);
  const calmly = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (t) => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;

  // One unit of the 3D model and the middle of the lens, in pixels, and a canvas to match
  let u, top, width, height;
  function measure() {
    u = parseFloat(getComputedStyle(eye).width) / 1.86;
    top = camera.offsetTop;
    width = paper.clientWidth;
    height = paper.clientHeight;
    const sharp = Math.min(devicePixelRatio, 2, Math.sqrt(4e6 / (width * height)));
    paper.width = Math.round(width * sharp);
    paper.height = Math.round(height * sharp);
  }
  measure();
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  // One lost picture would leave a hole in the camera, so a failed download is tried again
  const picture = (name) => {
    const image = new Image();
    const load = (tries) => new Promise((done) => {
      image.onload = done;
      image.onerror = () => { if (tries) wait(600 * (5 - tries)).then(() => load(tries - 1)).then(done); else done(); };
      image.src = `${studio.dataset.pictures}${name}.webp`;
    });
    // Short of memory, a browser may refuse to open a picture early; it can still be painted
    image.ready = load(4).then(() => image.decode()).catch(() => {}).then(() => { image.done = image.naturalWidth > 0; wake(); });
    return image;
  };

  // Phones get the small pictures: the large ones are 18 MB each once opened
  const size = (u * 3.75 * paper.width) / width > 1400 ? 2400 : 1200;
  const lights = ["key", "rim", "fill"].map((name) => picture(`${name}-${size}`));
  const shape = picture(size > 1200 ? "shape" : "shape-1200");
  const lens = picture("lens"), shadow = picture("shadow");

  // ---- Everything that can move, and where it is heading ----

  const now = { zoom: 0, turn: 0, near: 0, glow: 0, x: 0, y: 0, open: 0.25, lean: 0, lit: calmly ? 1 : 0 };
  const goal = { x: 0, y: 0, open: 0.25, lean: 0 };
  let busy = false; // travelling to or from another page
  let moves = 0; // how many go() are under way

  // Left alone, the ring, the lamps and the aperture slow to a standstill and nothing is
  // drawn any more. They move by this clock, which only runs while someone is about.
  const STAY = 3000;
  let clock = 0, alive = calmly ? 0 : 1, until = calmly ? 0 : performance.now() + STAY;
  let gone = false;

  const BLADES = 16, TURNS = 37;
  const ready = Promise.all([...lights, shape, lens, shadow].map((image) => image.ready));
  const blades = Array.from({ length: BLADES }, (_, i) => picture(`iris-${i}`));
  let turns = [], turnDrawn = -1;
  const loadTurns = () => {
    if (!turns.length) turns = Array.from({ length: TURNS }, (_, i) => picture(`turn-${i}`));
    return Promise.all(turns.map((image) => image.ready));
  };

  // Paints one picture with its left top corner at x, y, in units from the middle of the lens
  function put(image, x, y, w, h, strength = 1, how = "source-over") {
    if (!image?.done || strength <= 0) return;
    ink.globalAlpha = Math.min(1, strength);
    ink.globalCompositeOperation = how;
    ink.drawImage(image, x, y, w, h);
  }
  // The lamps are added together on black, then the camera is cut out of it
  function front(power, glass, open, x, y) {
    if (!shape.done || !lights.every((light) => light.done)) return;
    ink.globalAlpha = 1;
    ink.globalCompositeOperation = "source-over";
    ink.fillStyle = "#000";
    ink.fillRect(-1.955, -1.7, 3.75, 3);
    lights.forEach((light, i) => put(light, -1.955, -1.7, 3.75, 3, power[i], "lighter"));
    if (glass > 0) { // a sharper picture of the lens for travelling into it
      ink.save();
      ink.beginPath();
      ink.arc(0, 0, 0.9215, 0, 7);
      ink.clip();
      put(lens, -0.95, -0.95, 1.9, 1.9, glass);
      ink.restore();
    }
    const at = clamp(open) * (BLADES - 1), i = Math.floor(at);
    put(blades[i], x - 0.66, y - 0.66, 1.32, 1.32, (1 - at + i) * power[3], "lighter");
    put(blades[i + 1], x - 0.66, y - 0.66, 1.32, 1.32, (at - i) * power[3], "lighter");
    put(shape, -1.955, -1.7, 3.75, 3, 1, "destination-in");
  }

  function paint() {
    const { zoom, turn, near, glow, x, y, lit } = now;
    const away = smooth(clamp(Math.max(zoom * 1.6, turn * 4)));

    // Lamps come on one after another, then follow the pointer and drift a little
    const drift = Math.sin(clock / 3100) * 0.12;
    const calm = 1 - away; // full light while travelling, to match the turning pictures
    const power = [
      smooth(clamp(lit * 3 - 1)) * (1 - calm * clamp(0.12 + x * 0.8 + drift, 0, 0.75)),
      smooth(clamp(lit * 3)) * (1 - calm * clamp(0.12 - x * 0.8 - drift, 0, 0.75)),
      smooth(clamp(lit * 3 - 2)) * (1 - calm * clamp(0.15 + y * 0.6, 0, 0.6)),
      smooth(clamp(lit * 3 - 2)), // the aperture
    ];

    // Into the lens the picture grows evenly to the eye; to the screen it also slides
    const wide = Math.min((innerWidth * 0.86) / (1.69 * u), (innerHeight * 0.8) / (1.126 * u));
    const scale = 5 ** zoom * mix(1, wide, near);
    const middle = innerHeight / 2 - top;
    const nearX = near * 0.28 * u * wide, swayX = -x * 14 * calm;
    const nearY = near * (middle - 0.24 * u * wide), swayY = -y * 10 * calm;
    const angle = now.lean * calm;
    const lean = angle > 0.01 ? `perspective(1600px) rotateY(${angle.toFixed(2)}deg)` : ""; // in 3D only while it leans: that costs memory
    camera.style.transform = `translate(${(nearX + swayX).toFixed(2)}px, ${(nearY + swayY).toFixed(2)}px) ${lean} scale(${scale.toFixed(4)})`;
    paper.style.transform = `translate(${swayX.toFixed(2)}px, ${swayY.toFixed(2)}px) ${lean}`;
    engraving.style.opacity = (0.7 * clamp(lit * 3 - 2) * clamp(1 - turn * 12)).toFixed(3);
    engraving.style.transform = `rotate(${(clock * 0.003).toFixed(3)}deg)`; // once in two minutes

    const frame = Math.round(turn * (TURNS - 1));
    if (turn > 0 && turns[frame]?.done) turnDrawn = frame;
    if (turn === 0) turnDrawn = -1;
    const turned = turnDrawn < 0 ? 0 : clamp(turn * 40);
    const dot = (paper.width / width) * u * scale;
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, paper.width, paper.height);
    ink.setTransform(dot, 0, 0, dot, (width / 2 + nearX) * (paper.width / width), (top + nearY) * (paper.width / width));
    // Once the turning pictures cover it, the front of the camera must not show around them. The aperture lies deeper, so it lags.
    if (turned < 1) front(power, clamp(zoom * 5), now.open + Math.sin(clock / 1700) * 0.05 * calm, x * 0.022 * calm, y * 0.022 * calm);
    put(turns[turnDrawn], -2.3, -1.7, 4.6, 3, turned);
    put(shadow, -2.705, -2.2, 5.25, 4.5, 0.45 * (1 - away), "destination-over");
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
  // A phone may clear the canvas to save memory while the page is out of sight
  paper.addEventListener("contextrestored", () => wake());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });

  if (calmly) { // the camera stands still and the ways in are plain links
    const once = () => { measure(); paint(); };
    Promise.all([ready, ...blades.map((image) => image.ready)]).then(once);
    addEventListener("resize", once);
    return;
  }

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
  addEventListener("resize", () => { measure(); paint(); wake(); });

  // ---- Arriving ----

  async function arrive() {
    const from = window.navigation?.activation?.from?.url || document.referrer;
    const page = from.startsWith(new URL(".", location.href).href) ? from.split(/[?#]/)[0] : "";
    const still = "PageRevealEvent" in window; // the browser hands one page over to the other
    if (still && page.endsWith("/gallery/")) {
      busy = true;
      Object.assign(now, { zoom: 1, lit: 1, open: 0 });
      paint();
      await Promise.all([ready, wait(350)]);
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
      await ready;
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
