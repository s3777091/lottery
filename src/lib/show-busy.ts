'use client';

import { useSyncExternalStore } from 'react';

// On an extended desktop the show page plays on the projector while Admin stays open on the laptop's own screen.
// Both windows are visible then, so both draw: Admin's animated card previews and its looping background preview
// would take GPU time from the effects. The show page says, through this channel, when a draw is on screen, and
// Admin rests its animations until it is over. Only windows of this browser on this machine hear it.
const CHANNEL = 'lottery:show-busy';
// the show page repeats its notice this often while busy; a notice older than STALE (the show page was closed or
// crashed mid-draw) no longer counts, so Admin never stays frozen
const REPEAT = 2000, STALE = 5000;

type Notice = { busy: boolean };

let sender: BroadcastChannel | null = null;
let repeat = 0;

/** The show page: a draw is (busy) or is no longer on screen. */
export function announceShowBusy(busy: boolean) {
  if (typeof BroadcastChannel === 'undefined') return;
  sender ??= new BroadcastChannel(CHANNEL);
  window.clearInterval(repeat);
  const post = () => sender?.postMessage({ busy } satisfies Notice);
  post();
  if (busy) repeat = window.setInterval(post, REPEAT);
}

// ---- Admin's side ----
let busy = false;
let expiry = 0;
const listeners = new Set<() => void>();
let receiver: BroadcastChannel | null = null;

function set(next: boolean) {
  if (next === busy) return;
  busy = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  if (!receiver && typeof BroadcastChannel !== 'undefined') {
    receiver = new BroadcastChannel(CHANNEL);
    receiver.onmessage = (e: MessageEvent<Notice>) => {
      window.clearTimeout(expiry);
      const next = Boolean(e.data?.busy);
      if (next) expiry = window.setTimeout(() => set(false), STALE);
      set(next);
    };
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** true while a show page in this browser has a draw on screen. */
export const useShowBusy = () => useSyncExternalStore(subscribe, () => busy, () => false);
