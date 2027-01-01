import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import { resolveEventTheme } from '../domain/theme';
import type {
  Ballot,
  EventRecord,
  EventSettings,
  ParticipantSubmission,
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
    (revealMode === 'all' ? 'all' : 'combined-category');
  const revealStyle: RevealStyle =
    (data.revealStyle as RevealStyle) ?? 'countdown';

  return {
    eventTitle: typeof data.eventTitle === 'string' ? data.eventTitle : '未命名活動',
    theme: resolveEventTheme(data.theme),
    ...(typeof data.audioSfxEnabled === 'boolean'
      ? { audioSfxEnabled: data.audioSfxEnabled }
      : {}),
    ...(typeof data.audioBgmEnabled === 'boolean'
      ? { audioBgmEnabled: data.audioBgmEnabled }
      : {}),
    ...(typeof data.audioSfxVolume === 'number'
      ? { audioSfxVolume: Math.max(0, Math.min(100, Math.round(data.audioSfxVolume))) }
      : {}),
    ...(typeof data.audioBgmVolume === 'number'
      ? { audioBgmVolume: Math.max(0, Math.min(100, Math.round(data.audioBgmVolume))) }
      : {}),
    phase: (data.phase as Phase) ?? 'voting',
    currentRoundIndex:
      typeof data.currentRoundIndex === 'number' ? data.currentRoundIndex : 0,
    revealMode,
    revealScope,
    revealStyle,
    ...(data.revealChartMode === 'bar' || data.revealChartMode === 'avatar-arena'
      ? { revealChartMode: data.revealChartMode }
      : {}),
    revealedStep: typeof data.revealedStep === 'number' ? data.revealedStep : 0,
    rounds: Array.isArray(data.rounds) ? data.rounds : [],
    ...(Array.isArray(data.participants)
      ? { participants: data.participants.filter((p): p is string => typeof p === 'string') }
      : {}),
    ...(data.participantAvatars && typeof data.participantAvatars === 'object'
      ? {
          participantAvatars: Object.fromEntries(
            Object.entries(data.participantAvatars as Record<string, unknown>).filter(
              (entry): entry is [string, string] =>
                typeof entry[0] === 'string' && typeof entry[1] === 'string'
            )
          ),
        }
      : {}),
    ...(typeof data.revealGroupByOwner === 'boolean'
      ? { revealGroupByOwner: data.revealGroupByOwner }
      : {}),
  };
}

function parseEventRecord(id: string, data: DocumentData): EventRecord {
  return {
    id,
    ...parseSettings(data),
    isActive: Boolean(data.isActive),
    createdAt: parseTimestamp(data.createdAt),
    updatedAt: parseTimestamp(data.updatedAt),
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

export function subscribeEventsList(
  onData: (events: EventRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const colRef = collection(firestore, 'events');
  return onSnapshot(
    colRef,
    (snap) => {
      const list: EventRecord[] = [];
      snap.forEach((docSnap) => {
        list.push(parseEventRecord(docSnap.id, docSnap.data()));
      });
      list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeEvent(
  eventId: string,
  onData: (event: EventRecord | null) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const ref = doc(firestore, 'events', eventId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseEventRecord(snap.id, snap.data()));
    },
    (err) => onError?.(err)
  );
}

export function subscribeUserBallot(
  eventId: string,
  uid: string,
  onData: (ballot: Ballot | null) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const ref = doc(firestore, 'events', eventId, 'ballots', uid);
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
  eventId: string,
  onData: (aggregates: Record<string, RoundAggregate>) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const colRef = collection(firestore, 'events', eventId, 'aggregates');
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
  eventId: string,
  onData: (ballots: Ballot[]) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const colRef = collection(firestore, 'events', eventId, 'ballots');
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
  eventId: string,
  uid: string,
  roundId: string,
  selections: RoundSelections
): Promise<void> {
  const firestore = requireDb();
  const activeUser = auth?.currentUser ?? (await ensureAnonymousSignIn());
  const effectiveUid = activeUser.uid || uid;

  const eventRef = doc(firestore, 'events', eventId);
  const ballotRef = doc(firestore, 'events', eventId, 'ballots', effectiveUid);
  const aggregateRef = doc(firestore, 'events', eventId, 'aggregates', roundId);

  await runTransaction(firestore, async (tx) => {
    const [eventSnap, ballotSnap, aggregateSnap] = await Promise.all([
      tx.get(eventRef),
      tx.get(ballotRef),
      tx.get(aggregateRef),
    ]);

    if (!eventSnap.exists()) {
      throw new Error('找不到此活動，請確認活動連結是否正確。');
    }

    const settings = parseSettings(eventSnap.data());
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

export async function createEvent(
  eventId: string,
  settings: EventSettings,
  setAsActive: boolean
): Promise<string> {
  const firestore = requireDb();
  const ref = doc(firestore, 'events', eventId);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`活動代碼「${eventId}」已經存在，請改用其他代碼。`);
  }

  if (setAsActive) {
    const allSnap = await getDocs(collection(firestore, 'events'));
    const batch = writeBatch(firestore);
    allSnap.docs.forEach((d) => {
      if (d.data().isActive) {
        batch.update(d.ref, { isActive: false });
      }
    });
    batch.set(ref, {
      ...settings,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } else {
    await setDoc(ref, {
      ...settings,
      isActive: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  return eventId;
}

export async function setActiveEvent(eventId: string): Promise<void> {
  const firestore = requireDb();
  const allSnap = await getDocs(collection(firestore, 'events'));
  const batch = writeBatch(firestore);
  allSnap.docs.forEach((d) => {
    const shouldBeActive = d.id === eventId;
    if (Boolean(d.data().isActive) !== shouldBeActive) {
      batch.update(d.ref, {
        isActive: shouldBeActive,
        updatedAt: serverTimestamp(),
      });
    }
  });
  await batch.commit();
}

export async function saveEventSettings(
  eventId: string,
  settings: EventSettings
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'events', eventId);
  await setDoc(
    ref,
    {
      ...settings,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function updateEventControl(
  eventId: string,
  patch: Partial<
    Pick<
      EventSettings,
      | 'theme'
      | 'audioSfxEnabled'
      | 'audioBgmEnabled'
      | 'audioSfxVolume'
      | 'audioBgmVolume'
      | 'phase'
      | 'currentRoundIndex'
      | 'revealMode'
      | 'revealScope'
      | 'revealStyle'
      | 'revealChartMode'
      | 'revealGroupByOwner'
      | 'revealedStep'
    >
  >
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'events', eventId);
  await updateDoc(ref, {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

function parseSubmission(
  uid: string,
  data: DocumentData
): ParticipantSubmission {
  const rawGifts =
    data.gifts && typeof data.gifts === 'object'
      ? (data.gifts as Record<string, unknown>)
      : {};
  const gifts: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawGifts)) {
    if (typeof v === 'string') {
      gifts[k] = v;
    }
  }
  return {
    uid,
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : '',
    gifts,
    updatedAt: parseTimestamp(data.updatedAt),
  };
}

export function subscribeUserSubmission(
  eventId: string,
  uid: string,
  onData: (submission: ParticipantSubmission | null) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const ref = doc(firestore, 'events', eventId, 'submissions', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseSubmission(uid, snap.data()));
    },
    (err) => onError?.(err)
  );
}

export function subscribeAllSubmissions(
  eventId: string,
  onData: (submissions: ParticipantSubmission[]) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = requireDb();
  const colRef = collection(firestore, 'events', eventId, 'submissions');
  return onSnapshot(
    colRef,
    (snap) => {
      const list: ParticipantSubmission[] = [];
      snap.forEach((docSnap) => {
        list.push(parseSubmission(docSnap.id, docSnap.data()));
      });
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export async function saveUserSubmission(
  eventId: string,
  uid: string,
  ownerName: string,
  gifts: Record<string, string>
): Promise<void> {
  const firestore = requireDb();
  const activeUser = auth?.currentUser ?? (await ensureAnonymousSignIn());
  const effectiveUid = activeUser.uid || uid;

  const trimmedOwner = ownerName.trim();
  if (!trimmedOwner) {
    throw new Error('請先選擇或輸入你的名字。');
  }

  const cleanedGifts: Record<string, string> = {};
  for (const [roundId, giftName] of Object.entries(gifts)) {
    const trimmed = giftName.trim();
    if (trimmed) {
      cleanedGifts[roundId] = trimmed;
    }
  }

  if (Object.keys(cleanedGifts).length === 0) {
    throw new Error('請至少填寫一個輪次的禮物名稱。');
  }

  const ref = doc(firestore, 'events', eventId, 'submissions', effectiveUid);
  await setDoc(ref, {
    ownerName: trimmedOwner,
    gifts: cleanedGifts,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSubmission(
  eventId: string,
  uid: string
): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'events', eventId, 'submissions', uid));
}

async function deleteSubcollectionInBatches(
  eventId: string,
  subcollectionName: 'ballots' | 'aggregates' | 'submissions'
): Promise<void> {
  const firestore = requireDb();
  const snap = await getDocs(
    collection(firestore, 'events', eventId, subcollectionName)
  );
  const docs = snap.docs;
  const chunkSize = 400;

  for (let i = 0; i < docs.length; i += chunkSize) {
    const batch = writeBatch(firestore);
    docs.slice(i, i + chunkSize).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export async function resetEventVotes(eventId: string): Promise<void> {
  await Promise.all([
    deleteSubcollectionInBatches(eventId, 'ballots'),
    deleteSubcollectionInBatches(eventId, 'aggregates'),
  ]);

  await updateEventControl(eventId, {
    phase: 'voting',
    currentRoundIndex: 0,
    revealedStep: 0,
  });
}

export async function deleteEvent(eventId: string): Promise<void> {
  const firestore = requireDb();
  await Promise.all([
    deleteSubcollectionInBatches(eventId, 'ballots'),
    deleteSubcollectionInBatches(eventId, 'aggregates'),
    deleteSubcollectionInBatches(eventId, 'submissions'),
  ]);
  await deleteDoc(doc(firestore, 'events', eventId));
}

export async function seedEventSimulatedVotes(
  eventId: string,
  settings: EventSettings,
  voterCount: number
): Promise<number> {
  const firestore = requireDb();
  const { ballots, roundIncrements } = generateSimulatedVotes(
    settings,
    voterCount
  );

  const chunkSize = 350;
  for (let i = 0; i < ballots.length; i += chunkSize) {
    const batch = writeBatch(firestore);
    ballots.slice(i, i + chunkSize).forEach((b) => {
      batch.set(doc(firestore, 'events', eventId, 'ballots', b.uid), {
        anonymousCode: b.anonymousCode,
        rounds: b.rounds,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  for (const [roundId, inc] of Object.entries(roundIncrements)) {
    if (inc.voterCount === 0) continue;
    const aggRef = doc(firestore, 'events', eventId, 'aggregates', roundId);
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

/**
 * Checks if a legacy single-event `config/settings` document exists, allowing
 * hosts upgrading from single-event to import their rounds in one click.
 */
export async function fetchLegacySingleEvent(): Promise<EventSettings | null> {
  const firestore = requireDb();
  try {
    const snap = await getDoc(doc(firestore, 'config', 'settings'));
    if (!snap.exists()) return null;
    return parseSettings(snap.data());
  } catch {
    return null;
  }
}
