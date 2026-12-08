import assert from 'node:assert/strict';
import {
  createPublicKey, decapsulate, encapsulate, generateKeyPairSync, sign, verify,
} from 'node:crypto';
import { test } from 'node:test';

// This is an offline runtime check, not an Interego envelope or signature format.
// Run explicitly on Node 24.7 or later. It must fail, not skip, on older runtimes.
test('ML-DSA-65 verifies an exact synthetic receipt after public-key import', () => {
  const receipt = Buffer.from('Interego PQ migration: synthetic receipt v1', 'utf8');
  const { privateKey, publicKey } = generateKeyPairSync('ml-dsa-65');
  const imported = createPublicKey({ key: publicKey.export({ format: 'der', type: 'spki' }), format: 'der', type: 'spki' });
  const signature = sign(null, receipt, privateKey);
  assert.equal(signature.length, 3309);
  assert.equal(verify(null, receipt, imported, signature), true);
  assert.equal(verify(null, Buffer.concat([receipt, Buffer.from('!')]), imported, signature), false);
  const other = generateKeyPairSync('ml-dsa-65').publicKey;
  assert.equal(verify(null, receipt, other, signature), false);
});

test('ML-KEM-768 yields the same secret for the intended recipient', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ml-kem-768');
  const imported = createPublicKey({ key: publicKey.export({ format: 'der', type: 'spki' }), format: 'der', type: 'spki' });
  const { sharedKey, ciphertext } = encapsulate(imported);
  assert.equal(ciphertext.length, 1088);
  assert.equal(sharedKey.length, 32);
  assert.deepEqual(decapsulate(privateKey, ciphertext), sharedKey);
  const other = generateKeyPairSync('ml-kem-768').privateKey;
  assert.notDeepEqual(decapsulate(other, ciphertext), sharedKey);
});
