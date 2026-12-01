'use strict';
// TrackSight project page. No dependencies.
(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = v => Math.max(0, Math.min(1, v));
  const smooth = v => { const t = clamp(v); return t * t * (3 - 2 * t); };

  // ---- clips play while they are on screen
  const clips = document.querySelectorAll('.clip video');
  if ('IntersectionObserver' in window) {
    const vo = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting && e.intersectionRatio >= 0.45 && !reduced.matches) e.target.play().catch(() => {});
        else e.target.pause();
      }
    }, { threshold: [0, 0.45] });
    clips.forEach(v => vo.observe(v));
  }
  if (reduced.matches) clips.forEach(v => { v.controls = true; });

  // ---- a section whose pictures follow the scroll position.  sets: [{prefix, canvas}] drawn together; paint(k) for the rest
  function scrub(section, n, sets, slider, extra) {
    const imgs = sets.map(() => new Array(n)); let frame = -1, want = 0, ticking = false;
    const ok = im => im && im.complete && im.naturalWidth;
    function nearest(arr, k) { for (let d = 0; d < n; d++) { if (ok(arr[k - d])) return arr[k - d]; if (ok(arr[k + d])) return arr[k + d]; } return null; }
    function paint(k) {
      sets.forEach((s, i) => { const im = nearest(imgs[i], k); if (im) s.ctx.drawImage(im, 0, 0, s.ctx.canvas.width, s.ctx.canvas.height); });
      if (slider) slider.value = String(k);
      frame = k; if (extra) extra(k, section);
    }
    function load(k) {
      if (imgs[0][k]) return;
      sets.forEach((s, i) => { const im = new Image(); im.onload = () => { if (Math.abs(k - want) <= 1) paint(want); }; im.src = s.prefix + String(k).padStart(3, '0') + '.jpg'; imgs[i][k] = im; });
    }
    function onScroll() {
      if (ticking || reduced.matches) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const r = section.getBoundingClientRect(), span = r.height - window.innerHeight;
        if (span <= 0) return;
        want = Math.round(clamp((clamp(-r.top / span) - 0.06) / 0.80) * (n - 1));    // the first and the last picture hold for a moment
        if (want !== frame) paint(want);
      });
    }
    if (slider) slider.addEventListener('input', () => { want = +slider.value; paint(want); });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => paint(Math.max(0, frame)));
    const kick = () => { for (let k = 0; k < n; k += 4) load(k); setTimeout(() => { for (let k = 0; k < n; k++) load(k); }, 300); };
    load(0);
    if ('IntersectionObserver' in window) { const so = new IntersectionObserver(es => { if (es[0].isIntersecting) { kick(); so.disconnect(); } }, { rootMargin: '150% 0px' }); so.observe(section); } else kick();
    paint(0); onScroll();
    function swap(prefixes) {           // other pictures for the same steps (the attention overlays)
      sets.forEach((st, i) => { st.prefix = prefixes[i]; imgs[i] = new Array(n); });
      const at = Math.max(0, frame); load(at); for (let k = 0; k < n; k++) load(k);
    }
    return { repaint: () => paint(Math.max(0, frame)), swap };
  }

  // ---- exploded view: 60 rendered frames, numbers appear when the finger is fully open
  const ex = document.querySelector('.explode');
  if (ex) {
    // 72 rendered frames: every part apart at the start, the assembled finger at the end
    scrub(ex, 72, [{ prefix: 'assets/explode/f_', ctx: document.getElementById('cv-x').getContext('2d') }], document.getElementById('slider-x'));
  }

  // ---- the policy figure: the parts are shown one after the other while the figure is on screen
  const flow = document.getElementById('flow');
  if (flow) {
    const steps = [...flow.querySelectorAll('#steps li')], dots = document.getElementById('dots'), sh = {}; let cur = -1, timer = 0, seen = false;
    flow.querySelectorAll('.shade').forEach(e => { sh[e.dataset.side] = e; });
    function show(i) {
      cur = (i + steps.length) % steps.length; const [x0, y0, x1, y1] = steps[cur].dataset.box.split(',').map(Number), pc = v => (v * 100) + '%';
      Object.assign(sh.top.style, { left: '0', top: '0', width: '100%', height: pc(y0) });
      Object.assign(sh.bottom.style, { left: '0', top: pc(y1), width: '100%', height: pc(1 - y1) });
      Object.assign(sh.left.style, { left: '0', top: pc(y0), width: pc(x0), height: pc(y1 - y0) });
      Object.assign(sh.right.style, { left: pc(x1), top: pc(y0), width: pc(1 - x1), height: pc(y1 - y0) });
      steps.forEach((li, k) => li.classList.toggle('on', k === cur)); [...dots.children].forEach((b, k) => b.classList.toggle('on', k === cur));
    }
    const play = () => { clearInterval(timer); if (!reduced.matches) timer = setInterval(() => show(cur + 1), 3200); };
    steps.forEach((li, k) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Step ' + (k + 1)); b.addEventListener('click', () => { show(k); play(); }); dots.appendChild(b); });
    show(reduced.matches ? steps.length - 1 : 0);
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (es[0].isIntersecting) { if (!seen) { seen = true; show(0); } play(); } else clearInterval(timer); }, { threshold: 0.35 }).observe(flow);
  }

  // ---- from sight to touch: two synchronised cameras and the measured position of the track
  const sw = document.getElementById('switch');
  if (sw) {
    const N = 81, PITCH_MM = 13, PADS = 18, CLEAR = 9;
    const strip = document.getElementById('strip'), cam = sw.querySelector('.track-cam'), mmLabel = document.getElementById('mm');
    const phases = [...document.querySelectorAll('#phases li')]; let travel = new Array(N).fill(0), pitch = 0;
    for (let r = 0; r < 3; r++) for (let i = 0; i < PADS; i++) { const p = document.createElement('i'); p.className = i < CLEAR ? 'c' : 'f'; strip.appendChild(p); }
    function layoutTrack() {
      const w = strip.parentElement.clientWidth, shown = 14, gap = 3, pad = (w - (shown - 1) * gap) / shown;
      strip.querySelectorAll('i').forEach(p => { p.style.width = pad + 'px'; }); pitch = pad + gap;
      cam.style.left = (6 * pitch - 3) + 'px'; cam.style.width = (4 * pitch + 3) + 'px';      // the camera looks at four pads
    }
    layoutTrack(); window.addEventListener('resize', layoutTrack);
    const s = scrub(sw, N, [{ prefix: 'assets/frames/a_', ctx: document.getElementById('cv-a').getContext('2d') }, { prefix: 'assets/frames/b_', ctx: document.getElementById('cv-b').getContext('2d') }], document.getElementById('slider'), k => {
      const mm = travel[k] || 0;
      // at 0 mm the camera holds the last four clear pads of one turn of the loop
      strip.style.transform = 'translate3d(' + (-((CLEAR - 4 - 6 + PADS) * pitch + mm / PITCH_MM * pitch)) + 'px,0,0)';
      mmLabel.textContent = Math.round(mm) + ' mm';
      let on = 0; phases.forEach((li, i) => { if (k >= +li.dataset.from) on = i; });
      phases.forEach((li, i) => li.classList.toggle('on', i === on));
    });
    fetch('assets/frames/meta.json').then(r => r.json()).then(m => { travel = m.mm; s.repaint(); }).catch(() => {});
    const attn = document.getElementById('attn'), caps = sw.querySelectorAll('.view figcaption');
    if (attn) attn.addEventListener('change', () => {
      s.swap(attn.checked ? ['assets/frames/c_', 'assets/frames/d_'] : ['assets/frames/a_', 'assets/frames/b_']);
      caps[0].textContent = attn.checked ? 'External camera, attention of its head' : 'External camera';
      caps[1].textContent = attn.checked ? 'In-finger camera, attention of the head of the current mode' : 'In-finger camera';
    });
  }
})();
