import { describe, expect, it } from 'vitest';
import {
  applyBubbleShockwave,
  buildOvertakeRaceTimeline,
  computeBubbleTargetScale,
  stepBubblePhysics,
  type BubbleBody,
} from './bubblePhysics';

describe('computeBubbleTargetScale', () => {
  it('creates dramatic contrast between 0 votes and leading/champion votes', () => {
    const zero = computeBubbleTargetScale({
      votes: 0,
      scaleMax: 20,
      isFinalChampion: false,
      compact: false,
    });
    const leader = computeBubbleTargetScale({
      votes: 20,
      scaleMax: 20,
      isFinalChampion: false,
      compact: false,
    });
    const champ = computeBubbleTargetScale({
      votes: 20,
      scaleMax: 20,
      isFinalChampion: true,
      compact: false,
    });

    expect(zero).toBe(0.5);
    expect(leader).toBe(2.15);
    expect(champ).toBeGreaterThan(leader);
  });
});

describe('buildOvertakeRaceTimeline', () => {
  it('ends at 100% exact final counts and creates multiple C-spot overtakes', () => {
    const finalCounts = { a: 28, b: 24, c: 19, d: 12, e: 7 };
    const frames = buildOvertakeRaceTimeline(finalCounts, 'test-seed');

    expect(frames.length).toBeGreaterThanOrEqual(10);
    const last = frames[frames.length - 1];
    expect(last.counts).toEqual(finalCounts);
    expect(last.openedVotes).toBe(90);
    expect(last.leaderId).toBe('a');

    const overtakes = frames.filter((f) => f.leaderChanged).length;
    expect(overtakes).toBeGreaterThanOrEqual(2);
  });

  it('handles zero votes gracefully', () => {
    const frames = buildOvertakeRaceTimeline({}, 'empty');
    expect(frames).toHaveLength(1);
    expect(frames[0].totalVotes).toBe(0);
  });
});

describe('stepBubblePhysics & shockwave', () => {
  it('separates overlapping bubbles and pushes smaller bubble further than larger bubble', () => {
    const bodies: BubbleBody[] = [
      {
        id: 'big',
        x: 300,
        y: 250,
        vx: 0,
        vy: 0,
        baseRadius: 45,
        targetScale: 2.0,
        visualScale: 2.0,
        scaleVel: 0,
        votes: 20,
        ratio: 1,
        isLeader: true,
      },
      {
        id: 'small',
        x: 310,
        y: 250,
        vx: 0,
        vy: 0,
        baseRadius: 45,
        targetScale: 0.6,
        visualScale: 0.6,
        scaleVel: 0,
        votes: 2,
        ratio: 0.1,
        isLeader: false,
      },
    ];

    stepBubblePhysics(bodies, 800, 500, 0.016);
    const dist = Math.hypot(
      bodies[1].x - bodies[0].x,
      bodies[1].y - bodies[0].y
    );
    expect(dist).toBeGreaterThanOrEqual(90 + 27);
    // Smaller bubble displaced much more than heavier big bubble
    expect(Math.abs(bodies[1].x - 310)).toBeGreaterThan(
      Math.abs(bodies[0].x - 300)
    );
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

    applyBubbleShockwave(bodies, 'surger', 400);
    expect(bodies[1].vx).toBeGreaterThan(100);
    expect(bodies[0].scaleVel).toBeGreaterThan(0);
  });
});
