// A measure of a peek from positions alone. The arena and the demo player call it at 10 Hz.
// Hold the other player's place fixed. Their own move out of cover must not count as our peek.
const eye = (p) => [p.body.origin[0], p.body.origin[1], p.body.origin[2] + p.body.eye];
const range = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const WINDOW = 0.6;
const AGAIN = 1.5;

/** Count one opening per player in AGAIN seconds. Follow the same line for a return and a second look. */
export function samplePeek(w, m, p, world, clear) {
  const now = world.time;
  const here = eye(p);
  const last = w.eye;
  w.eye = here;
  const peek = w.peek;
  if (peek && now - peek.at <= AGAIN) {
    if (peek.again || Math.abs(here[2] - peek.from[2]) > 8) return;
    if (peek.back) {
      if (range(here, peek.back) >= 6 && clear(here, peek.to)) {
        peek.again = true;
        m.peekAgain++;
      }
    } else if (now - peek.at <= WINDOW + 1e-6 && range(here, peek.from) >= 6 && !clear(here, peek.to)) {
      // Only a step back across the opening counts. A run past a gap can also close the line.
      const back = (here[0] - peek.from[0]) * peek.dx + (here[1] - peek.from[1]) * peek.dy;
      if (back < 0) {
        peek.back = here;
        m.peekBack++;
      }
    }
    return;
  }
  if (!last || Math.abs(last[2] - here[2]) > 8 || range(last, here) < 6 || range(last, here) > 40) return;
  const dx = here[0] - last[0];
  const dy = here[1] - last[1];
  const yaw = p.yaw * Math.PI / 180;
  for (const q of world.players.values()) {
    if (!q.alive || q.team === p.team || (q.team !== 'T' && q.team !== 'CT')) continue;
    const to = eye(q);
    const d = range(here, to);
    if (d < 200 || d > 1500) continue;
    // A player that moves with their back to the opening does not look round the corner.
    const ahead = Math.cos(yaw) * (to[0] - here[0]) + Math.sin(yaw) * (to[1] - here[1]);
    if (ahead < d * Math.cos(Math.PI / 4) || !clear(here, to) || clear(last, to)) continue;
    m.peeks++;
    if (Math.abs(dx * Math.sin(yaw) - dy * Math.cos(yaw)) > 6) m.peekSide++;
    w.peek = { at: now, from: here, to, dx, dy };
    break;
  }
}
