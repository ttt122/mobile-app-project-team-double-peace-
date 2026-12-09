import { createContext, useContext } from 'react';

export const DockScrollContext = createContext<{
  bottomPadding: number;
  setHidden: (route: string, hidden: boolean) => void;
} | null>(null);

export function useDockScroll() {
  return useContext(DockScrollContext);
}
