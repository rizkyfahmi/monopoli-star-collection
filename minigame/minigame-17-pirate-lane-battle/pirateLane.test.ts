import { getRpsOutcome, resolveUnitEngagement } from './combat';
import { PirateLaneEngine } from './engine';
import type { PlayerId, UnitEntity, UnitType } from './types';
import { createZoneGraph, getValidTargetZones, getZoneById, recalculateZoneControl } from './zones';

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function makeUnit(
  id: number,
  owner: PlayerId,
  type: UnitType,
  strength: number,
  zoneId = 'center',
): UnitEntity {
  return {
    id,
    owner,
    type,
    strength,
    x: 800,
    y: 470,
    currentZoneId: zoneId,
    targetZoneId: zoneId,
    pathQueue: [zoneId],
    vx: 0,
    vy: 0,
    hitFlash: 0,
  };
}

export function runPirateLaneUnitTests(): { passed: number; names: string[] } {
  const names: string[] = [];
  const test = (name: string, fn: () => void) => {
    fn();
    names.push(name);
  };

  // 1. All 6 cross-type RPS pairings
  test('RPS all 6 cross-type pairings remove loser immediately', () => {
    const pairings: [UnitType, UnitType, 'a' | 'b'][] = [
      ['infantry', 'cavalry', 'a'],
      ['cavalry', 'infantry', 'b'],
      ['cavalry', 'archer', 'a'],
      ['archer', 'cavalry', 'b'],
      ['archer', 'infantry', 'a'],
      ['infantry', 'archer', 'b'],
    ];
    for (const [typeA, typeB, expected] of pairings) {
      assert(getRpsOutcome(typeA, typeB) === expected, `Expected ${typeA} vs ${typeB} = ${expected}`);
      const a = makeUnit(1, 'p1', typeA, 2);
      const b = makeUnit(2, 'p2', typeB, 2);
      const out = resolveUnitEngagement(a, b);
      assert(out === expected, `Engagement outcome mismatch for ${typeA} vs ${typeB}`);
      if (expected === 'a') {
        assert(a.strength === 2 && b.strength === 0, `Loser ${typeB} should be removed`);
      } else {
        assert(b.strength === 2 && a.strength === 0, `Loser ${typeA} should be removed`);
      }
    }
  });

  // 2. Same-type mutual reduction (equal & unequal strength)
  test('Same-type combat performs mutual strength reduction', () => {
    const eqA = makeUnit(1, 'p1', 'infantry', 2);
    const eqB = makeUnit(2, 'p2', 'infantry', 2);
    assert(resolveUnitEngagement(eqA, eqB) === 'tie', 'Equal infantry should tie');
    assert(eqA.strength === 0 && eqB.strength === 0, 'Both equal-strength units removed');

    const strong = makeUnit(3, 'p1', 'cavalry', 3);
    const weak = makeUnit(4, 'p3', 'cavalry', 1);
    resolveUnitEngagement(strong, weak);
    assert(strong.strength === 2 && weak.strength === 0, 'Mutual reduction should leave 2 vs 0');
  });

  // 3. Zone control & tie preservation
  test('Zone control awards strict majority and preserves owner on ties', () => {
    const zones = createZoneGraph();
    const mid = getZoneById(zones, 'mid-tl')!;
    assert(mid.owner === null, 'Middle zone starts neutral');

    recalculateZoneControl(zones, [
      makeUnit(1, 'p1', 'infantry', 2, 'mid-tl'),
      makeUnit(2, 'p2', 'infantry', 1, 'mid-tl'),
    ]);
    assert(mid.owner === 'p1', 'P1 should capture mid-tl');

    recalculateZoneControl(zones, [
      makeUnit(1, 'p1', 'infantry', 2, 'mid-tl'),
      makeUnit(2, 'p2', 'infantry', 2, 'mid-tl'),
    ]);
    assert(mid.owner === 'p1', 'Tie must keep current owner P1');

    recalculateZoneControl(zones, [
      makeUnit(1, 'p1', 'infantry', 2, 'mid-tl'),
      makeUnit(2, 'p2', 'infantry', 3, 'mid-tl'),
    ]);
    assert(mid.owner === 'p2', 'P2 should capture mid-tl with strict majority');
  });

  // 4. Valid target adjacency rule
  test('Players can only dispatch to owned or adjacent zones', () => {
    const zones = createZoneGraph();
    const validP1 = getValidTargetZones(zones, 'p1').map((z) => z.id);
    assert(validP1.includes('mid-tl'), 'P1 can target adjacent mid-tl');
    assert(!validP1.includes('center'), 'P1 cannot target center before owning a middle zone');
    assert(!validP1.includes('fort-p4'), 'P1 cannot target distant fort-p4');
  });

  // 5. No center passive bonus & pad cooldown
  test('Center owner does not get automatic +1 troop/sec bonus and pad enforces 2s cooldown', () => {
    const engine = new PirateLaneEngine(4, { roundBannerSeconds: 0, laneRecruitPerSecond: 0 });
    engine.state.phase = 'PLAYING';
    const center = getZoneById(engine.state.zones, 'center')!;
    center.owner = 'p1';
    const startReserve = engine.state.players.p1.reserve;

    for (let i = 0; i < 20; i += 1) engine.step(0.05);
    assert(
      engine.state.players.p1.reserve === startReserve && engine.state.units.length === 0,
      'Center owner should not receive automatic troops; units only spawn when dispatched by user',
    );

    const ok1 = engine.dispatchTroops('p1', 'infantry', 'mid-tl');
    const ok2 = engine.dispatchTroops('p1', 'cavalry', 'mid-tl');
    assert(ok1 && !ok2, 'Second dispatch during 2s cooldown must be blocked');
  });

  // 6. Last survivor wins automatically even with fewer territories than dead players
  test('Last survivor automatically wins match immediately even with fewer territories', () => {
    const engine = new PirateLaneEngine(3, { roundBannerSeconds: 0, fortressMaxHp: 20 });
    engine.state.phase = 'PLAYING';

    // Give P2 and P3 lots of zones, give P1 only 1 zone
    for (const z of engine.state.zones) {
      if (z.id === 'fort-p1') z.owner = 'p1';
      else if (z.id === 'fort-p3') z.owner = 'p3';
      else z.owner = 'p2';
    }
    // P3 already dead
    engine.state.players.p3.fortressHp = 0;
    engine.state.players.p3.fortressAlive = false;

    // P1 destroys P2's fortress -> P1 is last survivor and must win MATCH_END immediately!
    const fortP2 = getZoneById(engine.state.zones, 'fort-p2')!;
    const attacker = makeUnit(91, 'p1', 'infantry', 2, 'fort-p2');
    attacker.x = fortP2.cx;
    attacker.y = fortP2.cy;
    engine.state.units.push(attacker);

    engine.step(0.05);
    const ui = engine.getUiState();
    assert(ui.phase === 'MATCH_END', 'Game should end immediately when 1 player remains alive');
    assert(ui.matchWinnerId === 'p1', 'Sole survivor P1 must win despite having fewer zones');
    assert(ui.winReason === 'last-survivor', 'Win reason must be last-survivor');
  });

  // 7. Dead player with most territories is NOT counted at time-up
  test('Dead player with most territories is ignored when timer expires', () => {
    const engine = new PirateLaneEngine(3, { roundBannerSeconds: 0 });
    engine.state.phase = 'PLAYING';

    // P1 owns 10 zones, P2 owns 4 zones, P3 owns 3 zones — BUT P1 is dead!
    let p1Count = 0;
    for (const z of engine.state.zones) {
      if (z.id === 'fort-p2' || z.id === 'outer-top-r' || z.id === 'outer-right-t' || z.id === 'mid-tr') {
        z.owner = 'p2';
      } else if (z.id === 'fort-p3' || z.id === 'outer-left-b' || z.id === 'outer-bot-l') {
        z.owner = 'p3';
      } else {
        z.owner = 'p1';
        p1Count += 1;
      }
    }
    assert(p1Count > 4, 'Setup check: P1 owns most zones on board');
    engine.state.players.p1.fortressHp = 0;
    engine.state.players.p1.fortressAlive = false;
    engine.state.roundTimeLeft = 0.01;

    engine.step(0.05);
    const ui = engine.getUiState();
    assert(ui.phase === 'MATCH_END', 'Match should end directly at time-up without extra rounds');
    assert(ui.matchWinnerId === 'p2', 'P2 (4 zones, alive) must win over dead P1 and P3 (3 zones)');
    assert(ui.winReason === 'most-zones', 'Win reason must be most-zones');
  });

  // 8. Tie on territories at time-up adds 1 tie-breaker round with only tied surviving players
  test('Territory tie at time-up triggers 1 tie-breaker round for tied survivors only', () => {
    const engine = new PirateLaneEngine(4, {
      roundBannerSeconds: 0,
      tieBreakerBannerSeconds: 0.05,
    });
    engine.state.phase = 'PLAYING';

    // P1 and P4 tie with 4 zones each; P2 and P3 have 3 zones each
    getZoneById(engine.state.zones, 'mid-tl')!.owner = 'p1';
    getZoneById(engine.state.zones, 'mid-br')!.owner = 'p4';
    engine.state.roundTimeLeft = 0.01;

    engine.step(0.05);
    assert(
      engine.getUiState().phase === 'TIE_BREAKER_BANNER',
      'Tie at time-up must enter TIE_BREAKER_BANNER',
    );
    assert(
      engine.getUiState().tieBreakerPlayers.join(',') === 'p1,p4',
      'Only tied players P1 and P4 should enter tie-breaker',
    );

    // Advance past tie-breaker banner -> starts tie-breaker round with ONLY P1 & P4 active
    engine.step(0.06);
    engine.step(0.01);
    const ui = engine.getUiState();
    assert(ui.isTieBreaker, 'isTieBreaker flag must be true');
    assert(ui.players.p1.active && ui.players.p4.active, 'Tied players P1 and P4 must be active');
    assert(!ui.players.p2.active && !ui.players.p3.active, 'Non-tied P2 and P3 must be inactive');
  });

  // 9. Units crossing through the middle/center move in a direct straight line without turning
  test('Units moving across middle/center travel in a straight line without turning', () => {
    const engine = new PirateLaneEngine(4, { roundBannerSeconds: 0 });
    engine.state.phase = 'PLAYING';
    // Give P4 mid-br so P4 can target center directly from fort-p4 across the middle
    getZoneById(engine.state.zones, 'mid-br')!.owner = 'p4';

    const dispatched = engine.dispatchTroops('p4', 'cavalry', 'center');
    assert(dispatched, 'P4 should dispatch cavalry to center');

    const unit = engine.state.units[0];
    engine.step(0.05);
    const initialHeading = Math.atan2(unit.vy, unit.vx);

    for (let i = 0; i < 40; i += 1) {
      engine.step(0.05);
      if (Math.hypot(unit.vx, unit.vy) > 1) {
        const headingNow = Math.atan2(unit.vy, unit.vx);
        assert(
          Math.abs(headingNow - initialHeading) < 1e-6,
          'Unit heading must remain completely straight without turning',
        );
      }
    }
  });

  return { passed: names.length, names };
}
