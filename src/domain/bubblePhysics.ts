export const BUBBLE_STAGE_OVERFLOW_THRESHOLD = 12;
export const BUBBLE_STAGE_TOP_LIMIT = 10;

export interface BubbleBody {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  targetScale: number;
  visualScale: number;
  scaleVel: number;
  votes: number;
  ratio: number;
  isLeader: boolean;
}

export interface OvertakeRaceFrame {
  atMs: number;
  openedVotes: number;
  totalVotes: number;
  counts: Record<string, number>;
  boostedIds: string[];
  leaderId: string | null;
  leaderChanged: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let s = hashSeed(seed) || 1;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Exaggerated bubble scale formula:
 * - 0 votes -> 0.50x (still legible)
 * - Leading votes -> up to 2.15x (2.35x when final champion)
 * - Compact dual-category layout scales slightly tighter to stay within bounds
 */
export function computeBubbleTargetScale(opts: {
  votes: number;
  scaleMax: number;
  isFinalChampion: boolean;
  compact: boolean;
}): number {
  const { votes, scaleMax, isFinalChampion, compact } = opts;
  const ratio = clamp(votes / Math.max(scaleMax, 1), 0, 1);
  const curved = Math.pow(ratio, 0.85);

  if (compact) {
    if (isFinalChampion && votes > 0) return 1.88;
    return Number((0.5 + curved * 1.25).toFixed(3));
  }

  if (isFinalChampion && votes > 0) return 2.32;
  return Number((0.5 + curved * 1.65).toFixed(3));
}

/**
 * Adaptive base diameter from stage dimensions so bubbles feel dramatic without overflowing.
 */
export function computeBaseDiameter(width: number, height: number, compact: boolean): number {
  const shortSide = Math.min(Math.max(width, 280), Math.max(height, 260));
  const raw = shortSide * (compact ? 0.2 : 0.22);
  return Math.round(clamp(raw, compact ? 64 : 74, compact ? 96 : 114));
}

/**
 * Applies a radial knockback shockwave from `sourceId` when a bubble surges in votes
 * or steals the #1 C-position, visibly bouncing nearby smaller bubbles outward.
 */
export function applyBubbleShockwave(
  bodies: BubbleBody[],
  sourceId: string,
  strength = 420
): void {
  const source = bodies.find((b) => b.id === sourceId);
  if (!source) return;

  // Give the surging bubble an elastic spring kick too!
  source.scaleVel += 0.24;

  const sourceRadius = source.baseRadius * source.visualScale;
  for (const other of bodies) {
    if (other.id === sourceId) continue;
    const dx = other.x - source.x;
    const dy = other.y - source.y;
    const dist = Math.hypot(dx, dy) || 1;
    const reach = sourceRadius * 3.4 + other.baseRadius * other.visualScale;
    if (dist < reach) {
      const falloff = 1 - dist / reach;
      const impulse = strength * (0.45 + falloff * 0.85);
      other.vx += (dx / dist) * impulse;
      other.vy += (dy / dist) * impulse;
    }
  }
}

/**
 * Advances 2D bubble physics by `dtSec`:
 * 1. Rank-weighted center gravity (larger / higher-vote bubbles pull ~5x harder toward center C-spot)
 * 2. Harmonic spring overshoot for jelly-like elastic growth (`visualScale -> targetScale`)
 * 3. Mass-weighted elastic circle collision separation & knockback (prevents overlapping faces)
 * 4. Soft wall containment + smooth damping
 */
export function stepBubblePhysics(
  bodies: BubbleBody[],
  width: number,
  height: number,
  dtSec: number,
  reducedMotion = false
): void {
  const dt = clamp(dtSec, 0.004, 0.033);
  const cx = width / 2;
  const cy = height / 2;

  // 1. Update elastic jelly scale & apply center gravity
  for (const b of bodies) {
    if (reducedMotion) {
      b.visualScale += (b.targetScale - b.visualScale) * Math.min(1, dt * 8);
      b.scaleVel = 0;
    } else {
      const stiffness = 130;
      const springDamping = 10.5;
      const force = (b.targetScale - b.visualScale) * stiffness;
      b.scaleVel += force * dt;
      b.scaleVel *= Math.exp(-springDamping * dt);
      b.visualScale = clamp(b.visualScale + b.scaleVel * dt, 0.42, 2.7);
    }

    // Stronger gravity toward center C-spot for higher-vote bubbles
    const gravityMult = 1 + Math.pow(b.ratio, 1.45) * 4.0 + (b.isLeader ? 1.4 : 0);
    const pull = (reducedMotion ? 1.8 : 2.6) * gravityMult;
    b.vx += (cx - b.x) * pull * dt;
    b.vy += (cy - b.y) * pull * dt;

    // Gentle damping
    const damp = Math.exp(-(reducedMotion ? 6.5 : 3.4) * dt);
    b.vx *= damp;
    b.vy *= damp;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  // 2. Pairwise circle collision separation + mass-weighted knockback (2 passes for stability)
  const padding = 10;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      const ra = a.baseRadius * a.visualScale;
      const ma = Math.max(1, ra * ra);

      for (let j = i + 1; j < bodies.length; j += 1) {
        const b = bodies[j];
        const rb = b.baseRadius * b.visualScale;
        const mb = Math.max(1, rb * rb);

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = ra + rb + padding;

        if (dist < minDist) {
          if (dist < 0.01) {
            const angle = ((i * 7 + j * 13) % 360) * (Math.PI / 180);
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            dist = 1;
          }
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const totalMass = ma + mb;

          // Heavier (larger) bubble pushes lighter (smaller) bubble much further!
          const ratioA = mb / totalMass;
          const ratioB = ma / totalMass;

          a.x -= nx * overlap * ratioA;
          a.y -= ny * overlap * ratioA;
          b.x += nx * overlap * ratioB;
          b.y += ny * overlap * ratioB;

          if (!reducedMotion && pass === 0) {
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              const restitution = 0.62;
              const jImpulse =
                (-(1 + restitution) * velAlongNormal) / (1 / ma + 1 / mb);
              const ix = jImpulse * nx;
              const iy = jImpulse * ny;
              a.vx -= ix / ma;
              a.vy -= iy / ma;
              b.vx += ix / mb;
              b.vy += iy / mb;
            }
          }
        }
      }
    }
  }

  // 3. Soft wall containment (keep full bubble + label safely inside stage)
  const labelMarginBottom = 32;
  const topMargin = 20;
  for (const b of bodies) {
    const r = b.baseRadius * b.visualScale;
    const minX = Math.min(cx, r + 12);
    const maxX = Math.max(cx, width - r - 12);
    const minY = Math.min(cy, r + topMargin);
    const maxY = Math.max(cy, height - r - labelMarginBottom);

    if (b.x < minX) {
      b.x = minX;
      if (b.vx < 0) b.vx *= -0.45;
    } else if (b.x > maxX) {
      b.x = maxX;
      if (b.vx > 0) b.vx *= -0.45;
    }

    if (b.y < minY) {
      b.y = minY;
      if (b.vy < 0) b.vy *= -0.45;
    } else if (b.y > maxY) {
      b.y = maxY;
      if (b.vy > 0) b.vy *= -0.45;
    }
  }
}

/**
 * Builds a ~11–13s dramatic batched "Overtake Race" reveal script:
 * - First 70%: intentionally interleaves batches among top contenders & dark horses
 *   so the #1 C-position changes hands multiple times (dramatic overtakes!).
 * - Final 30%: faithfully converges to 100% exact real final counts.
 */
export function buildOvertakeRaceTimeline(
  finalCounts: Record<string, number>,
  seed = 'bubble-clash'
): OvertakeRaceFrame[] {
  const entries = Object.entries(finalCounts)
    .map(([id, count]) => ({ id, count: Math.max(0, Math.floor(count)) }))
    .filter((e) => e.count > 0)
    .sort((a, b) => b.count - a.count);

  const totalVotes = entries.reduce((sum, e) => sum + e.count, 0);
  if (totalVotes === 0) {
    return [
      {
        atMs: 0,
        openedVotes: 0,
        totalVotes: 0,
        counts: {},
        boostedIds: [],
        leaderId: null,
        leaderChanged: false,
      },
    ];
  }

  const rng = createRng(seed);
  const remaining = new Map<string, number>(entries.map((e) => [e.id, e.count]));
  const running: Record<string, number> = {};
  entries.forEach((e) => {
    running[e.id] = 0;
  });

  const frames: OvertakeRaceFrame[] = [
    {
      atMs: 0,
      openedVotes: 0,
      totalVotes,
      counts: { ...running },
      boostedIds: [],
      leaderId: null,
      leaderChanged: false,
    },
  ];

  // Aim for ~20 dramatic batches (fewer if totalVotes < 20)
  const targetBatches = clamp(Math.min(totalVotes, 20), 4, 22);
  let opened = 0;
  let elapsedMs = 0;
  let prevLeaderId: string | null = null;

  const findLeader = (): string | null => {
    let bestId: string | null = null;
    let bestVal = 0;
    for (const [id, val] of Object.entries(running)) {
      if (val > bestVal) {
        bestVal = val;
        bestId = id;
      }
    }
    return bestId;
  };

  for (let batchIdx = 0; batchIdx < targetBatches; batchIdx += 1) {
    const isLastBatch = batchIdx === targetBatches - 1;
    const progress = (batchIdx + 1) / targetBatches;
    const batchesLeft = targetBatches - batchIdx;
    const votesLeft = totalVotes - opened;
    if (votesLeft <= 0) break;

    const batchBudget = isLastBatch
      ? votesLeft
      : Math.max(1, Math.round(votesLeft / batchesLeft));

    const boostedSet = new Set<string>();

    if (isLastBatch) {
      // Flush all remaining real votes so final frame is 100% exact
      for (const [id, rem] of remaining.entries()) {
        if (rem > 0) {
          running[id] += rem;
          remaining.set(id, 0);
          opened += rem;
          boostedSet.add(id);
        }
      }
    } else if (progress <= 0.72 && entries.length >= 2) {
      // Overtake phase: intentionally pick a contender who is NOT currently #1
      // and has enough remaining votes to surge & steal C-position!
      const currentLeaderVotes = prevLeaderId ? running[prevLeaderId] : 0;
      const challengers = entries
        .map((e) => e.id)
        .filter((id) => (remaining.get(id) ?? 0) > 0 && id !== prevLeaderId);

      // Prefer challengers who can leapfrog or catch up to current leader
      const leapfroggers = challengers.filter(
        (id) =>
          running[id] + Math.min(remaining.get(id) ?? 0, batchBudget) >
          currentLeaderVotes
      );
      const chosenFocus =
        leapfroggers.length > 0
          ? leapfroggers[Math.floor(rng() * leapfroggers.length)]
          : challengers.length > 0
            ? challengers[Math.floor(rng() * challengers.length)]
            : entries[0].id;

      let leftInBatch = batchBudget;

      // Give ~70% of this batch to the chosen overtaking contender
      const focusRem = remaining.get(chosenFocus) ?? 0;
      const focusTake = Math.min(
        focusRem,
        Math.max(1, Math.ceil(leftInBatch * 0.7))
      );
      if (focusTake > 0) {
        running[chosenFocus] += focusTake;
        remaining.set(chosenFocus, focusRem - focusTake);
        opened += focusTake;
        leftInBatch -= focusTake;
        boostedSet.add(chosenFocus);
      }

      // Sprinkle remainder across other candidates with remaining votes
      const others = entries
        .map((e) => e.id)
        .filter((id) => (remaining.get(id) ?? 0) > 0);
      while (leftInBatch > 0 && others.length > 0) {
        const pick = others[Math.floor(rng() * others.length)];
        const r = remaining.get(pick) ?? 0;
        if (r > 0) {
          running[pick] += 1;
          remaining.set(pick, r - 1);
          opened += 1;
          leftInBatch -= 1;
          boostedSet.add(pick);
        } else {
          const idx = others.indexOf(pick);
          if (idx !== -1) others.splice(idx, 1);
        }
      }
    } else {
      // Final 30% convergence phase: dramatic neck-and-neck sprint toward true totals
      let leftInBatch = batchBudget;
      const avail = entries
        .map((e) => e.id)
        .filter((id) => (remaining.get(id) ?? 0) > 0);
      // Sort by most remaining votes so true winner surges strongly at the finish!
      avail.sort((a, b) => (remaining.get(b) ?? 0) - (remaining.get(a) ?? 0));

      let cursor = 0;
      while (leftInBatch > 0 && avail.length > 0) {
        const id = avail[cursor % avail.length];
        const r = remaining.get(id) ?? 0;
        if (r > 0) {
          running[id] += 1;
          remaining.set(id, r - 1);
          opened += 1;
          leftInBatch -= 1;
          boostedSet.add(id);
          cursor += 1;
        } else {
          avail.splice(cursor % avail.length, 1);
        }
      }
    }

    // Pacing: ~520ms per batch during race, slightly slower (~720ms) on final 3 suspense batches
    const stepMs =
      batchIdx >= targetBatches - 3 ? 720 : batchIdx === 0 ? 450 : 540;
    elapsedMs += stepMs;

    const leaderId = findLeader();
    const leaderChanged =
      leaderId !== null && prevLeaderId !== null && leaderId !== prevLeaderId;
    prevLeaderId = leaderId;

    frames.push({
      atMs: elapsedMs,
      openedVotes: opened,
      totalVotes,
      counts: { ...running },
      boostedIds: Array.from(boostedSet),
      leaderId,
      leaderChanged,
    });
  }

  return frames;
}
