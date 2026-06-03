// ── Pixel Pong ──────────────────────────────────────────────────────────────
const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');

const W = canvas.width;
const H = canvas.height;

const PADDLE_W  = 14;
const PADDLE_H  = 90;
const BALL_SIZE = 14;
const PADDLE_SPEED = 5.5;
const WIN_SCORE    = 7;
const PIXEL_FONT   = '"Press Start 2P", monospace';

// ── Audio (Web Audio API) ────────────────────────────────────────────────────
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function beep(freq, type = 'square', duration = 0.07, vol = 0.18) {
  const osc  = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

const sounds = {
  paddle : () => beep(440, 'square', 0.06),
  wall   : () => beep(280, 'square', 0.05),
  score  : () => beep(160, 'sawtooth', 0.35, 0.25),
  win    : () => { beep(523, 'square', 0.15); setTimeout(() => beep(659, 'square', 0.15), 150); setTimeout(() => beep(784, 'square', 0.3), 300); },
};

// ── State ────────────────────────────────────────────────────────────────────
let state       = 'menu';   // menu | playing | pause | gameover
let vsAI        = true;
let animId      = null;

const keys = {};
window.addEventListener('keydown', e => {
  keys[e.key] = true;
  if (e.key === 'Escape' && state === 'playing') togglePause();
  if (e.key === ' '     && state === 'playing') togglePause();
});
window.addEventListener('keyup',  e => { keys[e.key] = false; });

// ── Game objects ─────────────────────────────────────────────────────────────
let p1, p2, ball, trail, particles;

function resetObjects() {
  p1 = { x: 28,         y: H/2 - PADDLE_H/2, w: PADDLE_W, h: PADDLE_H, score: 0, color: '#00ffcc' };
  p2 = { x: W-28-PADDLE_W, y: H/2 - PADDLE_H/2, w: PADDLE_W, h: PADDLE_H, score: 0, color: '#ff6699' };
  ball = resetBall();
  trail = [];
  particles = [];
}

function resetBall() {
  const angle = (Math.random() * 0.6 - 0.3) + (Math.random() < 0.5 ? 0 : Math.PI);
  const speed = 5.5;
  return {
    x: W/2, y: H/2,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    size: BALL_SIZE,
    speed,
  };
}

// ── Particle burst ───────────────────────────────────────────────────────────
function burst(x, y, color, n = 14) {
  for (let i = 0; i < n; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd   = Math.random() * 4 + 1;
    particles.push({
      x, y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 1,
      color,
      size: Math.random() * 5 + 2,
    });
  }
}

// ── Update ───────────────────────────────────────────────────────────────────
function update() {
  movePaddles();
  moveBall();
  updateTrail();
  updateParticles();
}

function movePaddles() {
  // Player 1
  if (keys['w'] || keys['W']) p1.y -= PADDLE_SPEED;
  if (keys['s'] || keys['S']) p1.y += PADDLE_SPEED;
  p1.y = clamp(p1.y, 0, H - p1.h);

  // Player 2 or AI
  if (vsAI) {
    const center = p2.y + p2.h / 2;
    const diff   = (ball.y - center) * 0.07;
    const aiSpd  = Math.min(PADDLE_SPEED * 0.92, Math.abs(diff));
    p2.y += Math.sign(diff) * aiSpd;
  } else {
    if (keys['ArrowUp'])   p2.y -= PADDLE_SPEED;
    if (keys['ArrowDown']) p2.y += PADDLE_SPEED;
  }
  p2.y = clamp(p2.y, 0, H - p2.h);
}

function moveBall() {
  ball.x += ball.vx;
  ball.y += ball.vy;

  // Wall bounce (top/bottom)
  if (ball.y <= 0) {
    ball.y = 0; ball.vy *= -1;
    sounds.wall();
    burst(ball.x, ball.y, '#ffffff', 6);
  }
  if (ball.y + ball.size >= H) {
    ball.y = H - ball.size; ball.vy *= -1;
    sounds.wall();
    burst(ball.x, ball.y + ball.size, '#ffffff', 6);
  }

  // Paddle collisions
  if (hitPaddle(ball, p1)) {
    ball.x  = p1.x + p1.w;
    ball.vx = Math.abs(ball.vx) * 1.04;
    ball.vy = spinFromPaddle(ball, p1);
    ball.speed = Math.hypot(ball.vx, ball.vy);
    sounds.paddle();
    burst(ball.x, ball.y + ball.size/2, p1.color);
  }
  if (hitPaddle(ball, p2)) {
    ball.x  = p2.x - ball.size;
    ball.vx = -Math.abs(ball.vx) * 1.04;
    ball.vy = spinFromPaddle(ball, p2);
    ball.speed = Math.hypot(ball.vx, ball.vy);
    sounds.paddle();
    burst(ball.x + ball.size, ball.y + ball.size/2, p2.color);
  }

  // Speed cap
  const maxSpd = 14;
  if (Math.abs(ball.vx) > maxSpd) ball.vx = Math.sign(ball.vx) * maxSpd;
  if (Math.abs(ball.vy) > maxSpd) ball.vy = Math.sign(ball.vy) * maxSpd;

  // Scoring
  if (ball.x + ball.size < 0) {
    p2.score++;
    sounds.score();
    burst(W * 0.1, H/2, p2.color, 30);
    checkWin() || (ball = resetBall());
  }
  if (ball.x > W) {
    p1.score++;
    sounds.score();
    burst(W * 0.9, H/2, p1.color, 30);
    checkWin() || (ball = resetBall());
  }
}

function spinFromPaddle(b, p) {
  const rel = (b.y + b.size/2 - (p.y + p.h/2)) / (p.h/2);
  return rel * 6;
}

function hitPaddle(b, p) {
  return b.x < p.x + p.w &&
         b.x + b.size > p.x &&
         b.y < p.y + p.h &&
         b.y + b.size > p.y;
}

function checkWin() {
  if (p1.score >= WIN_SCORE || p2.score >= WIN_SCORE) {
    const winner = p1.score >= WIN_SCORE
      ? (vsAI ? 'DU VINNER! 🎉' : 'SPILLER 1 VINNER!')
      : (vsAI ? 'AI VINNER...'  : 'SPILLER 2 VINNER!');
    sounds.win();
    showGameOver(winner);
    return true;
  }
  return false;
}

// ── Trail / Particles ────────────────────────────────────────────────────────
function updateTrail() {
  trail.push({ x: ball.x, y: ball.y, life: 1 });
  if (trail.length > 18) trail.shift();
  trail.forEach(t => { t.life -= 0.06; });
}

function updateParticles() {
  particles.forEach(p => {
    p.x += p.vx; p.y += p.vy;
    p.vy += 0.12;
    p.life -= 0.03;
  });
  particles = particles.filter(p => p.life > 0);
}

// ── Draw ─────────────────────────────────────────────────────────────────────
function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  drawCenterLine();
  drawTrail();
  drawParticles();
  drawPaddle(p1);
  drawPaddle(p2);
  drawBall();
  drawScores();
  if (state === 'playing') drawPauseHint();
}

function drawBackground() {
  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(0, 0, W, H);

  // Subtle grid
  ctx.strokeStyle = 'rgba(0,255,200,0.04)';
  ctx.lineWidth = 1;
  const gs = 40;
  for (let x = 0; x < W; x += gs) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += gs) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
}

function drawCenterLine() {
  ctx.setLineDash([12, 12]);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W/2, 0);
  ctx.lineTo(W/2, H);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawPaddle(p) {
  // Glow
  ctx.shadowColor  = p.color;
  ctx.shadowBlur   = 18;
  ctx.fillStyle    = p.color;
  pixelRect(p.x, p.y, p.w, p.h);
  ctx.shadowBlur = 0;
}

function drawBall() {
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur  = 20;
  ctx.fillStyle   = '#ffffff';
  pixelRect(ball.x, ball.y, ball.size, ball.size);
  ctx.shadowBlur  = 0;
}

function drawTrail() {
  trail.forEach((t, i) => {
    const alpha = t.life * 0.55;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#88eeff';
    const sz = ball.size * (i / trail.length) * 0.9;
    ctx.fillRect(Math.round(t.x + (ball.size - sz)/2), Math.round(t.y + (ball.size - sz)/2), Math.round(sz), Math.round(sz));
  });
  ctx.globalAlpha = 1;
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = p.life;
    ctx.fillStyle   = p.color;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size));
  });
  ctx.globalAlpha = 1;
}

function drawScores() {
  ctx.font      = '3rem ' + PIXEL_FONT;
  ctx.textAlign = 'center';

  ctx.fillStyle   = '#00ffcc';
  ctx.shadowColor = '#00ffcc';
  ctx.shadowBlur  = 14;
  ctx.fillText(p1.score, W/2 - 120, 80);

  ctx.fillStyle   = '#ff6699';
  ctx.shadowColor = '#ff6699';
  ctx.fillText(p2.score, W/2 + 120, 80);
  ctx.shadowBlur  = 0;

  // Mode label
  ctx.font      = '0.5rem ' + PIXEL_FONT;
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillText(vsAI ? '1P vs AI' : '2 SPILLERE', W/2, 110);
}

function drawPauseHint() {
  ctx.font      = '0.45rem ' + PIXEL_FONT;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.textAlign = 'center';
  ctx.fillText('ESC / SPACE = pause', W/2, H - 14);
}

// ── Pixel helper ─────────────────────────────────────────────────────────────
function pixelRect(x, y, w, h) {
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// ── Game loop ────────────────────────────────────────────────────────────────
function loop() {
  if (state !== 'playing') return;
  update();
  draw();
  animId = requestAnimationFrame(loop);
}

// ── Screen helpers ───────────────────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  if (id) document.getElementById(id).classList.add('active');
}

function startGame(ai) {
  audioCtx.resume();
  vsAI = ai;
  resetObjects();
  state = 'playing';
  showScreen(null);
  cancelAnimationFrame(animId);
  loop();
}

function togglePause() {
  if (state === 'playing') {
    state = 'pause';
    cancelAnimationFrame(animId);
    showScreen('pauseScreen');
  } else if (state === 'pause') {
    state = 'playing';
    showScreen(null);
    loop();
  }
}

function showGameOver(msg) {
  state = 'gameover';
  cancelAnimationFrame(animId);
  draw(); // final frame
  document.getElementById('winnerText').textContent = msg;
  showScreen('gameoverScreen');
}

// ── Button wiring ─────────────────────────────────────────────────────────────
document.getElementById('btnVsAI').onclick          = () => startGame(true);
document.getElementById('btn2P').onclick            = () => startGame(false);
document.getElementById('btnResume').onclick        = () => togglePause();
document.getElementById('btnMenuFromPause').onclick = () => { state = 'menu'; cancelAnimationFrame(animId); showScreen('overlay'); };
document.getElementById('btnPlayAgain').onclick     = () => startGame(vsAI);
document.getElementById('btnMenuFromEnd').onclick   = () => { state = 'menu'; showScreen('overlay'); };

// Initial draw so canvas isn't blank behind menu
resetObjects();
draw();
