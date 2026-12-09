// Empirical integration & unit tests importing actual production modules from src/ via esbuild
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

// Provide browser globals for production modules executed under Node
globalThis.window = globalThis;
if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}
if (!globalThis.btoa) {
  globalThis.btoa = (str) => Buffer.from(str, 'binary').toString('base64');
}
if (!globalThis.atob) {
  globalThis.atob = (b64) => Buffer.from(b64, 'base64').toString('binary');
}

async function importTsModule(relPath) {
  const absPath = path.join(repoRoot, relPath);
  const result = await esbuild.build({
    entryPoints: [absPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
  });
  const code = result.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  return import(dataUrl);
}

test('Production src/sync/crypto.ts: PIN generation, room derivation, E2EE round-trip & auth proof', async () => {
  const cryptoMod = await importTsModule('src/sync/crypto.ts');

  const pin = cryptoMod.generatePin();
  assert.equal(cryptoMod.isValidPin(pin), true, 'Generated PIN must be valid');
  const clean = cryptoMod.normalizePin(pin);
  assert.ok(clean.length >= 6, 'Normalized PIN should have >= 6 characters');

  const roomA = await cryptoMod.deriveRoomId(pin);
  const roomB = await cryptoMod.deriveRoomId(cryptoMod.formatPin(pin).toLowerCase());
  assert.equal(roomA, roomB, 'deriveRoomId must be case- and dash-insensitive');

  const hostKey = await cryptoMod.deriveKeyFromPin(pin);
  const peerKey = await cryptoMod.deriveKeyFromPin(cryptoMod.formatPin(pin).toLowerCase());

  const payload = {
    id: 'juror-14',
    jurorNumber: '14',
    fullName: 'Robert Sterling',
    notes: 'Expressed strong bias against insurance carriers',
    rating: -2,
    responses: { 'q-1': { answeredYes: true, note: 'Had knee surgery in 2021' } },
  };

  const encrypted = await cryptoMod.encryptPayload(hostKey, payload);
  assert.notEqual(encrypted.ciphertext, JSON.stringify(payload));
  const decrypted = await cryptoMod.decryptPayload(peerKey, encrypted);
  assert.deepEqual(decrypted, payload);

  // Wrong key must throw on AES-GCM authentication tag verification
  let otherPin = cryptoMod.generatePin();
  while (cryptoMod.normalizePin(otherPin) === clean) {
    otherPin = cryptoMod.generatePin();
  }
  const imposterKey = await cryptoMod.deriveKeyFromPin(otherPin);
  await assert.rejects(() => cryptoMod.decryptPayload(imposterKey, encrypted));

  // Challenge-proof handshake verification
  const challenge = cryptoMod.createAuthChallenge();
  const validProof = await cryptoMod.computeAuthProof(peerKey, challenge);
  assert.equal(await cryptoMod.verifyAuthProof(hostKey, challenge, validProof), true);

  const badProof = await cryptoMod.computeAuthProof(imposterKey, challenge);
  assert.equal(await cryptoMod.verifyAuthProof(hostKey, challenge, badProof), false);
});

test('Production src/types/index.ts: isJurorEliminated covers struck, cause_granted, AND hardship dismissed', async () => {
  const typesMod = await importTsModule('src/types/index.ts');

  assert.equal(typesMod.isJurorEliminated('active'), false);
  assert.equal(typesMod.isJurorEliminated('seated'), false);
  assert.equal(typesMod.isJurorEliminated('alternate'), false);
  assert.equal(typesMod.isJurorEliminated('cause_denied'), false);

  assert.equal(typesMod.isJurorEliminated('struck_plaintiff'), true);
  assert.equal(typesMod.isJurorEliminated('struck_defense'), true);
  assert.equal(typesMod.isJurorEliminated('cause_granted'), true);
  assert.equal(typesMod.isJurorEliminated('dismissed'), true, 'Hardship-dismissed jurors must be treated as eliminated');
});

test('Production src/sync/syncSession.ts: deduplicates identical __mid mutations across dual transports', async () => {
  const { SyncSession } = await importTsModule('src/sync/syncSession.ts');

  const received = [];
  const whispers = [];
  const session = new SyncSession({
    onMutationReceived: (m) => received.push(m),
    onWhisperReceived: (w) => whispers.push(w),
  });

  const duplicateStrike = {
    type: 'RECORD_STRIKE',
    strike: { id: 's-1', jurorId: 'j-1', side: 'defense', round: 1 },
    __mid: 'peerA-1700000000-1',
    __sender: 'peerA',
  };

  // Deliver twice (simulating simultaneous WebSocket Relay + WebRTC DataChannel arrival)
  session['processIncomingMutation'](duplicateStrike);
  session['processIncomingMutation'](duplicateStrike);
  assert.equal(received.length, 1, 'Duplicate __mid strike mutation must only be processed once');

  // Self-echoed packet from same peerId must be ignored
  const selfId = session.getPeerId();
  session['processIncomingMutation']({
    type: 'SET_ACTIVE_QUESTION',
    questionId: 'q-1',
    __mid: `${selfId}-1700000000-2`,
    __sender: selfId,
  });
  assert.equal(received.length, 1, 'Self-originated mutation must be ignored');

  // Incoming whisper deduplication
  const whisperPacket = {
    type: 'WHISPER',
    message: { id: 'w-1', sender: 'host', text: 'Ask #4 about bias', timestamp: Date.now() },
    __mid: 'peerA-1700000000-3',
    __sender: 'peerA',
  };
  session['processIncomingMutation'](whisperPacket);
  session['processIncomingMutation'](whisperPacket);
  assert.equal(whispers.length, 1, 'Duplicate whisper delivery must only fire once');
});

test('Production dist/sw.js: build precaches all hashed JS and CSS bundles for offline courtroom reload', () => {
  const distAssetsDir = path.join(repoRoot, 'dist', 'assets');
  const distSwPath = path.join(repoRoot, 'dist', 'sw.js');
  assert.equal(fs.existsSync(distSwPath), true, 'dist/sw.js must exist after build');

  const swContent = fs.readFileSync(distSwPath, 'utf8');
  assert.doesNotMatch(swContent, /empanel-pwa-v1/, 'CACHE_NAME must use build-specific content hash');

  const builtFiles = fs.readdirSync(distAssetsDir);
  assert.ok(builtFiles.some((f) => f.endsWith('.js')), 'Must have hashed JS chunks in dist/assets');
  assert.ok(builtFiles.some((f) => f.endsWith('.css')), 'Must have hashed CSS chunk in dist/assets');

  for (const assetFile of builtFiles) {
    assert.ok(
      swContent.includes(`/assets/${assetFile}`),
      `dist/sw.js PRECACHE_ASSETS must include /assets/${assetFile}`
    );
  }
});
