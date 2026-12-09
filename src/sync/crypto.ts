// Client-Side Cryptographic Utilities for Empanel Zero-Knowledge E2EE Sync
// Uses native WebCrypto CSPRNG & AES-256-GCM exclusively (no Math.random or custom JS cipher fallbacks).
//
// Pairing Code Design (12-char Crockford Base32: XXXX-YYYY-ZZZZ):
// - First 4 chars (XXXX, 20 bits): Public room routing prefix -> deriveRoomId() hashes ONLY XXXX.
// - Last 8 chars (YYYYZZZZ, 40 bits): Secret key material -> NEVER enters roomId; combined with
//   XXXX as salt into 210,000-iteration PBKDF2-HMAC-SHA256 to derive the 256-bit AES-GCM key.
// As a result, observing `/api/relay?room=<roomId>` reveals zero bits of the key secret.

// Exact 32-character unambiguous alphabet (24 letters excluding I & O + 8 digits excluding 0 & 1 = 32 = 2^5 -> zero modulo bias)
export const PIN_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ROOM_KDF_DOMAIN = 'empanel-zk-room-v2';
const KEY_KDF_DOMAIN = 'empanel-zk-aes256gcm-v2';
const PBKDF2_ITERATIONS = 210000;

export const PIN_LENGTH = 12; // 4 room locator chars + 8 secret key chars

export type EmpanelKey = CryptoKey;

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

/**
 * Strips whitespace and hyphens and normalizes to uppercase.
 */
export function normalizePin(pin: string): string {
  return pin.replace(/[\s-]/g, '').toUpperCase();
}

/**
 * Generates an unbiased 12-character pairing code (e.g. "K7MP-Q9WX-3F2B").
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
 * Formats a normalized 12-character code into readable groups of 4 ("XXXX-YYYY-ZZZZ").
 */
export function formatPin(pin: string): string {
  const clean = normalizePin(pin);
  if (clean.length <= 4) return clean;
  if (clean.length <= 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

/**
 * Validates whether a pairing code is a valid 12-character Crockford Base32 session code.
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
 * Derives the public WebSocket room identifier ONLY from the first 4 characters of the code.
 * The remaining 8 secret key characters are never included in the room hash, ensuring the
 * signaling relay cannot invert `roomId` to recover the encryption key.
 */
export async function deriveRoomId(pin: string): Promise<string> {
  const clean = normalizePin(pin);
  if (!isValidPin(clean)) {
    throw new Error('Invalid pairing code');
  }
  const c = getWebCrypto();
  const roomPrefix = clean.slice(0, 4);
  const data = new TextEncoder().encode(`${ROOM_KDF_DOMAIN}:${roomPrefix}`);
  const hashBuffer = await c.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray
    .slice(0, 16)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Derives a non-extractable 256-bit AES-GCM key from the 8-character secret suffix,
 * domain-separated and salted with the 4-character room prefix via 210,000 rounds of PBKDF2-SHA256.
 */
export async function deriveKeyFromPin(pin: string): Promise<EmpanelKey> {
  const clean = normalizePin(pin);
  if (!isValidPin(clean)) {
    throw new Error('Invalid pairing code');
  }
  const c = getWebCrypto();
  const roomPrefix = clean.slice(0, 4);
  const secretSuffix = clean.slice(4); // 40 bits of key entropy unseen by relay

  const secretBytes = new TextEncoder().encode(secretSuffix);
  const perRoomSalt = new TextEncoder().encode(`${KEY_KDF_DOMAIN}:${roomPrefix}`);

  const keyMaterial = await c.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return c.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: perRoomSalt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptedEnvelope {
  iv: string; // Base64 12-byte random IV
  ciphertext: string; // Base64 AES-256-GCM ciphertext + 128-bit auth tag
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
