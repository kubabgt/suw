import { RPM, MAP, ENGINE, LIMITS, TASKS, IVC, EVO, cycle, lookup, baseMaps, maxMap, dyno, problem } from './silnik.js';

const $ = s => document.querySelector(s), RAD = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pl = (x, d = 0) => x.toLocaleString('pl', { minimumFractionDigits: d, maximumFractionDigits: d });
const store = { get() { try { return JSON.parse(localStorage.getItem('suw')); } catch { return null; } }, set(v) { try { localStorage.setItem('suw', JSON.stringify(v)); } catch { /* tryb prywatny */ } } };
const okMap = m => Array.isArray(m) && m.length === 8 && m.every(r => r.length === 8 && r.every(Number.isFinite));
const S = { e: { ...ENGINE }, maps: baseMaps(), rpm: 3000, map: 120, done: [] };
const saved = store.get();
if (saved && okMap(saved.maps?.ign) && okMap(saved.maps?.lam)) Object.assign(S, saved, { e: { ...ENGINE, ...saved.e } });
const TABLES = {
  ign: { step: 1, min: -10, max: 50, dec: 0, unit: 'stopnie przed GMP', name: 'Zapłon', color: v => heat((v + 4) / 40) },
  lam: { step: .01, min: .65, max: 1.4, dec: 2, unit: 'lambda', name: 'Mieszanka', color: v => heat((v - .74) / .36) },
};
// Od zimnego błękitu do ciepłej pomarańczy; tekst na polach jest zawsze ciemny.
function heat(t) { t = clamp(t, 0, 1); const a = [[159, 203, 232], [214, 232, 214], [250, 226, 150], [247, 168, 104]], k = Math.min(2, Math.floor(t * 3)), f = t * 3 - k; return `rgb(${a[k].map((x, i) => Math.round(x + (a[k + 1][i] - x) * f)).join()})`; }

let tab = 'ign', sel = { r0: 3, c0: 3, r1: 3, c1: 3 }, undo = [], cur, theta = -30, playing = true, entry = '', runs = [], pulling = false;

// ---------- mapa: komórki powstają raz, potem zmienia się tylko ich treść ----------
const grid = $('#grid'), cells = [];
grid.innerHTML = `<div class="corner">kPa</div>${RPM.map(r => `<div class="ax">${r}</div>`).join('')}`;
for (let r = 7; r >= 0; r--) {
  grid.insertAdjacentHTML('beforeend', `<div class="ax row">${MAP[r]}</div>`); cells[r] = [];
  for (let c = 0; c < 8; c++) { const b = document.createElement('div'); b.className = 'cell'; b.dataset.r = r; b.dataset.c = c; b.setAttribute('role', 'gridcell'); grid.append(b); cells[r][c] = b; }
}
grid.insertAdjacentHTML('beforeend', '<div id="dot" aria-hidden="true"></div>');
const inSel = (r, c) => r >= Math.min(sel.r0, sel.r1) && r <= Math.max(sel.r0, sel.r1) && c >= Math.min(sel.c0, sel.c1) && c <= Math.max(sel.c0, sel.c1);
function paintMap() {
  const T = TABLES[tab], m = S.maps[tab];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const e = cells[r][c], on = inSel(r, c), t = entry && on ? entry : pl(m[r][c], T.dec);
    if (e.textContent !== t) e.textContent = t;
    e.style.background = T.color(m[r][c]); e.classList.toggle('sel', on); e.setAttribute('aria-selected', on);
    e.setAttribute('aria-label', `${RPM[c]} obrotów, ${MAP[r]} kPa: ${t}`);
  }
  $('#undo').disabled = !undo.length;
}
function placeDot() {
  const f = (ax, v) => { v = clamp(v, ax[0], ax[7]); let i = 0; while (i < 6 && v > ax[i + 1]) i++; return i + (v - ax[i]) / (ax[i + 1] - ax[i]); };
  const a = cells[0][0], b = cells[7][7], x = a.offsetLeft + a.offsetWidth / 2, y = a.offsetTop + a.offsetHeight / 2;
  const X = x + (b.offsetLeft - a.offsetLeft) * f(RPM, S.rpm) / 7, Y = y + (b.offsetTop - a.offsetTop) * f(MAP, S.map) / 7;
  $('#dot').style.transform = `translate(${X}px,${Y}px)`;
}
function edit(fn) {
  const T = TABLES[tab], before = structuredClone(S.maps);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (inSel(r, c)) S.maps[tab][r][c] = +clamp(fn(S.maps[tab][r][c]), T.min, T.max).toFixed(T.dec);
  undo.push(before); if (undo.length > 100) undo.shift(); entry = ''; update();
}
function select(r, c, extend) { sel = extend ? { ...sel, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c }; entry = ''; paintMap(); }
let dragging = false;
const cellAt = ev => document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.cell');
grid.addEventListener('pointerdown', ev => { const e = ev.target.closest('.cell'); if (!e) return; dragging = true; select(+e.dataset.r, +e.dataset.c, ev.shiftKey); });
addEventListener('pointermove', ev => { const e = dragging && cellAt(ev); if (e) select(+e.dataset.r, +e.dataset.c, true); });
addEventListener('pointerup', () => dragging = false); addEventListener('pointercancel', () => dragging = false);
grid.addEventListener('keydown', ev => {
  const mv = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key], T = TABLES[tab];
  if (ev.ctrlKey || ev.metaKey) return;
  if (mv) select(clamp(sel.r1 + mv[0], 0, 7), clamp(sel.c1 + mv[1], 0, 7), ev.shiftKey);
  else if (ev.key === '+' || ev.key === '=') edit(v => v + T.step);
  else if (ev.key === '-' && (entry || tab === 'lam' || !ev.shiftKey)) edit(v => v - T.step);
  else if (/^[0-9.,]$/.test(ev.key) && entry.length < 5) { entry += ev.key.replace('.', ','); paintMap(); }
  else if (ev.key === 'Backspace' && entry) { entry = entry.slice(0, -1); paintMap(); }
  else if (ev.key === 'Enter' && entry) { const v = parseFloat(entry.replace(',', '.')); entry = ''; if (Number.isFinite(v)) edit(() => v); }
  else if (ev.key === 'Escape') { entry = ''; paintMap(); } else return;
  ev.preventDefault();
});
$('#plus').onclick = () => edit(v => v + TABLES[tab].step); $('#minus').onclick = () => edit(v => v - TABLES[tab].step);
$('#undo').onclick = () => { if (undo.length) { S.maps = undo.pop(); update(); } };
$('#all').onclick = () => { sel = { r0: 0, c0: 0, r1: 7, c1: 7 }; paintMap(); };
$('#goto').onclick = () => { const n = (ax, v) => ax.reduce((b, x, i) => Math.abs(x - v) < Math.abs(ax[b] - v) ? i : b, 0); select(n(MAP, S.map), n(RPM, S.rpm)); };
$('#base').onclick = () => { undo.push(structuredClone(S.maps)); S.maps = baseMaps(); update(); };
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; entry = ''; document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#unit').textContent = TABLES[tab].unit; paintMap(); });
addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && undo.length && !ev.target.matches('input[type=number]')) { ev.preventDefault(); $('#undo').click(); } });

// ---------- wykresy ----------
const line = (pts, X, Y) => pts.map(([x, y], i) => (i ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(y).toFixed(1)).join('');
const PT = { X: a => 44 + (a + 180) / 360 * 446, Y: p => 206 - p / 130 * 190 };
function drawPressure() {
  const pts = []; for (let a = -180; a <= 180; a += 1) pts.push([a, cur.p[a + 360] / 1e5]);
  const { X, Y } = PT; let g = '';
  for (let p = 0; p <= 120; p += 40) g += `<path d="M44 ${Y(p)}H490" class="gr"/><text x="38" y="${Y(p) + 5}" text-anchor="end">${p}</text>`;
  for (const a of [-180, -90, 0, 90, 180]) g += `<path d="M${X(a)} 16V206" class="gr"/><text x="${X(a)}" y="224" text-anchor="${a === 180 ? 'end' : 'middle'}">${a === 0 ? 'GMP' : a}</text>`;
  g += `<path d="M44 ${Y(LIMITS.pmax)}H490" class="lim"/>`;
  g += `<rect x="${X(cur.soc)}" y="16" width="${Math.max(0, X(Math.min(cur.end, 175)) - X(cur.soc))}" height="190" class="burn"/>`;
  g += `<path d="${line(pts, X, Y)}" class="p"/>`;
  g += `<path d="M${X(-cur.adv)} 206v-40" class="spark"/><text x="${X(-cur.adv) - 5}" y="199" text-anchor="end" class="b">iskra</text>`;
  if (cur.knockAt) g += `<path d="M${X(cur.knockAt.at)} ${Y(cur.p[cur.knockAt.at + 360] / 1e5)}l5 -16l4 9l5 -16l4 12l5 -12" class="kn"/><text x="${X(cur.knockAt.at) + 30}" y="${Math.max(30, Y(cur.p[cur.knockAt.at + 360] / 1e5) - 12)}" class="kt">stuk</text>`;
  $('#pt').innerHTML = g + '<circle id="ptd" r="5"/>';
}
function drawTiming() {
  const o = { rpm: S.rpm, map: S.map, lambda: cur.lambda }, pts = []; let kl = null, max = 1;
  for (let a = -10; a <= 45; a += 1) { const c = cycle(S.e, { ...o, adv: a }); pts.push([a, c.torque]); max = Math.max(max, c.torque); if (kl === null && problem(c) && problem(c) !== 'spaliny') kl = a; }
  const X = a => 44 + (a + 10) / 55 * 446, Y = t => 206 - Math.max(0, t) / (max * 1.12) * 190, best = pts.reduce((b, p) => p[1] > b[1] ? p : b);
  let g = ''; for (const a of [-10, 0, 10, 20, 30, 40]) g += `<path d="M${X(a)} 16V206" class="gr"/><text x="${X(a)}" y="224" text-anchor="middle">${a}°</text>`;
  if (kl !== null) g += `<rect x="${X(kl)}" y="16" width="${490 - X(kl)}" height="190" class="bad"/><text x="484" y="198" text-anchor="end" class="kt">stuki lub za wysokie ciśnienie</text>`;
  g += `<path d="${line(pts, X, Y)}" class="p"/><path d="M${X(best[0])} ${Y(best[1])}V206" class="spark"/><text x="${X(best[0]) + 6}" y="${Y(best[1]) - 5}" class="b">najwięcej: ${pl(best[1])} Nm</text>`;
  g += `<circle cx="${X(clamp(cur.adv, -10, 45))}" cy="${Y(cur.torque)}" r="6" class="now"/>`;
  $('#tm').innerHTML = g;
}
function drawDyno() {
  const X = r => 46 + (r - 1500) / 5000 * 624, Y = v => 286 - v / 400 * 262; let g = '';
  for (let v = 0; v <= 400; v += 100) g += `<path d="M46 ${Y(v)}H670" class="gr"/><text x="40" y="${Y(v) + 5}" text-anchor="end">${v}</text>`;
  for (let r = 1500; r <= 6500; r += 1000) g += `<path d="M${X(r)} 24V286" class="gr"/><text x="${X(r)}" y="306" text-anchor="middle">${r}</text>`;
  runs.slice(-2).forEach((r, i, a) => {
    const old = a.length === 2 && i === 0; if (!r.length) return;
    if (!old) for (const p of r) if (p.bad) g += `<rect x="${X(p.rpm) - 6.4}" y="24" width="12.9" height="262" class="bad"/>`;
    g += `<path d="${line(r.map(p => [p.rpm, p.torque]), X, Y)}" class="nm${old ? ' old' : ''}"/><path d="${line(r.map(p => [p.rpm, p.hp]), X, Y)}" class="hp${old ? ' old' : ''}"/>`;
    if (!old) { const l = r[r.length - 1]; g += `<text x="${Math.min(X(l.rpm) + 6, 678)}" y="${Y(l.torque) + 5}" class="tnm">Nm</text><text x="${Math.min(X(l.rpm) + 6, 678)}" y="${Y(l.hp) + (Math.abs(l.hp - l.torque) < 18 ? -12 : 5)}" class="thp">KM</text>`; }
  });
  if (!runs.length) g += '<text x="366" y="150" text-anchor="middle" class="b">Uruchom przebieg, żeby zobaczyć moment i moc</text>';
  $('#dy').innerHTML = g;
}

// ---------- cylinder ----------
const lift = (a, from, to) => { a = ((a - from) % 720 + 720) % 720; const d = to - from; return a < d ? Math.sin(Math.PI * a / d) ** 2 : 0; };
function gasColor(t) { const k = [[350, [118, 168, 204]], [700, [170, 178, 176]], [1300, [232, 190, 110]], [2000, [245, 140, 50]], [2700, [255, 226, 150]]]; t = clamp(t, 350, 2700); let i = 0; while (i < 3 && t > k[i + 1][0]) i++; const f = (t - k[i][0]) / (k[i + 1][0] - k[i][0]); return `rgb(${k[i][1].map((x, j) => Math.round(x + (k[i + 1][1][j] - x) * f)).join()})`; }
const el = Object.fromEntries(['piston', 'rod', 'crank', 'gas', 'gasclip', 'flame', 'vin', 'vex', 'plug', 'inflow', 'outflow', 'boom'].map(k => [k, $('#' + k)]));
const NAMES = [[-360, 'Ssanie'], [-180, 'Sprężanie'], [0, 'Praca'], [180, 'Wydech']];
function drawEngine() {
  const a = Math.round(theta), r = 52, L = 162, cx = 130, cy = 352, s = Math.sin(theta * RAD), co = Math.cos(theta * RAD);
  const pin = cy - r * co - Math.sqrt(L * L - r * r * s * s), top = pin - 30, head = cy - r - L - 30 - 2 * r / (S.e.cr - 1);
  el.piston.setAttribute('transform', `translate(0 ${pin})`);
  el.rod.setAttribute('d', `M${cx} ${pin}L${cx + r * s} ${cy - r * co}`); el.crank.setAttribute('transform', `rotate(${theta} ${cx} ${cy})`);
  $('#head').setAttribute('transform', `translate(0 ${head})`);
  for (const g of [el.gas, el.gasclip]) { g.setAttribute('y', head); g.setAttribute('height', Math.max(0, top - head)); } el.gas.setAttribute('fill', gasColor(cur.T[a + 360] || 350));
  const x = a > IVC && a < EVO ? cur.burnt[a + 360] : 0;
  el.flame.setAttribute('r', x > 0 && x < .999 ? 8 + 70 * x ** .5 : 0); el.flame.setAttribute('cy', head); el.flame.style.opacity = 1 - x * .6;
  const li = lift(theta, -375, IVC), le = lift(theta, EVO, 372);
  el.vin.setAttribute('transform', `translate(0 ${li * 15})`); el.vex.setAttribute('transform', `translate(0 ${le * 15})`);
  el.inflow.style.opacity = li; el.outflow.style.opacity = le;
  const sp = theta + cur.adv; el.plug.style.opacity = sp >= 0 && sp < 9 ? 1 : 0;
  const k = cur.knockAt, kn = k && theta >= k.at && theta < k.at + 22; el.boom.style.opacity = kn ? 1 : 0; el.boom.setAttribute('transform', `translate(0 ${head})`);
  const n = NAMES.reduce((b, x) => theta >= x[0] ? x : b)[1];
  if ($('#strokeName').textContent !== n) $('#strokeName').textContent = n;
  const deg = Math.round(theta);
  $('#deg').textContent = `${Math.abs(deg)}° ${deg < 0 ? 'przed' : 'za'} GMP`;
  if (document.activeElement !== $('#angle') || playing) $('#angle').value = deg;
  const d = $('#ptd'), inside = a >= -180 && a <= 180; d.style.opacity = inside ? 1 : 0;
  if (inside) { d.setAttribute('cx', PT.X(a)); d.setAttribute('cy', PT.Y(cur.p[a + 360] / 1e5)); }
}
let prev = 0;
function frame(t) { const dt = Math.min(60, t - prev); prev = t; if (playing) { theta += dt * (theta > -45 && theta < 75 ? .045 : .16) * (S.rpm / 3000) ** .5; if (theta >= 360) theta -= 720; drawEngine(); } requestAnimationFrame(frame); }
$('#play').onclick = () => { playing = !playing; $('#play').textContent = playing ? 'Zatrzymaj' : 'Kręć'; };
$('#angle').oninput = e => { playing = false; $('#play').textContent = 'Kręć'; theta = +e.target.value; drawEngine(); };

// ---------- punkt pracy ----------
let later = 0;
function update() {
  S.map = Math.min(S.map, Math.round(maxMap(S.e, S.rpm)));
  const adv = lookup(S.maps.ign, S.rpm, S.map), lambda = lookup(S.maps.lam, S.rpm, S.map);
  cur = { ...cycle(S.e, { rpm: S.rpm, map: S.map, adv, lambda }), adv, lambda };
  const set = (k, t, bad) => { const e = $('#o-' + k); e.textContent = t; e.parentElement.classList.toggle('over', !!bad); };
  set('nm', pl(cur.torque)); set('hp', pl(cur.hp)); set('adv', pl(adv, 1)); set('lam', pl(lambda, 2));
  set('egt', pl(cur.egt), cur.egt > LIMITS.egt); set('pmax', pl(cur.pmax), cur.pmax > LIMITS.pmax);
  set('knock', cur.knock > 1.99 ? '>200' : pl(cur.knock * 100), cur.knock >= 1); set('bsfc', cur.bsfc && cur.bsfc < 2000 ? pl(cur.bsfc) : '–');
  $('#knockbar').style.width = clamp(cur.knock * 100, 0, 100) + '%';
  $('#rpm').value = S.rpm; $('#v-rpm').textContent = S.rpm; $('#map').max = Math.round(maxMap(S.e, S.rpm)); $('#map').value = S.map; $('#v-map').textContent = S.map + ' kPa';
  $('#boost').value = S.e.boost; $('#v-boost').textContent = pl((S.e.boost - 100) / 100, 2) + ' bar'; $('#cr').value = S.e.cr; $('#v-cr').textContent = pl(S.e.cr, 1) + ':1';
  document.querySelectorAll('[data-oct]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.oct === S.e.octane));
  drawPressure(); paintMap(); placeDot(); drawEngine(); tone();
  cancelAnimationFrame(later); later = requestAnimationFrame(drawTiming);
  store.set({ e: S.e, maps: S.maps, rpm: S.rpm, map: S.map, done: S.done });
}
$('#rpm').oninput = e => { const full = S.map >= Math.round(maxMap(S.e, S.rpm)) - 1; S.rpm = +e.target.value; if (full) S.map = Math.round(maxMap(S.e, S.rpm)); update(); };
$('#map').oninput = e => { S.map = +e.target.value; update(); };
$('#boost').oninput = e => { S.e.boost = +e.target.value; update(); }; $('#cr').oninput = e => { S.e.cr = +e.target.value; update(); };
document.querySelectorAll('[data-oct]').forEach(b => b.onclick = () => { S.e.octane = +b.dataset.oct; update(); });

// ---------- hamownia i zadania ----------
$('#tasks').innerHTML = TASKS.map((t, i) => `<li data-i="${i}"><b>${t.name}</b> ${t.text}</li>`).join('');
const drawTasks = () => document.querySelectorAll('#tasks li').forEach((e, i) => e.classList.toggle('done', S.done.includes(i)));
$('#pull').onclick = async () => {
  if (pulling) return;
  pulling = true; $('#pull').disabled = true;
  const res = dyno(S.e, S.maps), keep = { rpm: S.rpm, map: S.map }, live = [], e = { ...S.e }, maps = structuredClone(S.maps);
  runs.push(live); if (runs.length > 2) runs.shift();
  $('#verdict').textContent = 'Pomiar trwa…';
  const quick = matchMedia('(prefers-reduced-motion:reduce)').matches;
  for (const p of res) { live.push(p); if (!quick) { S.rpm = p.rpm; S.map = Math.round(p.map); update(); drawDyno(); await new Promise(r => setTimeout(r, 45)); } }
  Object.assign(S, keep); update(); drawDyno();
  const hp = res.reduce((b, p) => p.hp > b.hp ? p : b), nm = res.reduce((b, p) => p.torque > b.torque ? p : b), bad = [...new Set(res.map(p => p.bad).filter(Boolean))];
  const where = k => { const a = res.filter(p => p.bad === k).map(p => p.rpm); return a[0] === a[a.length - 1] ? `przy ${a[0]}` : `od ${a[0]} do ${a[a.length - 1]}`; };
  const WHY = { stuk: 'spalanie stukowe', spaliny: 'za gorące spaliny', 'ciśnienie': 'za wysokie ciśnienie' };
  const fresh = TASKS.map((t, i) => !S.done.includes(i) && t.ok(res, e, maps) ? i : -1).filter(i => i >= 0); S.done.push(...fresh);
  $('#verdict').textContent = `${pl(hp.hp)} KM przy ${hp.rpm} i ${pl(nm.torque)} Nm przy ${nm.rpm} obr./min. ` + (bad.length ? 'Ostrzeżenia: ' + bad.map(k => `${WHY[k]} ${where(k)}`).join(', ') + '.' : 'Bez ostrzeżeń.') + (fresh.length ? ` Zaliczone: ${fresh.map(i => TASKS[i].name).join(', ')}.` : '');
  drawTasks(); store.set({ e: S.e, maps: S.maps, rpm: S.rpm, map: S.map, done: S.done });
  pulling = false; $('#pull').disabled = false;
};

// ---------- dźwięk ----------
let au = null;
function tone() { if (!au || !au.on) return; const t = au.c.currentTime; au.src.playbackRate.setTargetAtTime(S.rpm / 1000, t, .04); au.f.frequency.setTargetAtTime(500 + S.map * 13, t, .05); au.g.gain.setTargetAtTime(.10 + S.map / 900, t, .05); }
$('#sound').onclick = () => {
  if (!au) {
    const c = new AudioContext(), n = Math.round(c.sampleRate * .12), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    // Cztery wydechy na dwa obroty; każdy trochę inny, stąd charakterystyczne burczenie.
    for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) { const t = i / c.sampleRate, j = (Math.round(k * n / 4) + i) % n; d[j] += [1, .82, .93, .76][k] * Math.exp(-t * 95) * (Math.sin(t * 2 * Math.PI * 88) + .5 * Math.sin(t * 2 * Math.PI * 171 + k) + .25 * (Math.random() * 2 - 1)); }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = b; src.loop = true; f.type = 'lowpass'; g.gain.value = 0;
    src.connect(f).connect(g).connect(c.destination); src.start(); au = { c, src, f, g, on: false };
  }
  au.on = !au.on; au.c.resume(); if (!au.on) au.g.gain.setTargetAtTime(0, au.c.currentTime, .05); tone();
  $('#sound').textContent = au.on ? 'Wycisz' : 'Dźwięk'; $('#sound').setAttribute('aria-pressed', au.on);
};
addEventListener('resize', placeDot); document.fonts?.ready.then(placeDot);
update(); drawTasks(); drawDyno(); requestAnimationFrame(frame);
