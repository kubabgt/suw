// Jeden cykl silnika benzynowego z doładowaniem, liczony co stopień obrotu wału.
// Kąt 0 to górny martwy punkt suwu pracy; cykl trwa od -360 do 360.
export const RPM = [1000, 1750, 2500, 3250, 4000, 4750, 5500, 6500];
export const MAP = [30, 60, 90, 120, 150, 180, 210, 240];
export const ENGINE = { bore: .0825, stroke: .0928, rod: .144, cyl: 4, cr: 9.8, octane: 98, boost: 170, tin: 315 };
const RAD = Math.PI / 180, R = 287, LHV = 43.4e6, AFR = 14.6;
export const IVC = -140, EVO = 135;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x, c, w) => 1 / (1 + Math.exp(-(x - c) / w));

export function volume(e, deg) {
  const r = e.stroke / 2, a = deg * RAD, area = Math.PI * e.bore ** 2 / 4, vd = area * e.stroke;
  const x = r * (1 - Math.cos(a)) + e.rod - Math.sqrt(e.rod ** 2 - (r * Math.sin(a)) ** 2);
  return vd / (e.cr - 1) + area * x;
}
// Najwyższe ciśnienie w dolocie, jakie turbina daje przy tych obrotach.
export const maxMap = (e, rpm) => 98 + (e.boost - 98) * smooth(rpm, 2050, 230) * (1 - .22 * smooth(rpm, 6000, 420));
export const fillFactor = rpm => .80 + .15 * Math.exp(-(((rpm - 4100) / 2300) ** 2));

export function lookup(table, rpm, map) {
  const at = (axis, v) => { v = clamp(v, axis[0], axis[axis.length - 1]); let i = 0; while (i < axis.length - 2 && v > axis[i + 1]) i++; return [i, (v - axis[i]) / (axis[i + 1] - axis[i])]; };
  const [c, u] = at(RPM, rpm), [r, v] = at(MAP, map);
  return (table[r][c] * (1 - u) + table[r][c + 1] * u) * (1 - v) + (table[r + 1][c] * (1 - u) + table[r + 1][c + 1] * u) * v;
}

export function cycle(e, { rpm, map, adv, lambda }) {
  const vd = Math.PI * e.bore ** 2 / 4 * e.stroke, pim = map * 1e3, dt = 1 / (6 * rpm);
  const mair = fillFactor(rpm) * pim * vd / (R * e.tin), mfuel = mair / (AFR * lambda), m = (mair + mfuel) * 1.04;
  // Bogata mieszanka nie dopala się do końca, a zbyt uboga gaśnie.
  const eta = .965 * Math.min(1, 1 - 1.02 * Math.max(0, 1 - lambda)) * (1 - .9 * smooth(lambda, 1.42, .05));
  const Q = mfuel * LHV * eta;
  // Najszybciej pali się mieszanka lekko bogata; gęsty ładunek też przyspiesza spalanie.
  const speed = (1 - 2.3 * (lambda - .88) ** 2) * clamp((map / 100) ** .22, .7, 1.25), sp = Math.max(.25, speed);
  const delay = (9 + rpm / 900) / sp, dur = (30 + rpm / 310) / sp, soc = -adv + delay * .85;
  const V0 = volume(e, IVC), p = new Float64Array(721), T = new Float64Array(721), burnt = new Float64Array(721);
  const pex = 105e3 + Math.max(0, map - 100) * 720 + (rpm / 6500) ** 2 * 12e3;
  let P = Math.max(pim * 1.04, 2e4), knock = 0, knockAt = null, W = 0, xb = 0, pmax = 0, pmaxAt = 0, mid = null;
  const Tivc = P * V0 / (m * R), Pivc = P;
  p[IVC + 360] = P;
  for (let a = IVC; a < EVO; a++) {
    const V = volume(e, a), V2 = volume(e, a + 1), t = P * V / (m * R);
    const g = clamp(1.392 - 6.2e-5 * t, 1.23, 1.38) - .012 * xb;
    const f = a + 1 > soc ? 1 - Math.exp(-6.9 * ((a + 1 - soc) / dur) ** 3) : 0, dq = Q * (f - xb);
    // Oddawanie ciepła do ścianek, uproszczony wzór Woschniego.
    const vp = 2 * e.stroke * rpm / 60, burnV = xb > 0 ? 3.2e-3 * vd * Tivc / (Pivc * V0) * Math.max(0, P - Pivc * (V0 / V) ** 1.33) : 0;
    const h = 3.26 * e.bore ** -.2 * (P / 1e3) ** .8 * t ** -.55 * (2.28 * vp + burnV) ** .8;
    const area = Math.PI * e.bore ** 2 / 2 + 4 * V / e.bore, loss = h * area * (t - 440) * dt;
    const dV = V2 - V, P2 = Math.max(2e4, (P * V + (g - 1) * (dq - loss) - (g - 1) / 2 * P * dV) / (V2 + (g - 1) / 2 * dV));
    W += (P + P2) / 2 * dV; xb = f; if (mid === null && xb >= .5) mid = a + 1;
    if (P2 > pmax) { pmax = P2; pmaxAt = a + 1; }
    // Spalanie stukowe: całka opóźnienia zapłonu w jeszcze niespalonym gazie (Douaud i Eyzat).
    if (a > -60 && xb < .93) {
      const Tu = (e.tin + 30 - 110 * Math.max(0, 1 - lambda)) * (P2 / Pivc) ** (.2535 - .022 * Math.exp(-rpm / 1500)), tau = 17.68 * (e.octane / 100) ** 3.402 * (P2 / 101325) ** -1.7 * Math.exp(3800 / Tu);
      knock += dt * 1e3 / tau;
      if (knock >= 1 && knockAt === null) knockAt = { at: a + 1, left: 1 - xb };
    }
    P = P2; p[a + 361] = P; T[a + 361] = P * V2 / (m * R); burnt[a + 361] = xb;
  }
  const Vevo = volume(e, EVO), Tevo = P * Vevo / (m * R), Pevo = P;
  for (let a = EVO; a <= 360; a++) { const k = clamp((a - EVO) / 45, 0, 1); p[a + 360] = a < 180 ? pex + (Pevo - pex) * (1 - k) ** 2 : a < 350 ? pex : pex + (pim - pex) * (a - 350) / 10; T[a + 360] = Tevo * (.95 - .15 * k); burnt[a + 360] = 1; }
  for (let a = -360; a < IVC; a++) { p[a + 360] = a < -345 ? pex + (pim - pex) * (a + 360) / 15 : a < -180 ? pim : pim + (Pivc - pim) * (a + 180) / 40; T[a + 360] = Tivc; }
  for (let a = EVO; a < 180; a++) W += p[a + 360] * (volume(e, a + 1) - volume(e, a));
  for (let a = -180; a < IVC; a++) W += p[a + 360] * (volume(e, a + 1) - volume(e, a));
  W += (pim - pex) * vd;
  const fmep = 45e3 + .0045 * pmax + rpm * 11.5 + (rpm / 1000) ** 2 * 1300, bmep = W / vd - fmep;
  const torque = bmep * vd * e.cyl / (4 * Math.PI), kw = torque * rpm * RAD * 6 / 1e3;
  const fuel = mfuel * e.cyl * rpm / 120 * 3.6e6; // g/h
  // Przy małym przepływie spaliny zdążą oddać ciepło w kanale, a nadmiar paliwa je chłodzi.
  const air = mair * e.cyl * rpm / 120 * 3600;
  const egt = 150 + (Tevo * (pex / Pevo) ** .19 - 423) * (1 - .5 * Math.exp(-air / 180)) - 330 * Math.max(0, 1 - lambda);
  return { p, T, burnt, torque, kw, hp: kw * 1.35962, pmax: pmax / 1e5, pmaxAt, mid, egt, knock, knockAt, soc, end: soc + dur, fuel, bsfc: kw > 1 ? fuel / kw : null, imep: W / vd / 1e5, air: mair * e.cyl * rpm / 120 * 1e3 };
}

// Zapłon dający najwyższy moment, bez patrzenia na stuki.
export function bestTiming(e, o) {
  let best = 0, tq = -1e9;
  for (let a = -6; a <= 55; a++) { const t = cycle(e, { ...o, adv: a }).torque; if (t > tq) { tq = t; best = a; } }
  return best;
}
export const LIMITS = { knock: 1, egt: 970, pmax: 118 };
export const problem = c => c.knock >= LIMITS.knock ? 'stuk' : c.egt > LIMITS.egt ? 'spaliny' : c.pmax > LIMITS.pmax ? 'ciśnienie' : null;

export function dyno(e, maps, from = 1500, to = 6500, stepRpm = 100) {
  const out = [];
  for (let rpm = from; rpm <= to; rpm += stepRpm) {
    const map = maxMap(e, rpm), adv = lookup(maps.ign, rpm, map), lambda = lookup(maps.lam, rpm, map), c = cycle(e, { rpm, map, adv, lambda });
    out.push({ rpm, map, adv, lambda, torque: c.torque, hp: c.hp, egt: c.egt, pmax: c.pmax, knock: c.knock, bad: problem(c) });
  }
  return out;
}

// Mapy startowe: bezpieczne, z zapasem do odnalezienia.
export function baseMaps() {
  const ign = MAP.map(m => RPM.map(r => Math.round(clamp(11.2 + r / 262 - Math.max(0, m - 45) * .15, -4, 38))));
  const lam = MAP.map(m => RPM.map(r => m <= 90 ? 1 : +(clamp(1 - (m - 90) * .0013 - Math.max(0, r - 4000) * 4e-5, .76, 1)).toFixed(2)));
  return { ign, lam };
}

// Zadania sprawdzane po przebiegu na hamowni albo w ustalonym punkcie pracy.
const clean = r => r.every(p => !p.bad), top = r => Math.max(...r.map(p => p.hp)), low = (r, a, b) => Math.min(...r.filter(p => p.rpm >= a && p.rpm <= b).map(p => p.torque));
export const TASKS = [
  { name: 'Sprawdź serię', text: 'Zrób pierwszy przebieg na hamowni.', ok: () => true },
  { name: 'Szeroki moment', text: 'Co najmniej 290 Nm od 2500 do 5000 obr./min, bez ostrzeżeń.', ok: r => clean(r) && low(r, 2500, 5000) >= 290 },
  { name: 'Zwykłe paliwo', text: 'Benzyna 95 i co najmniej 260 KM, bez ostrzeżeń.', ok: (r, e) => clean(r) && e.octane === 95 && top(r) >= 260 },
  { name: 'Dużo mocy', text: 'Benzyna 98 i co najmniej 290 KM, bez ostrzeżeń.', ok: (r, e) => clean(r) && e.octane === 98 && top(r) >= 290 },
  { name: 'Oszczędna jazda', text: 'Zużycie poniżej 253 g/kWh przy 2500 obr./min i 60 kPa, bez ostrzeżeń na hamowni.', ok: (r, e, maps) => {
    const c = cycle(e, { rpm: 2500, map: 60, adv: lookup(maps.ign, 2500, 60), lambda: lookup(maps.lam, 2500, 60) }); return clean(r) && c.bsfc < 253; } },
];
