const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const $ = (selector) => document.querySelector(selector);
const ui = {
  distance: $('#distance'), coins: $('#coins'), speed: $('#speed'), lane: $('#laneNumber'),
  card: $('#startCard'), start: $('#startButton'), end: $('#endButton'),
  boost: $('#boostButton'), boostLabel: $('#boostLabel'), boostToast: $('#boostToast'),
  roadTip: $('#roadTip'), left: $('#leftButton'), right: $('#rightButton'),
};

let width = 0, height = 0, dpr = 1;
let running = false, started = false, lane = 1, laneBlend = 1;
let distance = 0, coins = 0, boost = false, boostLeft = 0, boostToastTimer = 0;
let lastTime = 0, roadMotion = 0, sceneryMotion = 0, spawnAt = 115, entities = [];
let carLean = 0, pointerStart = null;

function resize() {
  const rect = canvas.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width; height = rect.height;
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render();
}
window.addEventListener('resize', resize);

function roadGeometry(y) {
  const horizon = height * 0.39;
  const t = Math.max(0, Math.min(1, (y - horizon) / (height - horizon)));
  const perspective = t * t;
  const center = width * .5 + Math.sin(sceneryMotion * .13) * width * .022 * perspective;
  const half = width * (.035 + .43 * perspective);
  return { center, half, t, perspective };
}
function laneX(index, y) {
  const g = roadGeometry(y);
  return g.center + (index - 1) * g.half * .64;
}
function roundedRect(c, x, y, w, h, r) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
}
function drawBackground() {
  const horizon = height * .39;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 40);
  sky.addColorStop(0, '#9ba79d'); sky.addColorStop(.58, '#d2b88e'); sky.addColorStop(1, '#e8c99a');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
  const sunX = width * .74, sunY = height * .24, sunR = Math.min(width, height) * .064;
  const glow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, sunR * 2.8);
  glow.addColorStop(0, '#ffe2a8b8'); glow.addColorStop(1, '#ffe2a800');
  ctx.fillStyle = glow; ctx.fillRect(sunX - sunR * 3, sunY - sunR * 3, sunR * 6, sunR * 6);
  ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2); ctx.fillStyle = '#f6d19c'; ctx.fill();

  // Distant hills and a hazy coastal skyline.
  ctx.fillStyle = '#66756b'; ctx.beginPath(); ctx.moveTo(0, horizon + 18);
  for (let x = 0; x <= width + 20; x += 35) {
    const y = horizon - 14 + Math.sin(x * .012) * 12 + Math.sin(x * .031) * 5;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, horizon + 35); ctx.lineTo(0, horizon + 35); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#69756a';
  for (let i = 0; i < 32; i++) {
    const x = ((i * 73 + 23) % Math.ceil(width + 30)) - 10;
    const bw = 8 + (i * 17 % 15), bh = 8 + (i * 29 % 23);
    ctx.globalAlpha = .24 + (i % 3) * .06;
    ctx.fillRect(x, horizon + 5 - bh, bw, bh);
  }
  ctx.globalAlpha = 1;
  const ground = ctx.createLinearGradient(0, horizon, 0, height);
  ground.addColorStop(0, '#727a61'); ground.addColorStop(.4, '#69765c'); ground.addColorStop(1, '#34453e');
  ctx.fillStyle = ground; ctx.fillRect(0, horizon, width, height - horizon);

  // Soft scrub along the shoulders; fixed in screen space, it creates depth.
  for (let i = 0; i < 34; i++) {
    const y = horizon + 22 + ((i * 41 + sceneryMotion * 48) % (height - horizon));
    const g = roadGeometry(y), side = i % 2 ? -1 : 1;
    const x = g.center + side * (g.half + 12 + (i * 37 % Math.max(18, width * .16)));
    const size = 2 + g.t * 9;
    ctx.fillStyle = i % 3 ? '#263c35' : '#9a986e'; ctx.globalAlpha = .28 + g.t * .5;
    ctx.beginPath(); ctx.ellipse(x, y, size * 1.4, size * .5, -.18, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawRoad() {
  const horizon = height * .39;
  const top = roadGeometry(horizon), bottom = roadGeometry(height + 12);
  // Shoulder strips and dark tarmac.
  ctx.beginPath(); ctx.moveTo(top.center - top.half - 6, horizon); ctx.lineTo(bottom.center - bottom.half - 15, height + 12);
  ctx.lineTo(bottom.center + bottom.half + 15, height + 12); ctx.lineTo(top.center + top.half + 6, horizon); ctx.closePath(); ctx.fillStyle = '#c2b79a'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(top.center - top.half, horizon); ctx.lineTo(bottom.center - bottom.half, height + 12);
  ctx.lineTo(bottom.center + bottom.half, height + 12); ctx.lineTo(top.center + top.half, horizon); ctx.closePath();
  const asphalt = ctx.createLinearGradient(0, horizon, 0, height); asphalt.addColorStop(0, '#47524d'); asphalt.addColorStop(1, '#252f2e'); ctx.fillStyle = asphalt; ctx.fill();

  // Long shoulder edge lines.
  ctx.strokeStyle = '#ece4ca'; ctx.lineWidth = 2;
  [-1, 1].forEach((side) => {
    ctx.beginPath(); ctx.moveTo(top.center + side * top.half * .96, horizon);
    ctx.lineTo(bottom.center + side * bottom.half * .96, height + 8); ctx.stroke();
  });
  // Broken lane markings shift with forward motion.
  const segments = 13;
  for (let i = 0; i < segments; i++) {
    let t = ((i / segments + roadMotion * .28) % 1);
    const t2 = Math.min(1, t + .037 + t * .035);
    for (const divider of [-1 / 3, 1 / 3]) {
      const y1 = horizon + Math.pow(t, 1.8) * (height - horizon + 28);
      const y2 = horizon + Math.pow(t2, 1.8) * (height - horizon + 28);
      const g1 = roadGeometry(y1), g2 = roadGeometry(y2);
      ctx.beginPath(); ctx.moveTo(g1.center + divider * g1.half, y1); ctx.lineTo(g2.center + divider * g2.half, y2);
      ctx.strokeStyle = `rgba(235,231,211,${.35 + t * .48})`; ctx.lineWidth = .7 + t * 3.2; ctx.stroke();
    }
  }
}
function drawCoin(item) {
  const y = item.y, x = laneX(item.lane, y), g = roadGeometry(y);
  const radius = 4 + g.t * 12;
  const wobble = Math.sin(item.phase) * radius * .13;
  ctx.save(); ctx.translate(x + wobble, y - radius * .8);
  ctx.shadowColor = '#ffe08b'; ctx.shadowBlur = radius * 1.3;
  ctx.fillStyle = '#f4c767'; ctx.strokeStyle = '#fff0b3'; ctx.lineWidth = Math.max(1, radius * .14);
  ctx.beginPath(); ctx.ellipse(0, 0, radius * .76, radius, .12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0; ctx.strokeStyle = '#bb8740'; ctx.lineWidth = Math.max(.7, radius * .1);
  ctx.beginPath(); ctx.ellipse(0, 0, radius * .35, radius * .61, .12, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
function drawCar() {
  const y = height * .79;
  laneBlend += (lane - laneBlend) * .18;
  const x = laneX(laneBlend, y);
  const scale = Math.max(.68, Math.min(1.05, width / 780));
  const w = 88 * scale, h = 132 * scale;
  ctx.save(); ctx.translate(x, y); ctx.rotate(carLean * .045);
  // Tire shadow and body silhouette.
  ctx.fillStyle = '#10161580'; ctx.beginPath(); ctx.ellipse(0, h * .31, w * .72, h * .18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#131817';
  roundedRect(ctx, -w * .53, -h * .16, w * 1.06, h * .67, w * .15); ctx.fill();
  ctx.fillStyle = '#a4bf9e';
  roundedRect(ctx, -w * .46, -h * .34, w * .92, h * .74, w * .21); ctx.fill();
  // Sculpted central bonnet and fenders.
  ctx.fillStyle = '#bed1ae'; ctx.beginPath(); ctx.moveTo(-w * .41, -h * .1); ctx.lineTo(-w * .32, -h * .38); ctx.quadraticCurveTo(0, -h * .48, w * .32, -h * .38); ctx.lineTo(w * .41, -h * .1); ctx.lineTo(w * .36, h * .29); ctx.quadraticCurveTo(0, h * .44, -w * .36, h * .29); ctx.closePath(); ctx.fill();
  // Windshield, roof and rear glass.
  ctx.fillStyle = '#2c4140'; ctx.beginPath(); ctx.moveTo(-w * .31, -h * .23); ctx.quadraticCurveTo(0, -h * .4, w * .31, -h * .23); ctx.lineTo(w * .24, -h * .03); ctx.quadraticCurveTo(0, h * .03, -w * .24, -h * .03); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#405b56'; ctx.beginPath(); ctx.moveTo(-w * .24, h * .04); ctx.quadraticCurveTo(0, h * .08, w * .24, h * .04); ctx.lineTo(w * .29, h * .23); ctx.quadraticCurveTo(0, h * .3, -w * .29, h * .23); ctx.closePath(); ctx.fill();
  // Highlights, grille and tail lamps.
  ctx.fillStyle = '#e6dfc7'; roundedRect(ctx, -w * .36, h * .27, w * .23, h * .045, 3 * scale); ctx.fill();
  roundedRect(ctx, w * .13, h * .27, w * .23, h * .045, 3 * scale); ctx.fill();
  ctx.fillStyle = '#26302d'; roundedRect(ctx, -w * .14, h * .28, w * .28, h * .055, 2 * scale); ctx.fill();
  ctx.fillStyle = '#de775f'; roundedRect(ctx, -w * .43, -h * .26, w * .16, h * .065, 2 * scale); ctx.fill();
  roundedRect(ctx, w * .27, -h * .26, w * .16, h * .065, 2 * scale); ctx.fill();
  ctx.fillStyle = '#e8d9ad'; ctx.fillRect(-w * .36, -h * .38, w * .09, h * .014); ctx.fillRect(w * .27, -h * .38, w * .09, h * .014);
  // Mirrors and side highlights.
  ctx.fillStyle = '#d1d8bb'; roundedRect(ctx, -w * .53, -h * .13, w * .09, h * .12, 3 * scale); ctx.fill(); roundedRect(ctx, w * .44, -h * .13, w * .09, h * .12, 3 * scale); ctx.fill();
  ctx.restore();
}
function render() {
  if (!width || !height) return;
  ctx.clearRect(0, 0, width, height);
  drawBackground(); drawRoad();
  for (const entity of entities) if (entity.y > height * .39 && entity.y < height + 30) drawCoin(entity);
  drawCar();
}
function updateHud() {
  ui.distance.textContent = distance.toFixed(1);
  ui.coins.textContent = String(coins).padStart(2, '0');
  const speed = running ? Math.round(boost ? 148 + Math.sin(performance.now() * .004) * 7 : 88 + Math.sin(performance.now() * .001) * 2) : 88;
  ui.speed.textContent = String(speed).padStart(3, '0');
  ui.lane.textContent = String(lane + 1).padStart(2, '0');
  document.querySelectorAll('.lane-bars i').forEach((bar, i) => bar.classList.toggle('active', i === lane));
}
function changeLane(direction) {
  if (!running) return;
  const next = Math.max(0, Math.min(2, lane + direction));
  if (next !== lane) { carLean = direction * .7; lane = next; }
}
function spawnCoins() {
  let rowLane = Math.floor(Math.random() * 3);
  // Scatter a few lanes of coins in varied, readable patterns.
  const count = Math.random() < .34 ? 3 : (Math.random() < .55 ? 2 : 1);
  const step = Math.random() < .5 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    entities.push({ lane: (rowLane + i * step + 3) % 3, y: height * .39 + 5, phase: Math.random() * Math.PI * 2 });
  }
  spawnAt += 85 + Math.random() * 65;
}
function tick(now) {
  const dt = Math.min((now - (lastTime || now)) / 1000, .04); lastTime = now;
  if (running) {
    const metersPerSec = boost ? 54 : 31;
    distance += metersPerSec * dt / 1000;
    const worldStep = metersPerSec * dt;
    roadMotion += dt * (boost ? 1.8 : 1);
    sceneryMotion += dt * (boost ? 1.75 : 1);
    if (boost) { boostLeft -= dt; if (boostLeft <= 0) setBoost(false); }
    if (Math.floor(distance * 1000) >= spawnAt) spawnCoins();
    const roadTravel = dt * (boost ? height * .42 : height * .28);
    entities = entities.filter((entity) => {
      entity.y += roadTravel;
      entity.phase += dt * 4;
      if (entity.y > height * .77 - 30 && entity.y < height * .77 + 35 && entity.lane === lane && !entity.collected) {
        entity.collected = true; coins += 1;
        return false;
      }
      return entity.y < height + 40;
    });
    carLean *= .88;
    updateHud();
  }
  if (boostToastTimer > 0) { boostToastTimer -= dt; if (boostToastTimer <= 0) ui.boostToast.classList.remove('show'); }
  render(); requestAnimationFrame(tick);
}
function startDrive() {
  running = true; started = true; lane = 1; laneBlend = 1;
  distance = 0; coins = 0; entities = []; spawnAt = 65; roadMotion = 0;
  ui.card.classList.add('hidden'); ui.end.hidden = false;
  ui.roadTip.classList.remove('gone'); setTimeout(() => ui.roadTip.classList.add('gone'), 5000);
  updateHud();
}
function endDrive() {
  if (!running) return;
  running = false; setBoost(false); ui.end.hidden = true;
  ui.card.innerHTML = `<span class="card-kicker"><span class="live-dot"></span> DRIVE COMPLETE</span><h1>That was<br><em>your road.</em></h1><p>You cruised ${distance.toFixed(1)} km and picked up ${coins} ${coins === 1 ? 'coin' : 'coins'}. The highway is still waiting.</p><button class="primary-button" id="startButton">DRIVE AGAIN <span>↗</span></button><div class="start-hint">← → TO STEER <span>·</span> SPACE TO BOOST</div>`;
  ui.card.classList.remove('hidden');
  ui.card.querySelector('#startButton').addEventListener('click', startDrive);
}
function setBoost(enabled) {
  boost = Boolean(enabled && running);
  if (boost) {
    boostLeft = 2.4;
    ui.boost.classList.add('active'); ui.boostLabel.textContent = 'BOOST ACTIVE';
    ui.boostToast.classList.add('show'); boostToastTimer = .75;
  } else {
    ui.boost.classList.remove('active'); ui.boostLabel.textContent = 'HOLD TO ACCELERATE';
  }
}
ui.start.addEventListener('click', startDrive);
ui.end.addEventListener('click', endDrive);
ui.left.addEventListener('click', () => changeLane(-1));
ui.right.addEventListener('click', () => changeLane(1));
ui.boost.addEventListener('pointerdown', (event) => { event.preventDefault(); if (!running) return; ui.boost.setPointerCapture?.(event.pointerId); setBoost(true); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => ui.boost.addEventListener(type, () => setBoost(false)));
window.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', ' ', 'a', 'd', 'A', 'D'].includes(event.key)) event.preventDefault();
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') changeLane(-1);
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') changeLane(1);
  if (event.code === 'Space' && !event.repeat && running) setBoost(true);
});
window.addEventListener('keyup', (event) => { if (event.code === 'Space') setBoost(false); });
canvas.addEventListener('pointerdown', (event) => { pointerStart = { x: event.clientX, y: event.clientY }; });
canvas.addEventListener('pointerup', (event) => {
  if (!pointerStart || !running) return;
  const dx = event.clientX - pointerStart.x, dy = event.clientY - pointerStart.y;
  if (Math.abs(dx) > 24) changeLane(dx < 0 ? -1 : 1);
  else if (Math.abs(dy) < 20 && event.clientY > height * .55) changeLane(event.clientX < width / 2 ? -1 : 1);
  pointerStart = null;
});
canvas.addEventListener('pointercancel', () => { pointerStart = null; });
resize(); updateHud(); requestAnimationFrame(tick);
