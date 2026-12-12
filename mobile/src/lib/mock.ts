/**
 * Mock data so every screen can be built before the backend is ready.
 * Swap out via lib/api.ts once the real endpoints exist.
 */
import type { Campaign, Contact, FeedItem, Operation, Verdict } from './types';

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

export const mockOperation: Operation = {
  id: 'op1',
  codename: 'OPERATION NIGHTJAR',
  status: 'active',
  mode: 'email',
  started_at: minsAgo(14),
  messages: [
    { id: 'm1', from: 'scammer', body: 'Hi Mum, new number. Can you send £200 today? Phone broke', at: minsAgo(14) },
    { id: 'm2', from: 'agent', body: "Oh no love! Which bank should I send it to? I'm not very good with the app", at: minsAgo(12) },
    { id: 'm3', from: 'scammer', body: 'Send to my mate, Acc 41203398 sort 20-45-77. Name D Holt', at: minsAgo(9) },
    { id: 'm4', from: 'agent', body: "It's asking me to confirm here, is this the right page? <link>", at: minsAgo(6) },
  ],
  bait: [
    { id: 'b1', kind: 'canary_link', label: 'Canary link', value: '/c/k7Qx2', triggered: true },
    { id: 'b2', kind: 'card', label: 'Fake card', value: '4539 •••• •••• 2210', triggered: false },
  ],
  intel: [
    { id: 'i1', kind: 'account', value: '41203398', grade: 'B2', at: minsAgo(9) },
    { id: 'i2', kind: 'sort_code', value: '20-45-77', grade: 'B2', at: minsAgo(9) },
    { id: 'i3', kind: 'canary_hit', value: 'IP 185.220.x.x · Android · Lagos', grade: 'A1', at: minsAgo(4) },
  ],
};

export const mockCampaigns: Campaign[] = [
  { id: 'k1', name: '"Hi Mum" new number', reports: 312, linked_accounts: 6, last_seen: minsAgo(3), trend: 'up' },
  { id: 'k2', name: 'Parcel redelivery fee', reports: 241, linked_accounts: 2, last_seen: minsAgo(11), trend: 'flat' },
  { id: 'k3', name: 'HMRC tax refund', reports: 188, linked_accounts: 4, last_seen: minsAgo(40), trend: 'up' },
  { id: 'k4', name: 'Bank "safe account"', reports: 97, linked_accounts: 9, last_seen: minsAgo(120), trend: 'down' },
  { id: 'k5', name: 'CEO urgent payment', reports: 54, linked_accounts: 3, last_seen: minsAgo(300), trend: 'flat' },
  { id: 'k6', name: 'Crypto romance', reports: 41, linked_accounts: 5, last_seen: minsAgo(600), trend: 'up' },
];

export const mockFeed: FeedItem[] = [
  { id: 'f1', campaign: '"Hi Mum" new number', summary: 'New mule account 41203398 linked', at: minsAgo(4) },
  { id: 'f2', campaign: 'Parcel redelivery fee', summary: 'Domain royalmail-redelivery.co reported 12×', at: minsAgo(11) },
  { id: 'f3', campaign: 'HMRC tax refund', summary: 'Canary hit from known infrastructure', at: minsAgo(40) },
];
