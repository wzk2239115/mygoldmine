import assert from 'node:assert/strict';
import {generateKeyPairSync, sign} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {readReceiptPublicKey, verifyReceiptSignature} from '../server/receipt-signature.mjs';

test('回执签名覆盖运行身份、提交、产物摘要和所有回执字段', () => {
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  const identity = {project: 'demo', runId: 'run-1', workflowId: 'workflow-1'};
  const payload = JSON.parse('{"node":"environment","source_commit":"recorded","outputs":[{"sha256":"first"}],"__proto__":"signed"}');
  const message = Buffer.from(JSON.stringify(['goldmine-node-receipt-v1',
    identity.project, identity.runId, identity.workflowId, payload]));
  const receipt = {...payload, signature: sign(null, message, privateKey).toString('base64')};
  const context = {...identity, receipt};
  assert.equal(verifyReceiptSignature(publicKey, context), 'valid');
  assert.equal(verifyReceiptSignature(publicKey, {...context, workflowId: 'workflow-2'}), 'invalid');
  assert.equal(verifyReceiptSignature(publicKey, {...context, runId: 'run-2'}), 'invalid');
  assert.equal(verifyReceiptSignature(publicKey, {...context, project: 'other'}), 'invalid');
  for (const changed of [
    {node: 'learner'}, {source_commit: 'modified'}, {outputs: [{sha256: 'modified'}]},
    {['__proto__']: 'modified'}, {signature: 'invalid'},
  ]) {
    assert.equal(verifyReceiptSignature(publicKey, {...identity, receipt: {...receipt, ...changed}}), 'invalid');
  }
  assert.equal(verifyReceiptSignature(null, context), 'no_key');
  assert.equal(verifyReceiptSignature(publicKey, {...identity, receipt: payload}), 'unsigned');
});

test('可信公钥只接受指定文件中的 Ed25519 公钥', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-key-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const file = path.join(root, 'public.pem');
  const link = path.join(root, 'link.pem');
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  fs.writeFileSync(file, publicKey.export({type: 'spki', format: 'pem'}));
  assert.equal(readReceiptPublicKey(file)?.asymmetricKeyType, 'ed25519');
  fs.symlinkSync(file, link);
  assert.equal(readReceiptPublicKey(link), null);
  fs.writeFileSync(file, privateKey.export({type: 'pkcs8', format: 'pem'}));
  assert.equal(readReceiptPublicKey(file), null);
  fs.writeFileSync(file, 'x'.repeat(4097));
  assert.equal(readReceiptPublicKey(file), null);
  assert.equal(readReceiptPublicKey(undefined), null);
});
