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

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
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
 * Smoothly interpolates candidate vote counts between keyframes at 60fps
 * so bubbles grow AND shrink fluidly instead of stepping in discrete chunks.
 */
export function interpolateRaceCounts(
  timeline: OvertakeRaceFrame[],
  elapsedMs: number,
  candidateIds: string[]
): Record<string, number> {
  if (timeline.length === 0) {
    return Object.fromEntries(candidateIds.map((id) => [id, 0]));
  }
  const last = timeline[timeline.length - 1];
  if (elapsedMs >= last.atMs || timeline.length === 1) {
    return Object.fromEntries(
      candidateIds.map((id) => [id, last.counts[id] ?? 0])
    );
  }
  if (elapsedMs <= timeline[0].atMs) {
    return Object.fromEntries(
      candidateIds.map((id) => [id, timeline[0].counts[id] ?? 0])
    );
  }

  let idx = 0;
  while (idx < timeline.length - 2 && timeline[idx + 1].atMs <= elapsedMs) {
    idx += 1;
  }

  const prev = timeline[idx];
  const next = timeline[idx + 1];
  const span = Math.max(1, next.atMs - prev.atMs);
  const t = smoothstep((elapsedMs - prev.atMs) / span);

  const out: Record<string, number> = {};
  for (const id of candidateIds) {
    const a = prev.counts[id] ?? 0;
    const b = next.counts[id] ?? 0;
    out[id] = a + (b - a) * t;
  }
  return out;
}

/**
 * Relative-gap bubble scale formula:
 * Uses BOTH absolute ratio (votes / liveMax) and relative spread ((votes - liveMin) / spread)
 * so when a leader pulls ahead they grow smoothly AND trailing bubbles shrink smoothly!
 */
export function computeBubbleTargetScale(opts: {
  votes: number;
  liveMax: number;
  liveMin: number;
  isFinalChampion: boolean;
  compact: boolean;
}): number {
  const { votes, liveMax, liveMin, isFinalChampion, compact } = opts;

  if (liveMax <= 0.001) {
    return compact ? 0.86 : 0.92;
  }

  const absRatio = clamp(votes / liveMax, 0, 1);
  const spread = liveMax - liveMin;
  const relRatio =
    spread > 0.05 ? clamp((votes - liveMin) / spread, 0, 1) : absRatio;

  // Blend absolute & relative gap so pulling ahead visibly shrinks the pack
  const score = Math.pow(0.58 * absRatio + 0.42 * relRatio, 0.9);

  if (compact) {
    if (isFinalChampion && votes > 0) return 1.85;
    return Number((0.48 + score * 1.22).toFixed(3));
  }

  if (isFinalChampion && votes > 0) return 2.28;
  return Number((0.48 + score * 1.58).toFixed(3));
}

/**
 * Adaptive base diameter from stage dimensions & total candidate count
 * so ALL participants fit comfortably inside the pool without ever being clipped.
 */
export function computeBaseDiameter(
  width: number,
  height: number,
  candidateCount: number,
  compact: boolean
): number {
  const safeW = Math.max(width, 280);
  const safeH = Math.max(height, 260);
  const shortSide = Math.min(safeW, safeH);
  const count = Math.max(candidateCount, 1);

  // Area-aware diameter shrinks gracefully as participant count grows (supports 20–30+ in pool)
  const usableArea = Math.max(1, (safeW - 32) * (safeH - 72));
  const areaDerived = Math.sqrt((usableArea * 0.42) / (count * Math.PI)) * 2;
  const stageCap = shortSide * (compact ? 0.19 : 0.22);

  return Math.round(clamp(Math.min(areaDerived, stageCap), 44, compact ? 92 : 108));
}

/**
 * Computes a dynamic global fit factor (<= 1.0) so that even when all participants
 * are in the pool simultaneously and the champion inflates to 2.28x, total bubble area
 * stays safely within the pool without overflow or clipping.
 */
export function computeAreaFitFactor(
  bodies: BubbleBody[],
  width: number,
  height: number
): number {
  if (bodies.length === 0) return 1;
  const usableW = Math.max(120, width - 28);
  const usableH = Math.max(120, height - 68);
  const stageArea = usableW * usableH;

  let totalArea = 0;
  let maxRadius = 0;
  for (const b of bodies) {
    const r = b.baseRadius * b.visualScale;
    if (r > maxRadius) maxRadius = r;
    const padded = r + 7;
    totalArea += Math.PI * padded * padded;
  }

  // Target <= 50% packing density so circles always have room to move without wall-crushing
  const areaFactor =
    totalArea > stageArea * 0.5
      ? Math.sqrt((stageArea * 0.5) / totalArea)
      : 1;

  // Also ensure the largest bubble never exceeds 27% of the shortest usable axis
  const maxAllowedR = Math.min(usableW, usableH) * 0.27;
  const maxRadiusFactor = maxRadius > maxAllowedR ? maxAllowedR / maxRadius : 1;

  return clamp(Math.min(1, areaFactor, maxRadiusFactor), 0.4, 1);
}

/**
 * Applies a subtle radial knockback pulse when a bubble steals the C-spot or surges.
 */
export function applyBubbleShockwave(
  bodies: BubbleBody[],
  sourceId: string,
  strength = 320,
  scaleKick = 0.12
): void {
  const source = bodies.find((b) => b.id === sourceId);
  if (!source) return;

  source.scaleVel += scaleKick;

  const sourceRadius = source.baseRadius * source.visualScale;
  for (const other of bodies) {
    if (other.id === sourceId) continue;
    const dx = other.x - source.x;
    const dy = other.y - source.y;
    const dist = Math.hypot(dx, dy) || 1;
    const reach = sourceRadius * 3.2 + other.baseRadius * other.visualScale;
    if (dist < reach) {
      const falloff = 1 - dist / reach;
      const impulse = strength * (0.4 + falloff * 0.8);
      other.vx += (dx / dist) * impulse;
      other.vy += (dy / dist) * impulse;
    }
  }
}

/**
 * Advances 2D bubble physics by `dtSec`:
 * - Silky smooth spring-damped scale (no stair-stepped jumps)
 * - Rank-weighted center gravity; when `isFinal` is true, champion locks dead-center C-spot
 *   with overwhelming mass so all other bubbles cleanly orbit around it
 * - Mass-weighted elastic circle collision separation (3 passes for crowded pools)
 * - Strict hard-wall containment AFTER collisions so zero bubbles/crowns/labels ever clip!
 */
export function stepBubblePhysics(
  bodies: BubbleBody[],
  width: number,
  height: number,
  dtSec: number,
  options: { isFinal?: boolean; reducedMotion?: boolean } = {}
): number {
  const { isFinal = false, reducedMotion = false } = options;
  const dt = clamp(dtSec, 0.004, 0.033);
  const cx = width / 2;
  const cy = height / 2 + 2; // slight visual center offset for top crown badge

  const leaderCount = bodies.filter((b) => b.isLeader).length;
  const hasSoloFinalChampion = isFinal && leaderCount === 1;

  // 1. Update silky-smooth scale & apply center gravity
  for (const b of bodies) {
    if (reducedMotion) {
      b.visualScale += (b.targetScale - b.visualScale) * Math.min(1, dt * 6);
      b.scaleVel = 0;
    } else {
      // Silky critically-damped-ish spring (elastic feel without jarring spikes)
      const stiffness = 68;
      const springDamping = 11.5;
      const force = (b.targetScale - b.visualScale) * stiffness;
      b.scaleVel += force * dt;
      b.scaleVel *= Math.exp(-springDamping * dt);
      b.visualScale = clamp(b.visualScale + b.scaleVel * dt, 0.42, 2.6);
    }

    if (hasSoloFinalChampion && b.isLeader) {
      // Final champion locks squarely onto exact C-spot (cx, cy)!
      const lockPull = reducedMotion ? 10 : 18;
      b.vx += (cx - b.x) * lockPull * dt;
      b.vy += (cy - b.y) * lockPull * dt;
      const champDamp = Math.exp(-7.5 * dt);
      b.vx *= champDamp;
      b.vy *= champDamp;
    } else {
      const gravityMult =
        1 + Math.pow(b.ratio, 1.5) * 4.2 + (b.isLeader ? (isFinal ? 5.5 : 2.2) : 0);
      const pull = (reducedMotion ? 1.8 : 2.7) * gravityMult;
      b.vx += (cx - b.x) * pull * dt;
      b.vy += (cy - b.y) * pull * dt;

      const damp = Math.exp(-(reducedMotion ? 6.5 : 3.6) * dt);
      b.vx *= damp;
      b.vy *= damp;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  const fitFactor = computeAreaFitFactor(bodies, width, height);

  // 2. Pairwise circle collision separation + mass-weighted knockback (3 passes for 20+ bubbles)
  const padding = 8;
  const topPad = 32;
  const bottomPad = 30;
  const sidePad = 14;

  const clampBodyToPool = (b: BubbleBody) => {
    const r = b.baseRadius * b.visualScale * fitFactor;
    const minX = Math.min(cx, r + sidePad);
    const maxX = Math.max(cx, width - r - sidePad);
    const minY = Math.min(cy, r + topPad);
    const maxY = Math.max(cy, height - r - bottomPad);

    if (b.x < minX) {
      b.x = minX;
      if (b.vx < 0) b.vx *= -0.35;
    } else if (b.x > maxX) {
      b.x = maxX;
      if (b.vx > 0) b.vx *= -0.35;
    }

    if (b.y < minY) {
      b.y = minY;
      if (b.vy < 0) b.vy *= -0.35;
    } else if (b.y > maxY) {
      b.y = maxY;
      if (b.vy > 0) b.vy *= -0.35;
    }
  };

  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      const ra = a.baseRadius * a.visualScale * fitFactor;
      const ma = Math.max(1, ra * ra) * (isFinal && a.isLeader ? 24 : 1);

      for (let j = i + 1; j < bodies.length; j += 1) {
        const b = bodies[j];
        const rb = b.baseRadius * b.visualScale * fitFactor;
        const mb = Math.max(1, rb * rb) * (isFinal && b.isLeader ? 24 : 1);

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
              const restitution = 0.55;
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

    // Clamp after each pass so collisions never push any bubble outside the pool
    for (const b of bodies) {
      clampBodyToPool(b);
    }
  }

  return fitFactor;
}

export type BubbleRaceMode = 'standard' | 'frenzy';

/**
 * Builds a dramatic batched "Overtake Race" reveal script:
 * - 'standard': ~11–13s smooth overtake race (520–700ms per batch).
 * - 'frenzy': ultra-fast burst batching (2–4 votes per burst, 300–450ms interval)
 *   with relentless lead flips until the final 1–2 bursts seal 100% real totals!
 */
export function buildOvertakeRaceTimeline(
  finalCounts: Record<string, number>,
  seed = 'bubble-clash',
  mode: BubbleRaceMode = 'standard'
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

  if (mode === 'frenzy') {
    let openedFrenzy = 0;
    let elapsedFrenzy = 0;
    let prevLeaderFrenzy: string | null = null;
    const minBurst =
      totalVotes <= 12 ? 2 : totalVotes <= 70 ? 2 : Math.ceil(totalVotes / 24);
    const maxBurst =
      totalVotes <= 12 ? 3 : totalVotes <= 70 ? 4 : Math.ceil(totalVotes / 17);

    while (openedFrenzy < totalVotes) {
      const leftTotal = totalVotes - openedFrenzy;
      const isFinalBurst = leftTotal <= maxBurst;
      const burstSize = isFinalBurst
        ? leftTotal
        : Math.min(
            leftTotal,
            minBurst + Math.floor(rng() * (maxBurst - minBurst + 1))
          );

      const boostedSet = new Set<string>();

      if (isFinalBurst) {
        for (const [id, rem] of remaining.entries()) {
          if (rem > 0) {
            running[id] += rem;
            remaining.set(id, 0);
            openedFrenzy += rem;
            boostedSet.add(id);
          }
        }
      } else {
        const leaderVotes = prevLeaderFrenzy ? running[prevLeaderFrenzy] : 0;
        const avail = entries
          .map((e) => e.id)
          .filter((id) => (remaining.get(id) ?? 0) > 0);
        const challengers = avail.filter((id) => id !== prevLeaderFrenzy);

        // Prioritize contenders that can overtake or slam into the current leader right now!
        const overtakers = challengers.filter(
          (id) =>
            running[id] + Math.min(remaining.get(id) ?? 0, burstSize) >
            leaderVotes
        );
        const focusId =
          overtakers.length > 0
            ? overtakers[Math.floor(rng() * overtakers.length)]
            : challengers.length > 0
              ? challengers[Math.floor(rng() * challengers.length)]
              : avail[0];

        let leftInBurst = burstSize;
        const focusRem = remaining.get(focusId) ?? 0;
        const takeFocus = Math.min(focusRem, leftInBurst);
        if (takeFocus > 0) {
          running[focusId] += takeFocus;
          remaining.set(focusId, focusRem - takeFocus);
          openedFrenzy += takeFocus;
          leftInBurst -= takeFocus;
          boostedSet.add(focusId);
        }

        while (leftInBurst > 0) {
          const nextAvail = entries
            .map((e) => e.id)
            .filter((id) => (remaining.get(id) ?? 0) > 0);
          if (nextAvail.length === 0) break;
          const pick = nextAvail[Math.floor(rng() * nextAvail.length)];
          const r = remaining.get(pick) ?? 0;
          const take = Math.min(r, leftInBurst);
          running[pick] += take;
          remaining.set(pick, r - take);
          openedFrenzy += take;
          leftInBurst -= take;
          boostedSet.add(pick);
        }
      }

      // Snappy 300–450ms burst cadence!
      const stepMs = isFinalBurst ? 450 : 300 + Math.round(rng() * 150);
      elapsedFrenzy += stepMs;

      const leaderId = findLeader();
      const leaderChanged =
        leaderId !== null &&
        prevLeaderFrenzy !== null &&
        leaderId !== prevLeaderFrenzy;
      prevLeaderFrenzy = leaderId;

      frames.push({
        atMs: elapsedFrenzy,
        openedVotes: openedFrenzy,
        totalVotes,
        counts: { ...running },
        boostedIds: Array.from(boostedSet),
        leaderId,
        leaderChanged,
      });
    }

    return frames;
  }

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
      for (const [id, rem] of remaining.entries()) {
        if (rem > 0) {
          running[id] += rem;
          remaining.set(id, 0);
          opened += rem;
          boostedSet.add(id);
        }
      }
    } else if (progress <= 0.72 && entries.length >= 2) {
      const currentLeaderVotes = prevLeaderId ? running[prevLeaderId] : 0;
      const challengers = entries
        .map((e) => e.id)
        .filter((id) => (remaining.get(id) ?? 0) > 0 && id !== prevLeaderId);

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
      let leftInBatch = batchBudget;
      const avail = entries
        .map((e) => e.id)
        .filter((id) => (remaining.get(id) ?? 0) > 0);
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

    const stepMs =
      batchIdx >= targetBatches - 3 ? 700 : batchIdx === 0 ? 450 : 520;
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
