// Client-Side Cryptographic Utilities for Empanel Zero-Knowledge E2EE Sync
// Uses native WebCrypto CSPRNG, Ephemeral ECDH (P-256), HKDF-SHA256 & AES-256-GCM exclusively.
//
// Pairing Design (4-Char Room Code + Ephemeral ECDH + 4-Digit SAS):
// - 4-char unambiguous Crockford Base32 room code (XXXX, 20 bits): used ONLY to locate the signaling room.
// - Ephemeral ECDH P-256 key exchange: both peers derive a non-extractable 256-bit AES-GCM session key
//   plus a 4-digit Short Authentication String (SAS, e.g. "4829") bound to both public keys and peer IDs.
// - QR / direct links optionally carry an 80-bit `#join=XXXX&qr=...` fragment secret for 0-tap approval.

// Exact 32-character unambiguous alphabet (24 letters excluding I & O + 8 digits excluding 0 & 1 = 32 = 2^5 -> zero modulo bias)
export const PIN_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ROOM_KDF_DOMAIN = 'empanel-zk-room-v3';
const ECDH_KEY_INFO_PREFIX = 'empanel-ecdh-aes256gcm-v3';
const ECDH_SAS_INFO_PREFIX = 'empanel-ecdh-sas-v3';

export const PIN_LENGTH = 4; // 4-character room code (XXXX)
export const QR_SECRET_LENGTH = 16; // 80-bit URL-fragment token for 0-tap QR auto-approval

export type EmpanelKey = CryptoKey;

export interface EcdhKeyPairMaterial {
  privateKey: CryptoKey;
  publicKeyB64: string;
}

export interface DerivedEcdhSession {
  sessionKey: EmpanelKey;
  sasCode: string; // 4-digit verification code ("0000"-"9999")
}

function getWebCrypto(): Crypto {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!c || typeof c.getRandomValues !== 'function' || !c.subtle) {
    throw new Error(
      'Secure WebCrypto API is unavailable. Please access Empanel over HTTPS or localhost.'
    );
  }
  return c;
}

function getSecureRandomBytes(len: number): Uint8Array {
  const c = getWebCrypto();
  const bytes = new Uint8Array(len);
  c.getRandomValues(bytes);
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Strips whitespace and hyphens and normalizes to uppercase.
 */
export function normalizePin(pin: string): string {
  return pin.replace(/[\s-]/g, '').toUpperCase();
}

/**
 * Generates an unbiased 4-character room code (e.g. "K7M9").
 * Because PIN_CHARSET.length === 32 (2^5), `bytes[i] & 31` has strictly zero modulo bias.
 */
export function generatePin(): string {
  const values = getSecureRandomBytes(PIN_LENGTH);
  let code = '';
  for (let i = 0; i < PIN_LENGTH; i++) {
    code += PIN_CHARSET[values[i] & 31];
  }
  return code;
}

/**
 * Generates an 80-bit random QR auto-approval token using PIN_CHARSET.
 */
export function generateQrSecret(): string {
  const values = getSecureRandomBytes(QR_SECRET_LENGTH);
  let token = '';
  for (let i = 0; i < QR_SECRET_LENGTH; i++) {
    token += PIN_CHARSET[values[i] & 31];
  }
  return token;
}

/**
 * Formats a normalized 4-character room code (uppercase).
 */
export function formatPin(pin: string): string {
  return normalizePin(pin).slice(0, PIN_LENGTH);
}

/**
 * Validates whether a room code is a valid 4-character Crockford Base32 code.
 */
export function isValidPin(pin: string): boolean {
  const clean = normalizePin(pin);
  if (clean.length !== PIN_LENGTH) return false;
  for (const ch of clean) {
    if (!PIN_CHARSET.includes(ch)) return false;
  }
  return true;
}

/**
 * Derives the public WebSocket room identifier from the 4-character room code.
 */
export async function deriveRoomId(pin: string): Promise<string> {
  const clean = normalizePin(pin);
  if (!isValidPin(clean)) {
    throw new Error('Invalid 4-character room code');
  }
  const c = getWebCrypto();
  const data = new TextEncoder().encode(`${ROOM_KDF_DOMAIN}:${clean}`);
  const hashBuffer = await c.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray
    .slice(0, 16)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates an ephemeral ECDH P-256 keypair and exports the uncompressed public key as Base64.
 */
export async function generateEcdhKeyPair(): Promise<EcdhKeyPairMaterial> {
  const c = getWebCrypto();
  const keyPair = await c.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const rawPub = await c.subtle.exportKey('raw', keyPair.publicKey);
  return {
    privateKey: keyPair.privateKey,
    publicKeyB64: arrayBufferToBase64(rawPub),
  };
}

/**
 * Derives a pairwise non-extractable 256-bit AES-GCM session key and a 4-digit SAS verification
 * code from an ephemeral ECDH P-256 exchange, bound to the room code, peer IDs, and public keys.
 */
export async function deriveEcdhSessionAndSas(params: {
  localPrivateKey: CryptoKey;
  localPublicKeyB64: string;
  remotePublicKeyB64: string;
  hostPeerId: string;
  joinerPeerId: string;
  roomCode: string;
}): Promise<DerivedEcdhSession> {
  const c = getWebCrypto();
  const remotePubKey = await c.subtle.importKey(
    'raw',
    base64ToArrayBuffer(params.remotePublicKeyB64),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await c.subtle.deriveBits(
    { name: 'ECDH', public: remotePubKey },
    params.localPrivateKey,
    256
  );

  const hkdfKey = await c.subtle.importKey('raw', sharedBits, 'HKDF', false, [
    'deriveKey',
    'deriveBits',
  ]);

  const sortedPubs = [params.localPublicKeyB64, params.remotePublicKeyB64].sort().join('|');
  const cleanRoom = normalizePin(params.roomCode);
  const transcript = `${cleanRoom}|${params.hostPeerId}|${params.joinerPeerId}|${sortedPubs}`;
  const saltBytes = new TextEncoder().encode(`salt:${cleanRoom}`);

  const sessionKey = await c.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes,
      info: new TextEncoder().encode(`${ECDH_KEY_INFO_PREFIX}:${transcript}`),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const sasBits = await c.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes,
      info: new TextEncoder().encode(`${ECDH_SAS_INFO_PREFIX}:${transcript}`),
    },
    hkdfKey,
    32
  );
  const sasNum = new DataView(sasBits).getUint32(0, false) % 10000;
  const sasCode = String(sasNum).padStart(4, '0');

  return { sessionKey, sasCode };
}

/**
 * Computes a SHA-256 proof binding the QR fragment secret to the peer's ephemeral public key and challenge.
 */
export async function computeQrProof(
  qrSecret: string,
  challenge: string,
  peerId: string,
  publicKeyB64: string
): Promise<string> {
  const c = getWebCrypto();
  const payload = `${qrSecret}|${challenge}|${peerId}|${publicKeyB64}`;
  const digest = await c.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verifies a QR proof in constant time.
 */
export async function verifyQrProof(
  qrSecret: string,
  challenge: string,
  peerId: string,
  publicKeyB64: string,
  providedProof: string
): Promise<boolean> {
  if (!qrSecret || !providedProof) return false;
  const expected = await computeQrProof(qrSecret, challenge, peerId, publicKeyB64);
  if (expected.length !== providedProof.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ providedProof.charCodeAt(i);
  }
  return diff === 0;
}

export interface EncryptedEnvelope {
  iv: string; // Base64 12-byte random IV
  ciphertext: string; // Base64 AES-256-GCM ciphertext + 128-bit auth tag
}

/**
 * Encrypts a JSON-serializable payload with WebCrypto AES-256-GCM and a fresh 96-bit CSPRNG IV.
 */
export async function encryptPayload<T>(key: EmpanelKey, data: T): Promise<EncryptedEnvelope> {
  const c = getWebCrypto();
  const iv = getSecureRandomBytes(12);
  const encodedData = new TextEncoder().encode(JSON.stringify(data));

  const encryptedBuffer = await c.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encodedData
  );

  return {
    iv: arrayBufferToBase64(iv),
    ciphertext: arrayBufferToBase64(encryptedBuffer),
  };
}

/**
 * Decrypts and authenticates an EncryptedEnvelope with WebCrypto AES-256-GCM.
 */
export async function decryptPayload<T>(key: EmpanelKey, envelope: EncryptedEnvelope): Promise<T> {
  const c = getWebCrypto();
  const iv = new Uint8Array(base64ToArrayBuffer(envelope.iv));
  const ciphertextBuffer = base64ToArrayBuffer(envelope.ciphertext);

  const decryptedBuffer = await c.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertextBuffer
  );

  const decoded = new TextDecoder().decode(decryptedBuffer);
  return JSON.parse(decoded) as T;
}

/**
 * Creates a one-time 256-bit cryptographic nonce challenge for peer authentication.
 */
export function createAuthChallenge(): string {
  const bytes = getSecureRandomBytes(32);
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes an authenticated challenge-response proof bound to the peer's session challenge.
 */
export async function computeAuthProof(
  key: EmpanelKey,
  challenge: string,
  peerId?: string
): Promise<string> {
  const envelope = await encryptPayload(key, {
    challenge,
    peerId: peerId || '',
    timestamp: Date.now(),
  });
  return JSON.stringify(envelope);
}

/**
 * Verifies an authentication proof against a specific one-time challenge and optional peerId.
 */
export async function verifyAuthProof(
  key: EmpanelKey,
  expectedChallenge: string,
  proofString: string,
  expectedPeerId?: string
): Promise<boolean> {
  try {
    const envelope: EncryptedEnvelope = JSON.parse(proofString);
    const data = await decryptPayload<{ challenge: string; peerId?: string; timestamp: number }>(
      key,
      envelope
    );
    if (data.challenge !== expectedChallenge) return false;
    if (expectedPeerId && data.peerId && data.peerId !== expectedPeerId) return false;
    return Math.abs(Date.now() - data.timestamp) < 60000;
  } catch {
    return false;
  }
}
