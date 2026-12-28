import {
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FieldValue,
} from 'firebase/firestore';
import { auth, db, ensureAnonymousSignIn } from './firebase';
import {
  computeAggregateIncrements,
  generateAnonymousCode,
  generateSimulatedVotes,
  validateBallotSubmission,
} from '../domain/voting';
import type {
  Ballot,
  EventSettings,
  Phase,
  RevealMode,
  RevealScope,
  RevealStyle,
  RoundAggregate,
  RoundSelections,
} from '../domain/types';

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore 尚未初始化，請先設定 .env 環境變數。');
  }
  return db;
}

function parseTimestamp(value: unknown): number | null {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'number') {
    return value;
  }
  return null;
}

function parseSettings(data: DocumentData): EventSettings {
  const revealMode = (data.revealMode as RevealMode) ?? 'step';
  const revealScope: RevealScope =
    (data.revealScope as RevealScope) ??
    (revealMode === 'all' ? 'all' : 'category');
  const revealStyle: RevealStyle =
    (data.revealStyle as RevealStyle) ?? 'countdown';

  return {
    eventTitle: typeof data.eventTitle === 'string' ? data.eventTitle : '未命名活動',
    phase: (data.phase as Phase) ?? 'voting',
    currentRoundIndex:
      typeof data.currentRoundIndex === 'number' ? data.currentRoundIndex : 0,
    revealMode,
    revealScope,
    revealStyle,
    revealedStep: typeof data.revealedStep === 'number' ? data.revealedStep : 0,
    rounds: Array.isArray(data.rounds) ? data.rounds : [],
  };
}

function parseBallot(uid: string, data: DocumentData): Ballot {
  return {
    uid,
    anonymousCode:
      typeof data.anonymousCode === 'string'
        ? data.anonymousCode
        : generateAnonymousCode(uid),
    rounds: (data.rounds as Record<string, RoundSelections>) ?? {},
    updatedAt: parseTimestamp(data.updatedAt),
  };
}

function parseAggregate(roundId: string, data: DocumentData): RoundAggregate {
  return {
    roundId,
    voterCount: typeof data.voterCount === 'number' ? data.voterCount : 0,
    categories:
      (data.categories as Record<string, Record<string, number>>) ?? {},
  };
}

export function subscribeEventSettings(
  onData: (settings: EventSettings | null) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const ref = doc(firestore, 'config', 'settings');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseSettings(snap.data()));
    },
    (err) => onError?.(err)
  );
}

export function subscribeUserBallot(
  uid: string,
  onData: (ballot: Ballot | null) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const ref = doc(firestore, 'ballots', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseBallot(uid, snap.data()));
    },
    (err) => onError?.(err)
  );
}

export function subscribeAllAggregates(
  onData: (aggregates: Record<string, RoundAggregate>) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const colRef = collection(firestore, 'aggregates');
  return onSnapshot(
    colRef,
    (snap) => {
      const map: Record<string, RoundAggregate> = {};
      snap.forEach((docSnap) => {
        map[docSnap.id] = parseAggregate(docSnap.id, docSnap.data());
      });
      onData(map);
    },
    (err) => onError?.(err)
  );
}

export function subscribeAllBallots(
  onData: (ballots: Ballot[]) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const colRef = collection(firestore, 'ballots');
  return onSnapshot(
    colRef,
    (snap) => {
      const list: Ballot[] = [];
      snap.forEach((docSnap) => {
        list.push(parseBallot(docSnap.id, docSnap.data()));
      });
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export async function submitRoundBallot(
  uid: string,
  roundId: string,
  selections: RoundSelections
): Promise<void> {
  const firestore = requireDb();
  const activeUser = auth?.currentUser ?? (await ensureAnonymousSignIn());
  const effectiveUid = activeUser.uid || uid;

  const settingsRef = doc(firestore, 'config', 'settings');
  const ballotRef = doc(firestore, 'ballots', effectiveUid);
  const aggregateRef = doc(firestore, 'aggregates', roundId);

  await runTransaction(firestore, async (tx) => {
    const [settingsSnap, ballotSnap, aggregateSnap] = await Promise.all([
      tx.get(settingsRef),
      tx.get(ballotRef),
      tx.get(aggregateRef),
    ]);

    if (!settingsSnap.exists()) {
      throw new Error('活動尚未由主持人初始化設定。');
    }

    const settings = parseSettings(settingsSnap.data());
    const existingBallot = ballotSnap.exists()
      ? parseBallot(effectiveUid, ballotSnap.data())
      : null;

    const validation = validateBallotSubmission(
      settings,
      roundId,
      existingBallot,
      selections
    );
    if (!validation.valid) {
      throw new Error(validation.reason ?? '投票驗證失敗，請重試。');
    }

    const anonymousCode =
      existingBallot?.anonymousCode ?? generateAnonymousCode(effectiveUid);
    const updatedRounds: Record<string, RoundSelections> = {
      ...(existingBallot?.rounds ?? {}),
      [roundId]: selections,
    };

    tx.set(ballotRef, {
      anonymousCode,
      rounds: updatedRounds,
      updatedAt: serverTimestamp(),
    });

    const increments = computeAggregateIncrements(selections);

    if (aggregateSnap.exists()) {
      const updatePayload: Record<string, FieldValue> = {
        voterCount: increment(1),
        updatedAt: serverTimestamp(),
      };
      for (const [categoryId, optionDeltas] of Object.entries(increments)) {
        for (const [optionId, delta] of Object.entries(optionDeltas)) {
          updatePayload[`categories.${categoryId}.${optionId}`] =
            increment(delta);
        }
      }
      tx.update(aggregateRef, updatePayload);
    } else {
      tx.set(aggregateRef, {
        voterCount: 1,
        categories: increments,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function saveEventSettings(
  settings: EventSettings
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'config', 'settings');
  await setDoc(ref, {
    ...settings,
    updatedAt: serverTimestamp(),
  });
}

export async function updateEventControl(
  patch: Partial<
    Pick<
      EventSettings,
      | 'phase'
      | 'currentRoundIndex'
      | 'revealMode'
      | 'revealScope'
      | 'revealStyle'
      | 'revealedStep'
    >
  >
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'config', 'settings');
  await updateDoc(ref, {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

async function deleteCollectionInBatches(collectionName: string): Promise<void> {
  const firestore = requireDb();
  const snap = await getDocs(collection(firestore, collectionName));
  const docs = snap.docs;
  const chunkSize = 400;

  for (let i = 0; i < docs.length; i += chunkSize) {
    const batch = writeBatch(firestore);
    docs.slice(i, i + chunkSize).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export async function resetAllVotes(): Promise<void> {
  await Promise.all([
    deleteCollectionInBatches('ballots'),
    deleteCollectionInBatches('aggregates'),
  ]);

  await updateEventControl({
    phase: 'voting',
    currentRoundIndex: 0,
    revealedStep: 0,
  });
}

export async function seedSimulatedVotes(
  settings: EventSettings,
  voterCount: number
): Promise<number> {
  const firestore = requireDb();
  const { ballots, roundIncrements } = generateSimulatedVotes(
    settings,
    voterCount
  );

  // Write simulated ballots in chunks
  const chunkSize = 350;
  for (let i = 0; i < ballots.length; i += chunkSize) {
    const batch = writeBatch(firestore);
    ballots.slice(i, i + chunkSize).forEach((b) => {
      batch.set(doc(firestore, 'ballots', b.uid), {
        anonymousCode: b.anonymousCode,
        rounds: b.rounds,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  // Atomically increment each round's aggregate document
  for (const [roundId, inc] of Object.entries(roundIncrements)) {
    if (inc.voterCount === 0) continue;
    const aggRef = doc(firestore, 'aggregates', roundId);
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(aggRef);
      if (snap.exists()) {
        const updatePayload: Record<string, FieldValue> = {
          voterCount: increment(inc.voterCount),
          updatedAt: serverTimestamp(),
        };
        for (const [catId, optMap] of Object.entries(inc.categories)) {
          for (const [optId, delta] of Object.entries(optMap)) {
            updatePayload[`categories.${catId}.${optId}`] = increment(delta);
          }
        }
        tx.update(aggRef, updatePayload);
      } else {
        tx.set(aggRef, {
          voterCount: inc.voterCount,
          categories: inc.categories,
          updatedAt: serverTimestamp(),
        });
      }
    });
  }

  return ballots.length;
}
