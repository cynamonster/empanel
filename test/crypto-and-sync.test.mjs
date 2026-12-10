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

test('Production src/sync/crypto.ts: 4-char room code, Ephemeral ECDH + SAS, E2EE round-trip, QR & auth proof', async () => {
  const cryptoMod = await importTsModule('src/sync/crypto.ts');

  const pin = cryptoMod.generatePin();
  assert.equal(cryptoMod.isValidPin(pin), true, 'Generated 4-char room code must be valid');
  const clean = cryptoMod.normalizePin(pin);
  assert.equal(clean.length, 4, 'Normalized room code should have 4 characters');

  const roomA = await cryptoMod.deriveRoomId(pin);
  const roomB = await cryptoMod.deriveRoomId(cryptoMod.formatPin(pin).toLowerCase());
  assert.equal(roomA, roomB, 'deriveRoomId must be case-insensitive');

  // Ephemeral ECDH P-256 key agreement between Host and Second Chair
  const hostEcdh = await cryptoMod.generateEcdhKeyPair();
  const joinerEcdh = await cryptoMod.generateEcdhKeyPair();

  const hostDerived = await cryptoMod.deriveEcdhSessionAndSas({
    localPrivateKey: hostEcdh.privateKey,
    localPublicKeyB64: hostEcdh.publicKeyB64,
    remotePublicKeyB64: joinerEcdh.publicKeyB64,
    hostPeerId: 'host-1',
    joinerPeerId: 'peer-second-chair',
    roomCode: pin,
  });

  const joinerDerived = await cryptoMod.deriveEcdhSessionAndSas({
    localPrivateKey: joinerEcdh.privateKey,
    localPublicKeyB64: joinerEcdh.publicKeyB64,
    remotePublicKeyB64: hostEcdh.publicKeyB64,
    hostPeerId: 'host-1',
    joinerPeerId: 'peer-second-chair',
    roomCode: pin,
  });

  assert.equal(hostDerived.sasCode.length, 4, 'SAS verification code must be 4 digits');
  assert.equal(hostDerived.sasCode, joinerDerived.sasCode, 'Host and Joiner must derive identical 4-digit SAS');

  const hostKey = hostDerived.sessionKey;
  const peerKey = joinerDerived.sessionKey;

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

  // Wrong ECDH peer key must throw on AES-GCM authentication tag verification & produce different SAS
  const imposterEcdh = await cryptoMod.generateEcdhKeyPair();
  const imposterDerived = await cryptoMod.deriveEcdhSessionAndSas({
    localPrivateKey: imposterEcdh.privateKey,
    localPublicKeyB64: imposterEcdh.publicKeyB64,
    remotePublicKeyB64: hostEcdh.publicKeyB64,
    hostPeerId: 'host-1',
    joinerPeerId: 'peer-second-chair',
    roomCode: pin,
  });
  await assert.rejects(() => cryptoMod.decryptPayload(imposterDerived.sessionKey, encrypted));

  // Challenge-proof handshake verification (bound to peerId to block cross-peer replay)
  const challenge = cryptoMod.createAuthChallenge();
  const validProof = await cryptoMod.computeAuthProof(peerKey, challenge, 'peer-second-chair');
  assert.equal(await cryptoMod.verifyAuthProof(hostKey, challenge, validProof, 'peer-second-chair'), true);
  assert.equal(
    await cryptoMod.verifyAuthProof(hostKey, challenge, validProof, 'peer-imposter-replay'),
    false,
    'Proof bound to peer-second-chair must fail replay for a different peerId'
  );

  const badProof = await cryptoMod.computeAuthProof(imposterDerived.sessionKey, challenge, 'peer-second-chair');
  assert.equal(await cryptoMod.verifyAuthProof(hostKey, challenge, badProof, 'peer-second-chair'), false);

  // QR fragment secret proof verification
  const qrSecret = cryptoMod.generateQrSecret();
  const qrProof = await cryptoMod.computeQrProof(qrSecret, challenge, 'peer-second-chair', joinerEcdh.publicKeyB64);
  assert.equal(
    await cryptoMod.verifyQrProof(qrSecret, challenge, 'peer-second-chair', joinerEcdh.publicKeyB64, qrProof),
    true
  );
  assert.equal(
    await cryptoMod.verifyQrProof(qrSecret, challenge, 'peer-second-chair', imposterEcdh.publicKeyB64, qrProof),
    false,
    'QR proof must be bound to the joiner public key'
  );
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

test('Production src/utils/csvParser.ts: parses full MM/DD/YYYY and YYYY-MM-DD DOB values into age and birthYear', async () => {
  const csvMod = await importTsModule('src/utils/csvParser.ts');

  const usDob = csvMod.parseJurorAgeAndBirthYear('04/15/1980');
  assert.equal(usDob.birthYear, '1980');
  assert.ok(Number(usDob.age) >= 45 && Number(usDob.age) <= 47, `Unexpected calculated age: ${usDob.age}`);

  const isoDob = csvMod.parseJurorAgeAndBirthYear('1992-01-10');
  assert.equal(isoDob.birthYear, '1992');
  assert.ok(Number(isoDob.age) >= 33 && Number(isoDob.age) <= 35);

  const matrix = csvMod.parseDelimitedText(
    'Juror #,Full Name,DOB,Occupation\n14,Elena Rostova,03/22/1978,Civil Engineer'
  );
  const jurors = csvMod.mapRowsToJurors(matrix, 'case-1');
  assert.equal(jurors.length, 1);
  assert.equal(jurors[0].birthYear, '1978');
  assert.ok(Number(jurors[0].age) >= 47 && Number(jurors[0].age) <= 49);
});

test('Production src/utils/exportUtils.ts: escapes CSV formula prefixes and exports question hand-raises + Alt seats', async () => {
  const exportMod = await importTsModule('src/utils/exportUtils.ts');

  assert.equal(exportMod.sanitizeCsvCell('- hesitated on damages'), `"\'- hesitated on damages"`);
  assert.equal(exportMod.sanitizeCsvCell('=CMD()'), `"\'=CMD()"`);
  assert.equal(exportMod.sanitizeCsvCell('+ nodded strongly'), `"\'+ nodded strongly"`);
  assert.equal(exportMod.sanitizeCsvCell(-2), '-2');

  const csv = exportMod.buildJurorsCSVContent(
    [
      {
        id: 'j-1',
        caseId: 'c-1',
        jurorNumber: '10',
        fullName: 'Hannah Scott',
        status: 'alternate',
        seatNumber: 1,
        isAlternate: true,
        rating: 2,
        strikeIntent: 'strike_cause',
        strikeIntentNote: '- admitted bias',
        notes: '=watch closely',
        responses: { 'q-1': { answeredYes: true, note: 'Prior civil jury' } },
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    [{ id: 'q-1', caseId: 'c-1', text: 'Prior jury service?', order: 1, createdAt: 1 }]
  );

  assert.match(csv, /"Alt 1"/, 'CSV must distinguish Alt 1 from regular Seat 1');
  assert.match(csv, /"YES — Prior civil jury"/, 'CSV must export group question responses and notes');
  assert.match(csv, /"'- admitted bias"/, 'CSV must neutralize leading dash formula injection');
  assert.match(csv, /"'=watch closely"/, 'CSV must neutralize leading equals formula injection');
});

test('Production src/utils/qrCode.ts: encodes multi-block Version 6–10 URLs (>110 chars) without corruption', async () => {
  const qrMod = await importTsModule('src/utils/qrCode.ts');

  const longUrl =
    'https://empanel.app/#room=9f8e7d6c5b4a3210fedcba9876543210&key=A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v2';
  assert.ok(longUrl.length > 105, 'Test URL must trigger multi-block QR Version >= 6');

  const matrix = qrMod.generateQrMatrix(longUrl);
  assert.ok(matrix.length >= 41, `Expected QR Version >= 6 matrix (>=41x41), got ${matrix.length}`);
  // Top-left 7x7 finder outer corners must be dark
  assert.equal(matrix[0][0], true);
  assert.equal(matrix[0][6], true);
  assert.equal(matrix[6][0], true);
  assert.equal(matrix[6][6], true);
});

test('Production src/utils/csvParser.ts: auto-maps Supplemental Juror Questionnaire (SJQ) columns into Question responses', async () => {
  const csvMod = await importTsModule('src/utils/csvParser.ts');

  const csvText = [
    'Juror #,Full Name,Occupation,DOB,Q1: Ever been a party to a lawsuit?,Support hard caps on pain & suffering?',
    '1,Claire Henderson,Occupational Therapist,05/14/1982,No,No',
    '2,Gregory Vance,Claims Manager,11/03/1971,"Yes - 2019 subrogation dispute","Strongly favors statutory caps"',
  ].join('\n');

  const matrix = csvMod.parseDelimitedText(csvText);
  const { jurors, importedQuestions } = csvMod.parseRosterWithQuestions(matrix, 'case-civ', 1);

  assert.equal(importedQuestions.length, 2, 'Should auto-create 2 SJQ Question records');
  assert.equal(importedQuestions[0].text, 'Ever been a party to a lawsuit?');
  assert.equal(importedQuestions[1].text, 'Support hard caps on pain & suffering?');

  const q1Id = importedQuestions[0].id;
  const q2Id = importedQuestions[1].id;

  assert.equal(jurors[0].responses[q1Id].answeredYes, false);
  assert.equal(jurors[1].responses[q1Id].answeredYes, true);
  assert.equal(jurors[1].responses[q1Id].note, '2019 subrogation dispute');
  assert.equal(jurors[1].responses[q2Id].answeredYes, true);
  assert.equal(jurors[1].responses[q2Id].note, 'Strongly favors statutory caps');
});

test('Production src/data/demoCase.ts: provides complete Civil (12-juror) and Criminal (6-juror) interactive demos', async () => {
  const demoMod = await importTsModule('src/data/demoCase.ts');

  const crim = demoMod.getDemoCaseData('criminal');
  assert.equal(crim.caseData.caseType, 'criminal');
  assert.equal(crim.caseData.boxSize, 6);
  assert.equal(crim.jurors.length, 32);

  const civ = demoMod.getDemoCaseData('civil');
  assert.equal(civ.caseData.caseType, 'civil');
  assert.equal(civ.caseData.boxSize, 12);
  assert.equal(civ.caseData.alternateCount, 2);
  assert.equal(civ.jurors.length, 24);
  assert.equal(civ.questions.length, 4);
  assert.ok(civ.caseData.name.includes('Morales v. Apex'));
});

