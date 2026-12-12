/**
 * Mock data so every screen can be built before the backend is ready.
 * Swap out via lib/api.ts once the real endpoints exist.
 */
import type { Contact, Verdict } from './types';

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const mockContacts: Contact[] = [
  { id: 'c1', name: 'Jack', role: 'Son', pairedAt: minsAgo(60 * 24 * 3) },
  { id: 'c2', name: 'Margaret', role: 'Mum', pairedAt: minsAgo(60 * 24 * 10) },
  { id: 'c3', name: 'Priya', role: 'Boss', pairedAt: minsAgo(60 * 5) },
];

export const mockVerdicts: Verdict[] = [
  {
    id: 'v1',
    kind: 'verified',
    text: 'Can you pick me up at 6?',
    checkedAt: minsAgo(12),
    signer: mockContacts[0],
  },
  {
    id: 'v2',
    kind: 'impostor',
    text: "Hi Mum, it's me, I've got a new number. Can you send £200? It's urgent",
    checkedAt: minsAgo(95),
    analysis: {
      claimed_identity: 'Son',
      matched_contact: 'Jack',
      request_type: 'payment',
      tactics: ['urgency', 'new number', 'emotional pressure'],
      urls: [],
      indicators: [],
      risk_score: 92,
      board_matches: ['"Hi Mum" campaign'],
      explanation:
        'Claims to be your son Jack, but carries no valid signature. Matches the "Hi Mum" campaign script.',
    },
  },
  {
    id: 'v3',
    kind: 'suspicious',
    text: 'Royal Mail: your parcel is held. Pay £1.45 at royalmail-redelivery.co',
    checkedAt: minsAgo(60 * 26),
    analysis: {
      claimed_identity: 'Royal Mail',
      matched_contact: null,
      request_type: 'payment',
      tactics: ['authority', 'small fee'],
      urls: ['royalmail-redelivery.co'],
      indicators: ['royalmail-redelivery.co'],
      risk_score: 78,
      board_matches: ['Parcel fee campaign'],
      explanation: 'Lookalike domain for Royal Mail asking for a small payment.',
    },
  },
];
