/**
 * In-memory app state shared between screens (contacts, recent verdicts).
 * Contacts are loaded from the device vault; secrets never leave the device.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import type { Contact, Verdict } from './types';
import { listContacts } from './vault';

type Store = {
  contacts: Contact[];
  verdicts: Verdict[];
  contactsError: string | null;
  reloadContacts: () => Promise<boolean>;
  addVerdict: (v: Verdict) => void;
  currentOpId: string | null;
  setCurrentOpId: (id: string | null) => void;
};

const StoreContext = createContext<Store | null>(null);

function publicVerdict(verdict: Verdict): Verdict {
  if (!verdict.signer) return verdict;
  return {
    ...verdict,
    signer: { name: verdict.signer.name, role: verdict.signer.role },
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Could not load paired contacts.';
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [verdicts, setVerdicts] = useState<Verdict[]>([]);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [currentOpId, setCurrentOpId] = useState<string | null>(null);

  const reloadContacts = useCallback(() => listContacts().then(
    (stored) => {
      setContacts(stored.map(contact => ({ ...contact, id: `${contact.name}|${contact.role}` })));
      setContactsError(null);
      return true;
    },
    (error) => {
      setContactsError(errorMessage(error));
      return false;
    },
  ), []);

  useEffect(() => {
    void reloadContacts();
  }, [reloadContacts]);

  const value: Store = {
    contacts,
    verdicts,
    contactsError,
    reloadContacts,
    addVerdict: (v) => setVerdicts((prev) => [publicVerdict(v), ...prev].slice(0, 20)),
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
