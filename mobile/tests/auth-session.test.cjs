const assert = require('node:assert/strict');
const test = require('node:test');

const { createAuthController } = require('../src/services/auth-session.ts');

const a = { id: '11111111-1111-4111-8111-111111111111' };
const b = { id: '22222222-2222-4222-8222-222222222222' };

function fakeAuth(initialUser = null) {
  let user = initialUser;
  const listeners = new Set();
  return {
    listeners,
    setUser(next) { user = next; for (const listener of listeners) listener(next ? 'SIGNED_IN' : 'SIGNED_OUT', next && { user: next }); },
    getSession: async () => ({ data: { session: user && { user } }, error: null }),
    getUser: async () => ({ data: { user }, error: null }),
    refreshSession: async () => ({ data: { user }, error: null }),
    signOut: async () => { user = null; for (const listener of listeners) listener('SIGNED_OUT', null); return { error: null }; },
    onAuthStateChange(callback) {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
    },
  };
}

test('restores the same account after controller restart and keeps one auth listener', async () => {
  const port = fakeAuth(a);
  const first = createAuthController(() => port);
  assert.equal((await first.restore()).user.id, a.id);
  assert.equal((await first.restore()).user.id, a.id);
  assert.equal(port.listeners.size, 1);
  first.dispose();
  assert.equal(port.listeners.size, 0);
  const second = createAuthController(() => port);
  assert.equal((await second.restore()).user.id, a.id);
  await second.signOut();
  assert.equal(second.getState().status, 'guest');
  assert.equal(port.listeners.size, 1);
  second.dispose();
});

test('guest operation, auth failure, refresh failure and subscriber cleanup are safe', async () => {
  const guest = createAuthController(() => null);
  assert.equal((await guest.restore()).status, 'guest');
  await guest.signOut();
  assert.equal(guest.getState().status, 'guest');
  const port = fakeAuth(a);
  port.getUser = async () => ({ data: { user: null }, error: new Error('offline') });
  const controller = createAuthController(() => port);
  const observed = [];
  const unsubscribe = controller.subscribe((state) => observed.push(state.status));
  assert.equal((await controller.restore()).status, 'error');
  port.getUser = async () => ({ data: { user: a }, error: null });
  assert.equal((await controller.restore()).status, 'authenticated');
  port.refreshSession = async () => ({ data: { user: null }, error: new Error('expired') });
  assert.equal((await controller.refresh()).status, 'error');
  unsubscribe();
  port.setUser(b);
  assert.equal(controller.getState().user.id, b.id);
  assert.deepEqual(observed, ['loading', 'error', 'authenticated', 'error']);
  controller.dispose();
});

test('a stale restore result cannot replace a newer account switch', async () => {
  const port = fakeAuth(a);
  let resolveUser;
  port.getUser = () => new Promise((resolve) => { resolveUser = resolve; });
  const controller = createAuthController(() => port);
  const restoring = controller.restore();
  await Promise.resolve();
  await Promise.resolve();
  port.setUser(b);
  resolveUser({ data: { user: a }, error: null });
  assert.equal((await restoring).user.id, b.id);
  controller.dispose();
});

test('stale refresh and sign-out responses cannot replace a newer auth event', async () => {
  const port = fakeAuth(a);
  const controller = createAuthController(() => port);
  await controller.restore();
  let resolveRefresh;
  port.refreshSession = () => new Promise((resolve) => { resolveRefresh = resolve; });
  const refreshing = controller.refresh();
  port.setUser(b);
  resolveRefresh({ data: { user: a }, error: null });
  assert.equal((await refreshing).user.id, b.id);

  let resolveSignOut;
  port.signOut = () => new Promise((resolve) => { resolveSignOut = resolve; });
  const signingOut = controller.signOut();
  port.setUser(a);
  resolveSignOut({ error: null });
  await signingOut;
  assert.equal(controller.getState().user.id, a.id);
  controller.dispose();
});
