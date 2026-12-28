// One mutable object holds what the screens show; emit() tells React to re-read it.
import { useSyncExternalStore } from 'react';

export const ui = {
  screen: 'home', loading: true, loadError: false,
  hud: {label: '', score: '', progress: 0, turnColor: null},
  ask: {pre: '', name: '', sub: ''},
  sheet: ['idle'], idleText: '', hintDisabled: false, hintHidden: false,
  passTo: '', mres: null, opts: [], res: null,
  exp: {title: '', info: '', query: '', results: [], suggested: true},
  summary: null, story: null, mini: null, landing: null, toast: {msg: '', on: false},
};
let version = 0;
const subs = new Set();
export function emit() { version++; subs.forEach(f => f()); }
const subscribe = f => { subs.add(f); return () => subs.delete(f); };
export function useUI() { useSyncExternalStore(subscribe, () => version); return ui; }
