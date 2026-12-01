import type { PropsWithChildren } from 'react';

// The existing Web starter has no on-device LIFE BANK database.
export function DatabaseGate({ children }: PropsWithChildren) {
  return <>{children}</>;
}
