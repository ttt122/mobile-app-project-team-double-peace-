export type DataScope = { kind: 'guest' } | { kind: 'user'; userId: string };

export const guestScope: DataScope = { kind: 'guest' };

export function userScope(userId: string): Extract<DataScope, { kind: 'user' }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error('Invalid authenticated user identifier');
  }
  return { kind: 'user', userId: userId.toLowerCase() };
}

export function scopeKey(scope: DataScope): string {
  return scope.kind === 'guest' ? 'guest' : `user:${userScope(scope.userId).userId}`;
}

export function databaseName(scope: DataScope): string {
  // The existing database is retained as the guest scope. No ownership is inferred or transferred.
  return scope.kind === 'guest' ? 'life-bank.db' : `life-bank-user-${userScope(scope.userId).userId}.db`;
}
