// The moving background of the login page: points joined by lines, drawn to the mouse, now and then a shooting star.
// Stands still for people who switched animations off.
const canvas = document.getElementById('scene');
const pen = canvas.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const NEAR = 130; // points closer than this are joined
const COLOURS = ['#ffd75e', '#8cc4ff', '#c0a2ff', '#7fe0d6'];

let width = 0;
let height = 0;
let points = [];
let meteor = null;
let frame = 0;
let last = 0;
const mouse = { x: -999, y: -999 };

const between = (a, b) => a + Math.random() * (b - a);

function resize() {
  const scale = Math.min(devicePixelRatio || 1, 2);
  width = innerWidth;
  height = innerHeight;
  canvas.width = width * scale;
  canvas.height = height * scale;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  const count = Math.min(90, Math.round((width * height) / 15000));
  points = Array.from({ length: count }, (_, i) => ({
    x: between(0, width), y: between(0, height), vx: between(-18, 18), vy: between(-18, 18), r: between(1, 2.6), colour: COLOURS[i % COLOURS.length],
  }));
  draw();
}

// seconds: time since the last picture
function move(seconds) {
  for (const p of points) {
    const dx = mouse.x - p.x;
    const dy = mouse.y - p.y;
    const pull = Math.hypot(dx, dy) < 190 ? 0.25 : 0;
    p.x = (p.x + (p.vx + dx * pull) * seconds + width) % width;
    p.y = (p.y + (p.vy + dy * pull) * seconds + height) % height;
  }
  if (!meteor && Math.random() < seconds / 5) meteor = { x: between(0, width * 0.8), y: between(0, height * 0.3), age: 0 };
  if (!meteor) return;
  meteor.age += seconds;
  meteor.x += 620 * seconds;
  meteor.y += 260 * seconds;
  if (meteor.age > 1) meteor = null;
}

function line(x1, y1, x2, y2, alpha, colour) {
  pen.globalAlpha = alpha;
  pen.strokeStyle = colour;
  pen.beginPath();
  pen.moveTo(x1, y1);
  pen.lineTo(x2, y2);
  pen.stroke();
}

function draw() {
  pen.clearRect(0, 0, width, height);
  pen.lineWidth = 1;
  points.forEach((a, i) => {
    for (const b of points.slice(i + 1)) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < NEAR) line(a.x, a.y, b.x, b.y, (1 - d / NEAR) * 0.35, '#a9cdf5');
    }
    const d = Math.hypot(a.x - mouse.x, a.y - mouse.y);
    if (d < 190) line(a.x, a.y, mouse.x, mouse.y, (1 - d / 190) * 0.6, '#ffd75e');
    pen.globalAlpha = 0.85;
    pen.fillStyle = a.colour;
    pen.beginPath();
    pen.arc(a.x, a.y, a.r, 0, Math.PI * 2);
    pen.fill();
  });
  if (meteor) {
    pen.lineWidth = 2;
    line(meteor.x - 110, meteor.y - 46, meteor.x, meteor.y, Math.sin(Math.PI * Math.min(1, meteor.age)) * 0.9, '#fff3c4');
  }
  pen.globalAlpha = 1;
}

function step(now) {
  move(Math.min(0.05, (now - last) / 1000));
  last = now;
  draw();
  frame = requestAnimationFrame(step);
}

function start() {
  cancelAnimationFrame(frame);
  if (calm.matches) return draw();
  last = performance.now();
  frame = requestAnimationFrame(step);
}

addEventListener('resize', resize);
calm.addEventListener('change', start);
document.addEventListener('pointerleave', () => { mouse.x = -999; mouse.y = -999; });
addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || calm.matches) return;
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  // the logo side follows the mouse a little, see --x and --y in style.css
  document.body.style.setProperty('--x', (event.clientX / width - 0.5).toFixed(3));
  document.body.style.setProperty('--y', (event.clientY / height - 0.5).toFixed(3));
});
resize();
start();
