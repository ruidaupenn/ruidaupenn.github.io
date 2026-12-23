// Play videos only while visible, and never for visitors who prefer reduced motion.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const player = new IntersectionObserver(entries => {
    for (const e of entries) e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause();
  }, { threshold: 0.4 });
  document.querySelectorAll('video').forEach(v => player.observe(v));
}

// Highlight the section being read in the side navigation.
const links = [...document.querySelectorAll('.side nav a')];
if (links.length) {
  const sections = links.map(a => document.querySelector(a.hash));
  const mark = () => {
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let current = 0;
    sections.forEach((s, i) => { if (s.getBoundingClientRect().top <= innerHeight * 0.35) current = i; });
    if (atEnd) current = sections.length - 1;
    links.forEach((a, i) => {
      a.classList.toggle('on', i === current);
      i === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    });
  };
  addEventListener('scroll', mark, { passive: true });
  addEventListener('resize', mark);
  mark();
}

// The arm on the workbench points at the section being read.
// Its gripper is a mass on a spring and damper; the slider sets the spring stiffness.
const cell = document.querySelector('.cell');
if (cell) {
  const svg = cell.querySelector('.arm');
  const slider = document.querySelector('#stiffness');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const HAND = 62, SHOULDER = 92, BASE = 58;
  svg.innerHTML = `
    <path class="cable" fill="none" stroke="#f28c1e" stroke-width="4" stroke-linecap="round"/>
    <g class="base"><path fill="#fff" d="M-23 0v-14q0-6 6-6h3L-12-92h24l2 72h3q6 0 6 6V0z"/><path fill="#cfdedd" d="M4-92h8l2 72h3q6 0 6 6V0H8z"/><path fill="#10282b" d="M-13-38h26v6h-26z"/></g>
    <g class="upper"></g><g class="fore"></g>
    <g class="hand"><path fill="#cfdedd" d="M0-11h20v22H0z"/><path fill="#fff" d="M16-25h16q5 0 5 5v40q0 5-5 5H16z"/><path fill="#cfdedd" d="M16 8h21v12q0 5-5 5H16z"/>
      <path fill="#10282b" d="M37-19h25v5H45v6h-8zM37 19h25v-5H45V8h-8z"/><circle class="grab" cx="30" r="34" fill="transparent"/></g>`;
  const part = n => svg.querySelector('.' + n);
  const link = (g, len, w) => {
    const r = w / 2;
    g.innerHTML = `<rect x="${-r}" y="${-r}" width="${len + w}" height="${w}" rx="${r}" fill="#fff"/>
      <path fill="#cfdedd" d="M0 ${r * 0.3}H${len}V${r}H0A${r} ${r} 0 0 1 ${-r * 0.95} ${r * 0.3}z"/>
      <circle r="${r * 0.58}" fill="#10282b"/><circle r="${r * 0.24}" fill="#7fc9c6"/>`;
  };

  let floor = 0, L1 = 1, L2 = 1, goal = { x: 0, y: 0 }, p = null, v = { x: 0, y: 0 };
  let hovered = null, pull = null, last = 0, frame = 0;

  const aim = () => {
    const a = hovered || links.find(l => l.classList.contains('on')) || links[0];
    const box = cell.getBoundingClientRect(), r = a.getBoundingClientRect();
    goal = { x: r.left - box.left - 5, y: r.top - box.top + r.height / 2 };
    if (!p || still.matches) { p = { ...goal }; v = { x: 0, y: 0 }; draw(); }
    wake();
  };
  const measure = () => {
    const box = cell.getBoundingClientRect(), top = links[0].getBoundingClientRect();
    floor = box.height;
    const dx = top.left - box.left - HAND - BASE, dy = floor - SHOULDER - (top.top - box.top + 24);
    const reach = Math.hypot(dx, dy) * 1.1;
    L1 = reach * 0.53; L2 = reach * 0.47;
    link(part('upper'), L1, 40);
    link(part('fore'), L2, 34);
    part('base').setAttribute('transform', `translate(${BASE} ${floor})`);
    p = null;
    aim();
  };
  // Two-link inverse kinematics, elbow up, with the hand kept level.
  const draw = () => {
    const sx = BASE, sy = floor - SHOULDER;
    let dx = p.x - HAND - sx, dy = p.y - sy, d = Math.hypot(dx, dy) || 1;
    const c = Math.min(Math.max(d, Math.abs(L1 - L2) + 12), L1 + L2 - 1);
    dx *= c / d; dy *= c / d; d = c;
    const q1 = Math.atan2(dy, dx) - Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
    const ex = sx + L1 * Math.cos(q1), ey = sy + L1 * Math.sin(q1);
    const wx = sx + dx, wy = sy + dy, q2 = Math.atan2(wy - ey, wx - ex), deg = 180 / Math.PI;
    part('upper').setAttribute('transform', `translate(${sx} ${sy}) rotate(${q1 * deg})`);
    part('fore').setAttribute('transform', `translate(${ex} ${ey}) rotate(${q2 * deg})`);
    part('hand').setAttribute('transform', `translate(${wx} ${wy})`);
    part('cable').setAttribute('d', `M${sx - 14} ${floor - 26}C${sx - 58} ${sy - 30} ${ex - 50} ${ey - 52} ${ex + 6} ${ey - 30}S${wx + 10} ${wy - 62} ${wx + 24} ${wy - 22}`);
  };
  const step = now => {
    let t = Math.min((now - last) / 1000, 0.05); last = now;
    const K = 25 * Math.pow(24, slider.value / 100), D = 2 * 0.45 * Math.sqrt(K);
    for (; t > 0; t -= 0.004) {
      const h = Math.min(t, 0.004);
      for (const k of ['x', 'y']) {
        const force = K * (goal[k] - p[k]) - D * v[k] + (pull ? 120 * (pull[k] - p[k]) - 14 * v[k] : 0);
        v[k] += force * h; p[k] += v[k] * h;
      }
    }
    draw();
    const moving = Math.hypot(v.x, v.y) > 0.5 || Math.hypot(goal.x - p.x, goal.y - p.y) > 0.3;
    frame = pull || moving ? requestAnimationFrame(step) : 0;
  };
  const wake = () => { if (!frame && !still.matches) { last = performance.now(); frame = requestAnimationFrame(step); } };

  links.forEach(a => {
    const on = () => { hovered = a; aim(); }, off = () => { hovered = null; aim(); };
    a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') on(); });
    a.addEventListener('pointerleave', off);
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) on(); });
    a.addEventListener('blur', off);
    new MutationObserver(aim).observe(a, { attributes: true, attributeFilter: ['class'] });
  });
  const grab = part('grab');
  let offset = { x: 0, y: 0 };
  const at = e => { const b = cell.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  grab.addEventListener('pointerdown', e => {
    if (still.matches) return;
    const m = at(e); offset = { x: p.x - m.x, y: p.y - m.y };
    grab.setPointerCapture(e.pointerId); pull = { ...p }; wake(); e.preventDefault();
  });
  grab.addEventListener('pointermove', e => { if (pull) { const m = at(e); pull = { x: m.x + offset.x, y: m.y + offset.y }; } });
  for (const n of ['pointerup', 'pointercancel']) grab.addEventListener(n, () => { pull = null; wake(); });
  new ResizeObserver(measure).observe(cell);
}
