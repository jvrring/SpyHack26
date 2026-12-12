import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export interface Contact {
  name: string;
  role: string;
  secret: string;
}

export interface Identity {
  publicKey: string;
  privateKey: string;
}

export interface PairingProfile {
  name: string;
  role: string;
}

export interface PairingPayload extends PairingProfile {
  v: 1;
  type: 'tradecraft.pairing';
  pubkey: string;
}

export type RandomBytes = (length: number) => Uint8Array;

const KEY_BYTES = 32;
const PAIRING_INFO = utf8ToBytes('tradecraft/qr-pairing/v1');

function assertHexKey(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${label} must be a 32-byte hexadecimal string`);
  }
  return value.toLowerCase();
}

export function assertProfile(profile: PairingProfile): PairingProfile {
  if (typeof profile?.name !== 'string' || profile.name.trim().length === 0) {
    throw new Error('Contact name must not be empty');
  }
  if (typeof profile?.role !== 'string' || profile.role.trim().length === 0) {
    throw new Error('Contact role must not be empty');
  }
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(profile.name + profile.role)) {
    throw new Error('Contact details contain control characters');
  }
  const name = profile.name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const role = profile.role.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (name.length > 120 || role.length > 120) {
    throw new Error('Contact name and role must be at most 120 characters');
  }
  return { name, role };
}

function assertIdentity(identity: Identity, checkPublicKey = true): Identity {
  const privateKey = assertHexKey(identity?.privateKey, 'Identity private key');
  const publicKey = assertHexKey(identity?.publicKey, 'Identity public key');

  if (checkPublicKey) {
    const derivedPublicKey = bytesToHex(x25519.getPublicKey(hexToBytes(privateKey)));
    if (derivedPublicKey !== publicKey) {
      throw new Error('Identity public key does not match its private key');
    }
  }

  return { publicKey, privateKey };
}

function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  const result = new Uint8Array(left.length + right.length);
  result.set(left, 0);
  result.set(right, left.length);
  return result;
}

export function validateIdentity(identity: Identity): Identity {
  return assertIdentity(identity);
}

export function generateIdentity(randomness: RandomBytes = randomBytes): Identity {
  const privateKeyBytes = randomness(KEY_BYTES);
  if (!(privateKeyBytes instanceof Uint8Array) || privateKeyBytes.length !== KEY_BYTES) {
    throw new Error('Randomness source must return 32 bytes');
  }

  const privateKey = bytesToHex(privateKeyBytes);
  const publicKey = bytesToHex(x25519.getPublicKey(privateKeyBytes));
  return { publicKey, privateKey };
}

export function pairPayload(identity: Identity, profile: PairingProfile): string {
  const validIdentity = assertIdentity(identity);
  const validProfile = assertProfile(profile);
  const payload: PairingPayload = {
    v: 1,
    type: 'tradecraft.pairing',
    name: validProfile.name,
    role: validProfile.role,
    pubkey: validIdentity.publicKey,
  };
  return JSON.stringify(payload);
}

function parsePairingPayload(qr: unknown): PairingPayload {
  let value: unknown = qr;
  if (typeof qr === 'string') {
    try {
      value = JSON.parse(qr);
    } catch {
      throw new Error('Pairing QR code is not valid JSON');
    }
  }

  if (typeof value !== 'object' || value === null) {
    throw new Error('Pairing QR code did not contain a contact payload');
  }

  const payload = value as Partial<PairingPayload>;
  if (payload.v !== 1 || payload.type !== 'tradecraft.pairing') {
    throw new Error('QR code is not a Tradecraft pairing payload');
  }

  const profile = assertProfile({ name: payload.name as string, role: payload.role as string });
  const pubkey = assertHexKey(payload.pubkey, 'Pairing public key');
  return {
    v: 1,
    type: 'tradecraft.pairing',
    name: profile.name,
    role: profile.role,
    pubkey,
  };
}

export function completePair(qr: unknown, identity: Identity): Contact {
  const remote = parsePairingPayload(qr);
  const local = assertIdentity(identity);

  if (remote.pubkey === local.publicKey) {
    throw new Error('Cannot pair a device with its own pairing payload');
  }

  const sharedSecret = x25519.getSharedSecret(
    hexToBytes(local.privateKey),
    hexToBytes(remote.pubkey),
  );
  const publicKeys = [local.publicKey, remote.pubkey].sort().map(hexToBytes);
  const transcriptSalt = sha256(concatBytes(publicKeys[0], publicKeys[1]));
  const secret = hkdf(sha256, sharedSecret, transcriptSalt, PAIRING_INFO, KEY_BYTES);

  return {
    name: remote.name,
    role: remote.role,
    secret: bytesToHex(secret),
  };
}
