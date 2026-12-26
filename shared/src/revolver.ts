import { REVOLVER_CHAMBERS } from './constants.js';
import type { PublicRevolverState, RevolverState, Rng } from './types.js';

export function createRevolver(
  rng: Rng = Math.random,
  chambersTotal: number = REVOLVER_CHAMBERS
): RevolverState {
  const raw = rng();
  const pos = Math.floor(raw * chambersTotal);
  const bulletPosition = Math.max(0, Math.min(chambersTotal - 1, pos));
  return {
    bulletPosition,
    chambersFired: 0,
    chambersTotal,
    exploded: false
  };
}

export function pullTrigger(revolver: RevolverState): {
  revolver: RevolverState;
  fired: boolean;
} {
  if (revolver.exploded) {
    throw new Error('Khẩu súng này đã nổ trước đó.');
  }
  if (revolver.chambersFired >= revolver.chambersTotal) {
    throw new Error('Không còn ổ đạn để bóp cò.');
  }

  const fired = revolver.chambersFired === revolver.bulletPosition;
  return {
    revolver: {
      ...revolver,
      chambersFired: revolver.chambersFired + 1,
      exploded: fired
    },
    fired
  };
}

export function toPublicRevolver(revolver: RevolverState): PublicRevolverState {
  return {
    chambersFired: revolver.chambersFired,
    chambersTotal: revolver.chambersTotal,
    exploded: revolver.exploded
  };
}
