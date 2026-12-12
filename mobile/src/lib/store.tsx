/**
 * In-memory app state shared between screens (contacts, recent verdicts).
 * Contacts will move to expo-secure-store once P1's pairing lands.
 */
import { createContext, useContext, useState, type ReactNode } from 'react';

import { mockContacts, mockVerdicts } from './mock';
import type { Contact, Verdict } from './types';

type Store = {
  contacts: Contact[];
  verdicts: Verdict[];
  addContact: (c: Contact) => void;
  addVerdict: (v: Verdict) => void;
  currentOpId: string | null;
  setCurrentOpId: (id: string | null) => void;
};

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [contacts, setContacts] = useState<Contact[]>(mockContacts);
  const [verdicts, setVerdicts] = useState<Verdict[]>(mockVerdicts);
  const [currentOpId, setCurrentOpId] = useState<string | null>(null);

  const value: Store = {
    contacts,
    verdicts,
    addContact: (c) => setContacts((prev) => [...prev, c]),
    addVerdict: (v) => setVerdicts((prev) => [v, ...prev].slice(0, 20)),
    currentOpId,
    setCurrentOpId,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
