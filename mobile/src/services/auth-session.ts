import type { User } from '@supabase/supabase-js';

export type AuthState =
  | { status: 'loading' | 'guest' | 'error'; user: null; error?: string }
  | { status: 'authenticated'; user: User; error?: never };

type Session = { user: User } | null;
export type AuthPort = {
  getSession(): Promise<{ data: { session: Session }; error: Error | null }>;
  getUser(): Promise<{ data: { user: User | null }; error: Error | null }>;
  refreshSession(): Promise<{ data: { user: User | null }; error: Error | null }>;
  signOut(options: { scope: 'local' }): Promise<{ error: Error | null }>;
  onAuthStateChange(callback: (event: string, session: Session) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
};

export function createAuthController(getClient: () => AuthPort | null) {
  let state: AuthState = { status: 'loading', user: null };
  let restorePromise: Promise<AuthState> | null = null;
  let revision = 0;
  let subscription: { unsubscribe(): void } | null = null;
  const listeners = new Set<(value: AuthState) => void>();

  function publish(next: AuthState) {
    revision += 1;
    state = next;
    for (const listener of listeners) listener(next);
  }

  function connect(client: AuthPort) {
    if (subscription) return;
    subscription = client.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT') publish({ status: 'guest', user: null });
      else if (session?.user && ['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
        publish({ status: 'authenticated', user: session.user });
      }
    }).data.subscription;
  }

  return {
    getState: () => state,
    subscribe(listener: (value: AuthState) => void) {
      listeners.add(listener);
      listener(state);
      return () => { listeners.delete(listener); };
    },
    connect() {
      const client = getClient();
      if (client) connect(client);
    },
    acceptUser(user: User) { publish({ status: 'authenticated', user }); },
    restore(): Promise<AuthState> {
      if (restorePromise) return restorePromise;
      restorePromise = (async () => {
        const before = revision;
        try {
          const client = getClient();
          if (!client) {
            publish({ status: 'guest', user: null });
            return state;
          }
          connect(client);
          const { data: { session }, error: sessionError } = await client.getSession();
          if (sessionError) throw sessionError;
          if (!session) {
            if (before === revision) publish({ status: 'guest', user: null });
            return state;
          }
          const { data: { user }, error: userError } = await client.getUser();
          if (userError) throw userError;
          if (before === revision) publish(user
            ? { status: 'authenticated', user }
            : { status: 'guest', user: null });
        } catch {
          if (before === revision) publish({ status: 'error', user: null, error: '認証状態を確認できませんでした。' });
        }
        return state;
      })().finally(() => { restorePromise = null; });
      return restorePromise;
    },
    async refresh(): Promise<AuthState> {
      const client = getClient();
      if (!client) {
        publish({ status: 'guest', user: null });
        return state;
      }
      const before = revision;
      try {
        const { data, error } = await client.refreshSession();
        if (error) throw error;
        if (before === revision) publish(data.user ? { status: 'authenticated', user: data.user } : { status: 'guest', user: null });
      } catch {
        if (before === revision) publish({ status: 'error', user: null, error: '認証状態を更新できませんでした。' });
      }
      return state;
    },
    async signOut(): Promise<void> {
      const client = getClient();
      if (!client) {
        publish({ status: 'guest', user: null });
        return;
      }
      const before = revision;
      const { error } = await client.signOut({ scope: 'local' });
      if (error) throw error;
      if (before === revision) publish({ status: 'guest', user: null });
    },
    dispose() {
      subscription?.unsubscribe();
      subscription = null;
      listeners.clear();
    },
  };
}
