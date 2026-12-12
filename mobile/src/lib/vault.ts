import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { assertProfile, completePair, generateIdentity, pairPayload, validateIdentity } from './pairing';
import type { Contact, Identity } from './pairing';

const IDENTITY_KEY = 'tradecraft.identity.v1';
const CONTACTS_KEY = 'tradecraft.contacts.v1';
const STORE_OPTIONS = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function assertHexSecret(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${label} must be a 32-byte hexadecimal string`);
  }
  return value.toLowerCase();
}

function validateContact(contact: Contact): Contact {
  return {
    ...assertProfile(contact),
    secret: assertHexSecret(contact.secret, 'Contact secret'),
  };
}

function sortContacts(contacts: Contact[]): Contact[] {
  return contacts.sort((left, right) =>
    left.name.localeCompare(right.name) || left.role.localeCompare(right.role)
  );
}

async function readJson(key: string, label: string): Promise<unknown | null> {
  const stored = await SecureStore.getItemAsync(key, STORE_OPTIONS);
  if (stored === null) return null;
  try {
    return JSON.parse(stored);
  } catch {
    throw new Error(`Stored ${label} is corrupted. Remove it and pair again.`);
  }
}

async function readContactsUnlocked(): Promise<Contact[]> {
  const value = await readJson(CONTACTS_KEY, 'contacts');
  if (value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error('Stored contacts are corrupted. Remove them and pair again.');
  }
  return value.map(item => validateContact(item as Contact));
}

async function writeContactsUnlocked(contacts: Contact[]): Promise<void> {
  await SecureStore.setItemAsync(CONTACTS_KEY, JSON.stringify(sortContacts(contacts)), STORE_OPTIONS);
}

let contactQueue: Promise<unknown> = Promise.resolve();

function withContactLock<T>(operation: () => Promise<T>): Promise<T> {
  const result = contactQueue.then(operation);
  contactQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function writeIdentityUnlocked(identity: Identity): Promise<void> {
  await SecureStore.setItemAsync(IDENTITY_KEY, JSON.stringify(validateIdentity(identity)), STORE_OPTIONS);
}

async function readIdentityUnlocked(): Promise<Identity | null> {
  const value = await readJson(IDENTITY_KEY, 'identity');
  if (value === null) return null;
  return validateIdentity(value as Identity);
}

async function identityUnlocked(): Promise<Identity> {
  const existing = await readIdentityUnlocked();
  if (existing) return existing;
  const entropy = await Crypto.getRandomBytesAsync(32);
  const identity = generateIdentity(() => entropy);
  await writeIdentityUnlocked(identity);
  return identity;
}

export function getOrCreateIdentity() {
  return withContactLock(identityUnlocked);
}

export function getIdentity() {
  return withContactLock(readIdentityUnlocked);
}

export function saveIdentity(identity: Identity) {
  return withContactLock(() => writeIdentityUnlocked(identity));
}

export async function deleteIdentity(): Promise<void> {
  await withContactLock(() => SecureStore.deleteItemAsync(IDENTITY_KEY, STORE_OPTIONS));
}

async function saveContactUnlocked(contact: Contact): Promise<void> {
  const validContact = validateContact(contact);
  const contacts = await readContactsUnlocked();
  const existing = contacts.find(item => item.name.toLowerCase() === validContact.name.toLowerCase()
    && item.role.toLowerCase() === validContact.role.toLowerCase());
  if (existing?.secret === validContact.secret) return;
  if (existing || contacts.some(item => item.secret === validContact.secret)) {
    throw new Error('Pairing conflicts with an existing contact. Check their identity in person.');
  }
  contacts.push(validContact);
  await writeContactsUnlocked(contacts);
}

export function saveContact(contact: Contact) {
  return withContactLock(() => saveContactUnlocked(contact));
}

export async function listContacts(): Promise<Contact[]> {
  return withContactLock(readContactsUnlocked);
}

export async function getContact(name: string, role?: string): Promise<Contact | null> {
  return withContactLock(async () => {
    const contacts = await readContactsUnlocked();
    return contacts.find(contact => contact.name === name && (role === undefined || contact.role === role)) ?? null;
  });
}

export async function removeContact(name: string, role: string): Promise<boolean> {
  return withContactLock(async () => {
    const contacts = await readContactsUnlocked();
    const remaining = contacts.filter(contact => contact.name !== name || contact.role !== role);
    if (remaining.length === contacts.length) return false;
    await writeContactsUnlocked(remaining);
    return true;
  });
}

export async function clearContacts(): Promise<void> {
  await withContactLock(async () => {
    await SecureStore.deleteItemAsync(CONTACTS_KEY, STORE_OPTIONS);
  });
}

export async function createPairingPayload(name: string, role: string): Promise<string> {
  return withContactLock(async () => pairPayload(await identityUnlocked(), { name, role }));
}

export async function completePairing(qr: unknown): Promise<Contact> {
  return withContactLock(async () => {
    const contact = completePair(qr, await identityUnlocked());
    await saveContactUnlocked(contact);
    return contact;
  });
}
