export type Countdown = {
  minutes: number;
  remainingMs: number;
  endsAt: number | null;
  phase: 'ready' | 'running' | 'paused' | 'finished';
};

type Action =
  | { type: 'duration'; minutes: number }
  | { type: 'start' | 'pause' | 'tick'; now: number }
  | { type: 'reset' };

export function readyCountdown(minutes: number): Countdown {
  return { minutes, remainingMs: minutes * 60_000, endsAt: null, phase: 'ready' };
}

export function updateCountdown(state: Countdown, action: Action): Countdown {
  switch (action.type) {
    case 'duration':
      return state.phase === 'ready' || state.phase === 'finished' ? readyCountdown(action.minutes) : state;
    case 'reset':
      return readyCountdown(state.minutes);
    case 'start': {
      if (state.phase === 'running') return state;
      const remainingMs = state.phase === 'finished' ? state.minutes * 60_000 : state.remainingMs;
      return { ...state, remainingMs, endsAt: action.now + remainingMs, phase: 'running' };
    }
    case 'pause':
    case 'tick': {
      if (state.endsAt === null) return state;
      const remainingMs = Math.max(0, Math.min(state.remainingMs, state.endsAt - action.now));
      if (remainingMs === 0) return { ...state, remainingMs, endsAt: null, phase: 'finished' };
      if (action.type === 'pause') return { ...state, remainingMs, endsAt: null, phase: 'paused' };
      return remainingMs === state.remainingMs ? state : { ...state, remainingMs };
    }
  }
}
