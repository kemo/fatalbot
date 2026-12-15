import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samplePeek } from '../hosts/csbih/peeks.js';

// The edge of a wall halfway between the two players hides a line that crosses it below y = 0.
function corner() {
  const p = { team: 'T', alive: true, yaw: 0, body: { origin: [0, -10, 36], eye: 17 } };
  const q = { team: 'CT', alive: true, body: { origin: [600, 0, 36], eye: 17 } };
  const world = { players: [p, q], time: 0 };
  const w = {};
  const m = { peeks: 0, peekSide: 0, peekBack: 0, peekAgain: 0 };
  const at = (time, y, enemy = 0) => {
    world.time = time;
    p.body.origin[1] = y;
    q.body.origin[1] = enemy;
    samplePeek(w, m, p, world, (a, b) => a[1] + b[1] >= 0);
  };
  at(0, -10);
  return { p, m, at };
}

test('one side step out of cover, back, then out again along the original line', () => {
  const { at, m } = corner();
  at(0.1, 10);
  at(0.2, 10, -40);
  assert.equal(m.peekBack, 0, 'the other player moved');
  at(0.3, -10, 40);
  at(0.4, -10, 40);
  at(0.5, 10, -40);
  at(0.6, -10);
  at(0.7, 10);
  assert.deepEqual(m, { peeks: 1, peekSide: 1, peekBack: 1, peekAgain: 1 });
});

test('a line that opens from the move of the other player or behind the view is no peek', () => {
  const { at, m, p } = corner();
  at(0.1, -9, 40);
  at(0.2, 10, 40);
  at(0.3, -10);
  p.yaw = 180;
  at(0.4, 10);
  assert.equal(m.peeks, 0);
});

test('a late return is outside the window and a second opening can count on its own', () => {
  const { at, m } = corner();
  at(0.1, 10);
  at(0.8, -10);
  at(1.7, 10);
  assert.deepEqual(m, { peeks: 2, peekSide: 2, peekBack: 0, peekAgain: 0 });
});
