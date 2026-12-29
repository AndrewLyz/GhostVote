import { describe, expect, it } from 'vitest';
import {
  applyBubbleShockwave,
  buildOvertakeRaceTimeline,
  computeBaseDiameter,
  computeBubbleTargetScale,
  interpolateRaceCounts,
  stepBubblePhysics,
  type BubbleBody,
} from './bubblePhysics';

describe('computeBubbleTargetScale & smooth interpolation', () => {
  it('grows leaders and shrinks trailing bubbles smoothly based on relative vote gap', () => {
    const trailing = computeBubbleTargetScale({
      votes: 2,
      liveMax: 20,
      liveMin: 2,
      isFinalChampion: false,
      compact: false,
    });
    const middle = computeBubbleTargetScale({
      votes: 11,
      liveMax: 20,
      liveMin: 2,
      isFinalChampion: false,
      compact: false,
    });
    const leader = computeBubbleTargetScale({
      votes: 20,
      liveMax: 20,
      liveMin: 2,
      isFinalChampion: false,
      compact: false,
    });
    const champ = computeBubbleTargetScale({
      votes: 20,
      liveMax: 20,
      liveMin: 2,
      isFinalChampion: true,
      compact: false,
    });

    expect(trailing).toBeLessThan(middle);
    expect(middle).toBeLessThan(leader);
    expect(champ).toBeGreaterThan(leader);
  });

  it('interpolates vote counts smoothly between timeline keyframes', () => {
    const frames = buildOvertakeRaceTimeline({ a: 10, b: 8 }, 'smooth-test');
    const midTime = (frames[0].atMs + frames[1].atMs) / 2;
    const mid = interpolateRaceCounts(frames, midTime, ['a', 'b']);
    const end = interpolateRaceCounts(frames, frames[frames.length - 1].atMs, [
      'a',
      'b',
    ]);

    expect(mid.a + mid.b).toBeGreaterThan(0);
    expect(mid.a + mid.b).toBeLessThan(frames[1].openedVotes);
    expect(end).toEqual({ a: 10, b: 8 });
  });
});

describe('buildOvertakeRaceTimeline', () => {
  it('ends at 100% exact final counts and creates multiple C-spot overtakes', () => {
    const finalCounts = { a: 28, b: 24, c: 19, d: 12, e: 7 };
    const frames = buildOvertakeRaceTimeline(finalCounts, 'test-seed');

    const last = frames[frames.length - 1];
    expect(last.counts).toEqual(finalCounts);
    expect(last.openedVotes).toBe(90);
    expect(last.leaderId).toBe('a');
    expect(frames.filter((f) => f.leaderChanged).length).toBeGreaterThanOrEqual(
      2
    );
  });

  it('supports frenzy burst batching with rapid 300-450ms cadence and exact final totals', () => {
    const finalCounts = { a: 18, b: 16, c: 14, d: 9 };
    const frames = buildOvertakeRaceTimeline(finalCounts, 'frenzy-seed', 'frenzy');

    expect(frames.length).toBeGreaterThanOrEqual(10);
    const last = frames[frames.length - 1];
    expect(last.counts).toEqual(finalCounts);
    expect(last.openedVotes).toBe(57);
    expect(last.leaderId).toBe('a');
    expect(frames.filter((f) => f.leaderChanged).length).toBeGreaterThanOrEqual(
      3
    );

    // Every burst gap must stay snappy (<= 460ms)
    for (let i = 1; i < frames.length; i += 1) {
      expect(frames[i].atMs - frames[i - 1].atMs).toBeLessThanOrEqual(460);
    }
  });
});

describe('stepBubblePhysics — final C-spot lock & full-pool boundary safety', () => {
  it('locks final champion squarely at center C-spot even with 20 bubbles in pool', () => {
    const W = 900;
    const H = 500;
    const count = 20;
    const baseR = computeBaseDiameter(W, H, count, false) / 2;

    const bodies: BubbleBody[] = Array.from({ length: count }, (_, i) => ({
      id: `p-${i}`,
      x: i === 0 ? 120 : W / 2 + Math.cos(i) * 80,
      y: i === 0 ? 100 : H / 2 + Math.sin(i) * 80,
      vx: 0,
      vy: 0,
      baseRadius: baseR,
      targetScale: i === 0 ? 2.28 : 0.7,
      visualScale: i === 0 ? 2.28 : 0.7,
      scaleVel: 0,
      votes: i === 0 ? 30 : 5,
      ratio: i === 0 ? 1 : 0.16,
      isLeader: i === 0,
    }));

    let fitFactor = 1;
    for (let step = 0; step < 180; step += 1) {
      fitFactor = stepBubblePhysics(bodies, W, H, 0.016, { isFinal: true });
    }

    // Champion must be right at the center C-spot
    const champ = bodies[0];
    expect(Math.hypot(champ.x - W / 2, champ.y - (H / 2 + 2))).toBeLessThan(28);

    // Every single bubble (all 20!) must stay strictly inside pool bounds with zero clipping
    for (const b of bodies) {
      const r = b.baseRadius * b.visualScale * fitFactor;
      expect(b.x - r).toBeGreaterThanOrEqual(13);
      expect(b.x + r).toBeLessThanOrEqual(W - 13);
      expect(b.y - r).toBeGreaterThanOrEqual(31);
      expect(b.y + r).toBeLessThanOrEqual(H - 29);
    }
  });

  it('knocks nearby bubbles outward on shockwave', () => {
    const bodies: BubbleBody[] = [
      {
        id: 'surger',
        x: 400,
        y: 250,
        vx: 0,
        vy: 0,
        baseRadius: 45,
        targetScale: 1.8,
        visualScale: 1.8,
        scaleVel: 0,
        votes: 15,
        ratio: 1,
        isLeader: true,
      },
      {
        id: 'neighbor',
        x: 480,
        y: 250,
        vx: 0,
        vy: 0,
        baseRadius: 45,
        targetScale: 0.7,
        visualScale: 0.7,
        scaleVel: 0,
        votes: 3,
        ratio: 0.2,
        isLeader: false,
      },
    ];

    applyBubbleShockwave(bodies, 'surger', 360);
    expect(bodies[1].vx).toBeGreaterThan(80);
    expect(bodies[0].scaleVel).toBeGreaterThan(0);
  });
});
