'use strict';
// TrackSight project page. No dependencies.
(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = v => Math.max(0, Math.min(1, v));
  const smooth = v => { const t = clamp(v); return t * t * (3 - 2 * t); };
  const pinned = () => !reduced.matches && window.innerHeight > 620;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const VER = '?v=8';                                    // new pictures under old names: keeps browsers from mixing them with cached ones

  // ---- every picture of a sequence is loaded once and shared by the parts of the page that show it
  const store = {};
  const pic = (prefix, k) => {
    const key = prefix + k;
    if (!store[key]) { const im = new Image(); im.decoding = 'async'; im.src = prefix + String(k).padStart(3, '0') + '.jpg' + VER; store[key] = im; }
    return store[key];
  };
  const ok = im => im && im.complete && im.naturalWidth > 0;
  const onScreen = (el, fn, margin) => {
    if (!('IntersectionObserver' in window)) { fn(true); return; }
    new IntersectionObserver(es => fn(es[0].isIntersecting), { rootMargin: margin || '0px' }).observe(el);
  };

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

  // ---- a section whose pictures follow the scroll position.  sets: [{prefix, ctx}] drawn together.
  // The first picture is held until `hold0` of the way and the last one from `hold1` on.
  // With `glide` the pictures between the one shown and the one wanted are played, one per display frame, instead of jumping.
  function scrub(section, n, sets, slider, extra, hold0, hold1, glide) {
    hold0 = hold0 == null ? 0.06 : hold0; hold1 = hold1 == null ? 0.86 : hold1;
    let frame = -1, want = 0, ticking = false, prog = 0, gliding = false;
    function nearest(prefix, k) { for (let d = 0; d < n; d++) { if (k - d >= 0 && ok(store[prefix + (k - d)])) return store[prefix + (k - d)]; if (k + d < n && ok(store[prefix + (k + d)])) return store[prefix + (k + d)]; } return null; }
    function paint(k) {
      sets.forEach(s => { const im = nearest(s.prefix, k); if (im) s.ctx.drawImage(im, 0, 0, s.ctx.canvas.width, s.ctx.canvas.height); });
      if (slider) slider.value = String(k);
      frame = k; if (extra) extra(k, prog);
    }
    const ready = k => { sets.forEach(s => { const im = store[s.prefix + k]; if (ok(im) && im.decode && !im._d) { im._d = 1; im.decode().catch(() => {}); } }); };   // decoded ahead of its turn, off the drawing path
    function glideStep() {
      if (frame === want || !pinned()) { gliding = false; if (frame !== want) paint(want); return; }
      const d = want - frame, s = Math.sign(d) * Math.max(1, Math.ceil(Math.abs(d) / 5));
      paint(frame + s); for (let a = 1; a <= 3; a++) { const k = frame + a * Math.sign(d); if (k >= 0 && k < n) ready(k); }
      requestAnimationFrame(glideStep);
    }
    function load(k) { sets.forEach(s => { const im = pic(s.prefix, k); if (!ok(im) && !im._w) { im._w = 1; im.addEventListener('load', () => { if (Math.abs(k - want) <= 1) paint(want); }); } }); }
    function onScroll() {
      if (ticking || !pinned()) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const r = section.getBoundingClientRect(), span = r.height - window.innerHeight;
        if (span <= 0) return;
        prog = clamp(-r.top / span); want = Math.round(clamp((prog - hold0) / (hold1 - hold0)) * (n - 1));
        if (want === frame || (glide && frame >= 0)) { if (extra) extra(frame, prog); if (want !== frame && !gliding) { gliding = true; requestAnimationFrame(glideStep); } }
        else paint(want);
      });
    }
    if (slider) slider.addEventListener('input', () => { want = +slider.value; prog = hold0 + (hold1 - hold0) * want / (n - 1); paint(want); });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => paint(Math.max(0, frame)));
    const kick = () => { for (let k = 0; k < n; k += 4) load(k); setTimeout(() => { for (let k = 0; k < n; k++) load(k); }, 300); };
    load(0);
    let kicked = false; onScreen(section, v => { if (v && !kicked) { kicked = true; kick(); } }, '150% 0px');
    paint(0); onScroll();
    return { repaint: () => paint(Math.max(0, frame)), swap(prefixes) { sets.forEach((s, i) => { s.prefix = prefixes[i]; }); for (let k = 0; k < n; k++) load(k); paint(Math.max(0, frame)); } };
  }

  // ---- exploded view: 84 rendered frames, from all parts apart (with their names) to the assembled finger
  const ex = document.querySelector('.explode');
  if (ex) {
    const svg = document.getElementById('xlabels');
    // name, anchor on the part, where the name stands (picture of 1200 x 840), text anchor
    const L = [['Side plate', 190, 138, 60, 62, 'start'], ['Tactile pads', 300, 520, 96, 742, 'start'], ['Vision pads', 530, 105, 640, 52, 'start'],
               ['Motor', 760, 200, 836, 150, 'start'], ['Sprocket', 930, 385, 968, 262, 'start'], ['Bearing', 1133, 490, 1100, 330, 'start'],
               ['Frame', 790, 600, 800, 772, 'start'], ['In-finger camera', 656, 604, 500, 800, 'end']];
    for (const [name, ax, ay, tx, ty, anc] of L) {
      const ln = document.createElementNS(SVGNS, 'line'), c = document.createElementNS(SVGNS, 'circle'), t = document.createElementNS(SVGNS, 'text');
      const below = ty > ay; ln.setAttribute('x1', ax); ln.setAttribute('y1', ay); ln.setAttribute('x2', tx + (anc === 'end' ? -4 : 4)); ln.setAttribute('y2', below ? ty - 26 : ty + 10);
      c.setAttribute('cx', ax); c.setAttribute('cy', ay); c.setAttribute('r', 6);
      t.setAttribute('x', tx); t.setAttribute('y', ty); t.setAttribute('text-anchor', anc); t.textContent = name;
      svg.append(ln, c, t);
    }
    scrub(ex, 84, [{ prefix: 'assets/explode/f_', ctx: document.getElementById('cv-x').getContext('2d') }], document.getElementById('slider-x'),
      (k, p) => { svg.style.opacity = pinned() ? String(1 - smooth((p - 0.17) / 0.07)) : (k === 0 ? '1' : '0'); }, 0.24, 0.90, true);
  }

  // ---- the pads: the object comes down, the rays run, and the camera image is the recording of that moment
  const pads = document.getElementById('pads');
  if (pads) {
    const figs = [...pads.querySelectorAll('.optics')].map(svg => {
      const tactile = svg.dataset.kind === 'tactile';
      // the camera image is painted on a canvas that lies over the drawing: two neighbouring pictures of the recording are blended, so it neither jumps nor flashes
      const img = svg.querySelector('.live'), vb = svg.viewBox.baseVal, box = document.createElement('div'), cv = document.createElement('canvas');
      box.className = 'optics-box'; svg.parentNode.insertBefore(box, svg); box.appendChild(svg); box.appendChild(cv);
      const g = n => parseFloat(img.getAttribute(n)); cv.width = 372; cv.height = 279; cv.style.opacity = '0';
      cv.style.left = (100 * g('x') / vb.width) + '%'; cv.style.top = (100 * g('y') / vb.height) + '%'; cv.style.width = (100 * g('width') / vb.width) + '%'; cv.style.height = (100 * g('height') / vb.height) + '%';
      return { svg, tactile, obj: svg.querySelector('.obj'), film: svg.querySelector('.film'), cv, ctx: cv.getContext('2d'), flowv: svg.querySelector('.flow'),
               f0: tactile ? 34 : 6, f1: tactile ? 62 : 26, oy: tactile ? 58 : 14, last: -1 };
    });
    let run = false, raf = 0;
    function draw(now) {
      const u = (now / 6000) % 1, go = smooth(u / 0.56), back = smooth((u - 0.76) / 0.24);            // down, hold, back the same way
      for (const f of figs) {
        const x = f.f0 + (f.f1 - f.f0) * clamp(go - back), k = Math.min(f.f1 - 1, Math.floor(x)), a = x - k, q = Math.round(x * 12);
        if (q !== f.last) {
          const i0 = pic('assets/frames/b_', k), i1 = pic('assets/frames/b_', k + 1);
          if (ok(i0) && ok(i1)) { f.ctx.globalAlpha = 1; f.ctx.drawImage(i0, 0, 0, 372, 279); f.ctx.globalAlpha = a; f.ctx.drawImage(i1, 0, 0, 372, 279); f.cv.style.opacity = '1'; f.last = q; }
        }
        if (f.tactile) {
          const d = go - back, lift = (1 - d) * -26, press = smooth((d - 0.72) / 0.28) * 7, y = f.oy + 118;
          f.obj.setAttribute('transform', 'translate(0,' + (lift + press).toFixed(2) + ')');
          f.film.setAttribute('d', 'M188,' + y + ' H238 C246,' + y + ' 246,' + (y + press).toFixed(2) + ' 256,' + (y + press).toFixed(2) + ' H364 C374,' + (y + press).toFixed(2) + ' 374,' + y + ' 382,' + y + ' H432');
          f.flowv.style.opacity = String(0.25 + 0.75 * smooth((d - 0.6) / 0.3));
        } else f.obj.setAttribute('transform', 'translate(0,' + ((1 - (go - back)) * -14).toFixed(2) + ')');
      }
      if (run) raf = requestAnimationFrame(draw);
    }
    for (let k = 6; k <= 62; k++) pic('assets/frames/b_', k);
    onScreen(pads, v => {
      run = v && !reduced.matches; figs.forEach(f => f.svg.classList.toggle('idle', !run));
      cancelAnimationFrame(raf); if (run) raf = requestAnimationFrame(draw);
    }, '10% 0px');
    if (reduced.matches) { const f = figs.find(x => x.tactile); if (f) f.film.setAttribute('d', 'M188,176 H238 C246,176 246,183 256,183 H364 C374,183 374,176 382,176 H432'); }
  }

  // ---- from sight to touch: two synchronised cameras and the measured position of the track
  const sw = document.getElementById('switch');
  let travel = new Array(116).fill(0);
  if (sw) {
    const N = 116, PITCH_MM = 13, PADS = 18, CLEAR = 9;
    const strip = document.getElementById('strip'), cam = sw.querySelector('.track-cam'), mmLabel = document.getElementById('mm');
    const phases = [...document.querySelectorAll('#phases li')]; let pitch = 0;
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
    }, 0.05, 0.90);
    fetch('assets/frames/meta.json' + VER).then(r => r.json()).then(m => { travel = m.mm; s.repaint(); }).catch(() => {});
    const attn = document.getElementById('attn'), caps = sw.querySelectorAll('.view figcaption');
    if (attn) attn.addEventListener('change', () => {
      s.swap(attn.checked ? ['assets/frames/c_', 'assets/frames/d_'] : ['assets/frames/a_', 'assets/frames/b_']);
      caps[0].textContent = attn.checked ? 'External camera, attention of its head' : 'External camera';
      caps[1].textContent = attn.checked ? 'In-finger camera, attention of the current head' : 'In-finger camera';
    });
  }

  // ---- the policy: the view moves through the figure, part by part; the image tiles show the recording, the arrows of the part run
  const tour = document.getElementById('policy'), box = document.getElementById('tour');
  if (tour && box) {
    const W = 1432, H = 622, camEl = document.getElementById('tour-cam'), steps = [...tour.querySelectorAll('#steps li')], dots = document.getElementById('dots');
    const layers = [...camEl.querySelectorAll('.ly')], arrows = [...camEl.querySelectorAll('.tour-flow polyline')];
    const order = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'], bS = document.getElementById('badge-s'), bG = document.getElementById('badge-g');
    let cur = -1;
    function show(i) {
      if (i === cur) return; cur = i;
      const li = steps[i], st = li.dataset.s, all = st === 'all' || !pinned(), at = order.indexOf(st);
      let [x, y, w, h] = li.dataset.box.split(',').map(Number);
      if (!pinned()) { x = 0; y = 0; w = W; h = H; }
      const bw = box.clientWidth, u = bw / W, Wu = W, Hu = box.clientHeight / u;                     // the box in units of the figure
      const s = Math.min(Wu / w, Hu / h, 2.6), fit = (size, view, c) => size * s <= view ? (view - size * s) / 2 : Math.min(0, Math.max(view - size * s, view / 2 - c * s));
      camEl.style.transform = 'translate(' + (fit(W, Wu, x + w / 2) * u).toFixed(2) + 'px,' + (fit(H, Hu, y + h / 2) * u).toFixed(2) + 'px) scale(' + s.toFixed(4) + ')';
      layers.forEach(l => { const k = order.indexOf(l.dataset.s); l.classList.toggle('dim', !all && k >= 0 && k < at); l.classList.toggle('off', !all && k > at); });
      arrows.forEach(a => a.classList.toggle('on', !all && a.dataset.s === st && !reduced.matches));
      steps.forEach((e, k) => e.classList.toggle('on', k === i)); [...dots.children].forEach((b, k) => b.classList.toggle('on', k === i));
    }
    function place() {
      if (!pinned()) { show(steps.length - 1); return; }
      const r = tour.getBoundingClientRect(), span = r.height - window.innerHeight; if (span <= 0) return;
      show(Math.min(steps.length - 1, Math.floor(clamp((-r.top / span - 0.03) / 0.94) * steps.length)));
    }
    steps.forEach((li, k) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Step ' + (k + 1));
      b.addEventListener('click', () => { const r = tour.getBoundingClientRect(), span = r.height - window.innerHeight; window.scrollTo({ top: window.scrollY + r.top + span * (0.03 + 0.94 * (k + 0.5) / steps.length), behavior: reduced.matches ? 'auto' : 'smooth' }); });
      dots.appendChild(b);
    });
    let ticking = false;
    window.addEventListener('scroll', () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { ticking = false; place(); }); }, { passive: true });
    window.addEventListener('resize', () => { cur = -1; place(); });
    place();
    // live tiles: the recording runs at 10 pictures a second; each tile shows the part of it that is its kind of image
    const tiles = {}; camEl.querySelectorAll('canvas.live').forEach(c => { tiles[c.dataset.tile] = c.getContext('2d'); });
    const cover = (ctx, im) => { const cw = ctx.canvas.width, ch = ctx.canvas.height, s = Math.max(cw / im.naturalWidth, ch / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s; ctx.drawImage(im, (cw - w) / 2, (ch - h) / 2, w, h); };
    const tri = (t, a, b) => { const n = b - a, m = t % (2 * n); return a + (m < n ? m : 2 * n - m); };     // back and forth between a and b
    let live = false, timer = 0, t = 0;
    function tick() {
      const k = t % 116, put = (name, prefix, i) => { const im = pic(prefix, i); if (ok(im) && tiles[name]) cover(tiles[name], im); };
      put('top_ext', 'assets/frames/a_', k); put('pol_ext', 'assets/frames/a_', k); put('pol_fin', 'assets/frames/b_', k);
      put('top_see', 'assets/frames/b_', tri(t, 6, 26)); put('top_touch', 'assets/frames/b_', tri(t, 40, 92));
      const touch = (travel[k] || 0) > 46; if (bS && bG) { bS.hidden = touch; bG.hidden = !touch; }
      t++;
    }
    onScreen(tour, v => {
      live = v && !reduced.matches; clearInterval(timer);
      if (live) { for (let k = 0; k < 116; k++) { pic('assets/frames/a_', k); pic('assets/frames/b_', k); } timer = setInterval(tick, 100); }
    }, '20% 0px');
  }
})();
