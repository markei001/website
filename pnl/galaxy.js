// The Orbit galaxy behind the page. The camera flies toward the core as the month gets closer to its goal.
const T = window.THREE, canvas = document.getElementById('gl');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let goal = 0, draw = () => {};
export function flyTo(p) { goal = p; if (still.matches) draw(true); }

try {
  const small = innerWidth < 700;
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor(0x04040a);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, .1, 200);

  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  [[0, 1], [.2, .8], [.5, .15], [1, 0]].forEach(([s, a]) => gr.addColorStop(s, `rgba(255,255,255,${a})`));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const dot = new T.CanvasTexture(c);
  const points = (pos, opt, col) => {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    if (col) geo.setAttribute('color', new T.BufferAttribute(col, 3));
    return new T.Points(geo, new T.PointsMaterial({ map: dot, transparent: true, depthWrite: false, ...opt }));
  };

  const n = small ? 25000 : 60000, R = 7, galaxy = new T.Group();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const inside = new T.Color('#ffb46b'), outside = new T.Color('#4f3dff'), mix = new T.Color();
  for (let i = 0; i < n; i++) {
    const r = Math.pow(Math.random(), 1.4) * R, a = (i % 5) / 5 * Math.PI * 2 + r * 1.1;
    const off = () => Math.random() ** 3 * (Math.random() < .5 ? 1 : -1) * .5 * r;
    pos.set([Math.cos(a) * r + off(), off() * .35, Math.sin(a) * r + off()], i * 3);
    mix.copy(inside).lerp(outside, Math.min(1, r / R * 1.15));
    col.set([mix.r, mix.g, mix.b], i * 3);
  }
  galaxy.add(points(pos, { size: .045, vertexColors: true, blending: T.AdditiveBlending }, col));
  const core = new T.Sprite(new T.SpriteMaterial({ map: dot, color: 0xffc58a, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  core.scale.set(3.2, 3.2, 1); galaxy.add(core); scene.add(galaxy);

  const sky = new Float32Array(3000 * 3);
  for (let i = 0; i < 3000; i++) {
    const r = 40 + Math.random() * 60, t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
    sky.set([r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)], i * 3);
  }
  scene.add(points(sky, { size: .35, color: 0xbfc6ff, opacity: .8 }));

  const path = new T.CatmullRomCurve3([[0, 7, 10], [5, 3.5, 7], [4.4, 2, 4.4]].map(v => new T.Vector3(...v)));
  let at = 0, last = 0, mx = 0, my = 0, sx = 0, sy = 0;
  draw = now => {
    at = now === true ? goal : at + (goal - at) * .04;
    sx += (mx - sx) * .05; sy += (my - sy) * .05;
    camera.position.copy(path.getPoint(at));
    camera.position.x += sx * 1.2; camera.position.y -= sy * .8;
    camera.lookAt(0, -2.6, 0); // aim below the core so it glows behind the title
    renderer.render(scene, camera);
  };
  const size = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); draw(still.matches);
  };
  addEventListener('resize', size);
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; } });
  const loop = t => {
    if (still.matches) { draw(true); return; }
    requestAnimationFrame(loop);
    if (t - last < 32) return; // about 30 frames a second is enough, and easier on the battery
    galaxy.rotation.y += Math.min(100, t - last) * .00004;
    last = t; draw(t);
  };
  still.addEventListener('change', () => { if (!still.matches) requestAnimationFrame(loop); });
  size(); requestAnimationFrame(loop);
} catch { canvas.hidden = true; } // no WebGL: the plain dark background stays
