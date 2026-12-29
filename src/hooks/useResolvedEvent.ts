import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isFirebaseConfigured } from '../services/firebase';
import { subscribeEvent, subscribeEventsList } from '../services/voteRepository';
import {
  extractEventIdFromLocation,
  resolveFallbackEventId,
} from '../domain/events';
import type { EventRecord } from '../domain/types';

export type ResolvedEventStatus = 'loading' | 'ready' | 'not_found' | 'empty';

export interface ResolvedEventState {
  status: ResolvedEventStatus;
  requestedEventId: string | null;
  eventId: string | null;
  event: EventRecord | null;
  error: string | null;
}

export function useResolvedEvent(): ResolvedEventState {
  const [searchParams] = useSearchParams();
  const requestedEventId = useMemo(
    () => extractEventIdFromLocation(searchParams, window.location.search),
    [searchParams]
  );

  const [explicitEvent, setExplicitEvent] = useState<
    EventRecord | null | undefined
  >(undefined);
  const [eventsList, setEventsList] = useState<EventRecord[] | undefined>(
    undefined
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    setError(null);

    if (requestedEventId) {
      setExplicitEvent(undefined);
      return subscribeEvent(
        requestedEventId,
        (data) => setExplicitEvent(data),
        (err) => setError(err.message)
      );
    }

    setEventsList(undefined);
    return subscribeEventsList(
      (list) => setEventsList(list),
      (err) => setError(err.message)
    );
  }, [requestedEventId]);

  if (requestedEventId) {
    if (explicitEvent === undefined) {
      return {
        status: 'loading',
        requestedEventId,
        eventId: requestedEventId,
        event: null,
        error,
      };
    }
    if (explicitEvent === null) {
      return {
        status: 'not_found',
        requestedEventId,
        eventId: null,
        event: null,
        error,
      };
    }
    return {
      status: 'ready',
      requestedEventId,
      eventId: explicitEvent.id,
      event: explicitEvent,
      error,
    };
  }

  if (eventsList === undefined) {
    return {
      status: 'loading',
      requestedEventId: null,
      eventId: null,
      event: null,
      error,
    };
  }

  const fallbackId = resolveFallbackEventId(eventsList);
  const fallbackEvent = fallbackId
    ? eventsList.find((e) => e.id === fallbackId) ?? null
    : null;

  if (!fallbackEvent) {
    return {
      status: 'empty',
      requestedEventId: null,
      eventId: null,
      event: null,
      error,
    };
  }

  return {
    status: 'ready',
    requestedEventId: null,
    eventId: fallbackEvent.id,
    event: fallbackEvent,
    error,
  };
}
