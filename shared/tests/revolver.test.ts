import { describe, expect, it } from 'vitest';
import { createRevolver, pullTrigger, toPublicRevolver } from '../src/index.js';

describe('revolver', () => {
  it('places the single bullet within 0..5', () => {
    for (const val of [0, 0.16, 0.5, 0.999]) {
      const rev = createRevolver(() => val);
      expect(rev.bulletPosition).toBeGreaterThanOrEqual(0);
      expect(rev.bulletPosition).toBeLessThanOrEqual(5);
      expect(rev.chambersFired).toBe(0);
      expect(rev.chambersTotal).toBe(6);
      expect(rev.exploded).toBe(false);
    }
  });

  it('fires on the exact bulletPosition without re-spinning', () => {
    // floor(0.5 * 6) === 3 -> safe on pulls 1,2,3 (indices 0,1,2), fires on pull 4 (index 3)
    let rev = createRevolver(() => 0.5);
    expect(rev.bulletPosition).toBe(3);

    for (let i = 0; i < 3; i += 1) {
      const res = pullTrigger(rev);
      expect(res.fired).toBe(false);
      rev = res.revolver;
      expect(rev.chambersFired).toBe(i + 1);
      expect(rev.exploded).toBe(false);
    }

    const boom = pullTrigger(rev);
    expect(boom.fired).toBe(true);
    expect(boom.revolver.chambersFired).toBe(4);
    expect(boom.revolver.exploded).toBe(true);

    expect(() => pullTrigger(boom.revolver)).toThrow();
  });

  it('is guaranteed to fire on or before the 6th pull', () => {
    let rev = createRevolver(() => 0.999);
    expect(rev.bulletPosition).toBe(5);
    let firedAt = -1;
    for (let pull = 1; pull <= 6; pull += 1) {
      const res = pullTrigger(rev);
      rev = res.revolver;
      if (res.fired) {
        firedAt = pull;
        break;
      }
    }
    expect(firedAt).toBe(6);
  });

  it('strips bulletPosition from public view', () => {
    const rev = createRevolver(() => 0.5);
    const pub = toPublicRevolver(rev);
    expect(pub).toEqual({
      chambersFired: 0,
      chambersTotal: 6,
      exploded: false
    });
    expect('bulletPosition' in pub).toBe(false);
  });
});
