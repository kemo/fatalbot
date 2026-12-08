// The bomb sites of a built level, ported from csbih-player src/shared/game/bomb.js (bombSites): the service loads
// only hull.js and nav.js of csbih-player, and bomb.js imports most of its game core.

// The side of the box that the game gives a bomb site of a point (info_bomb_target): bomb.js POINT_SITE.
const POINT_SITE = 256;

/** The bomb sites of the rules of a level: the brush boxes, else a box round each point. */
export function bombSites(rules) {
  if (rules.bombTargets?.length) return [...rules.bombTargets];
  return (rules.bombPoints ?? []).map((p) => ({ mins: [p[0] - POINT_SITE / 2, p[1] - POINT_SITE / 2, p[2] - 64], maxs: [p[0] + POINT_SITE / 2, p[1] + POINT_SITE / 2, p[2] + 64] }));
}
