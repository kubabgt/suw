import test from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE, MAP, RPM, LIMITS, TASKS, volume, cycle, lookup, baseMaps, bestTiming, dyno, problem } from '../js/silnik.js';

const at = (o, e = {}) => cycle({ ...ENGINE, ...e }, { rpm: 3500, map: 150, adv: 10, lambda: .88, ...o });
test('objętość zgadza się ze stopniem sprężania i pojemnością 2,0 l', () => {
  assert.ok(Math.abs(volume(ENGINE, 180) / volume(ENGINE, 0) - ENGINE.cr) < 1e-9);
  assert.ok(Math.abs((volume(ENGINE, 180) - volume(ENGINE, 0)) * 4e6 - 1984) < 2);
});
test('odczyt mapy jest dokładny w węzłach i liniowy między nimi', () => {
  const { ign } = baseMaps();
  assert.equal(lookup(ign, RPM[3], MAP[2]), ign[2][3]);
  assert.equal(lookup(ign, (RPM[3] + RPM[4]) / 2, MAP[2]), (ign[2][3] + ign[2][4]) / 2);
  assert.equal(lookup(ign, 99999, 999), ign[7][7]);
});
test('zapłon: najlepszy moment daje szczyt ciśnienia 10–20° za górnym martwym punktem', () => {
  for (const [rpm, map] of [[2000, 60], [3500, 100], [5500, 120]]) {
    const adv = bestTiming(ENGINE, { rpm, map, lambda: .95 }), c = cycle(ENGINE, { rpm, map, adv, lambda: .95 });
    assert.ok(c.pmaxAt >= 10 && c.pmaxAt <= 20, `${rpm}/${map}: ${c.pmaxAt}`);
  }
});
test('wcześniejszy zapłon: więcej stuków, wyższe ciśnienie, chłodniejsze spaliny', () => {
  const a = at({ adv: 4 }), b = at({ adv: 14 });
  assert.ok(b.knock > a.knock && b.pmax > a.pmax && b.egt < a.egt && b.torque > a.torque);
});
test('oktany, sprężanie i mieszanka działają we właściwą stronę', () => {
  assert.ok(at({}, { octane: 95 }).knock > at({}).knock && at({}, { octane: 102 }).knock < at({}).knock);
  assert.ok(at({}, { cr: 11.5 }).knock > at({}).knock);
  assert.ok(at({ lambda: .8 }).egt < at({ lambda: .95 }).egt && at({ lambda: .8 }).bsfc > at({ lambda: .95 }).bsfc);
});
test('wyniki są skończone w całym zakresie map', () => {
  for (const rpm of RPM) for (const map of MAP) for (const adv of [-10, 10, 50]) for (const lambda of [.65, 1, 1.4]) {
    const c = cycle(ENGINE, { rpm, map, adv, lambda });
    for (const k of ['torque', 'hp', 'egt', 'pmax', 'knock']) assert.ok(Number.isFinite(c[k]), `${k} ${rpm} ${map}`);
    assert.ok(c.p.every(x => x > 0));
  }
});
test('seria jest bezpieczna, ale zostawia zapas', () => {
  const r = dyno(ENGINE, baseMaps()), hp = Math.max(...r.map(p => p.hp));
  console.log('seria KM', hp.toFixed(0), 'Nm', Math.max(...r.map(p => p.torque)).toFixed(0));
  assert.deepEqual(r.filter(p => p.bad).map(p => `${p.rpm} ${p.bad} ${p.knock.toFixed(2)} ${p.egt.toFixed(0)}`), []);
  assert.ok(hp > 200 && hp < 250);
  for (const t of TASKS.slice(1)) assert.equal(t.ok(r, ENGINE, baseMaps()), false, t.name);
});
test('każde zadanie da się wykonać', () => {
  const tune = e => { // najlepsza bezpieczna wartość w każdym polu, z zapasem na interpolację
    const m = baseMaps();
    MAP.forEach((map, r) => RPM.forEach((rpm, c) => {
      let best = -1e9; m.ign[r][c] -= 5;
      for (let l = map > 90 ? .74 : 1; l <= (map > 90 ? .96 : 1.12); l += .04) for (let a = -8; a <= 40; a++) {
        const x = cycle(e, { rpm, map, adv: a, lambda: l });
        if (x.knock > (rpm < 2000 ? .6 : .78) || x.egt > LIMITS.egt - 8 || x.pmax > LIMITS.pmax - 3) continue;
        const v = map > 90 ? x.torque : -(x.bsfc ?? 9999); if (v > best) { best = v; m.ign[r][c] = a; m.lam[r][c] = l; }
      }
    }));
    return m;
  };
  for (const [i, e] of [[1, { boost: 185 }], [2, { octane: 95, boost: 190 }], [3, { boost: 215 }], [4, {}]]) {
    const eng = { ...ENGINE, ...e }, m = tune(eng), r = dyno(eng, m), hp = Math.max(...r.map(p => p.hp));
    const mid = r.filter(p => p.rpm >= 2500 && p.rpm <= 5000).map(p => p.torque);
    console.log(TASKS[i].name, 'KM', hp.toFixed(0), 'min Nm', Math.min(...mid).toFixed(0), 'bsfc', cycle(eng, { rpm: 2500, map: 60, adv: lookup(m.ign, 2500, 60), lambda: lookup(m.lam, 2500, 60) }).bsfc.toFixed(1), r.filter(p => p.bad).map(p => p.rpm + p.bad).join());
    assert.ok(TASKS[i].ok(r, eng, m), TASKS[i].name);
  }
});
