import fs from 'node:fs';
import {createPublicKey, verify} from 'node:crypto';

export function readReceiptPublicKey(file) {
  if (!file) return null;
  const limit = 4096;
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) return null;
    const buffer = Buffer.alloc(limit + 1);
    let size = 0;
    while (size < buffer.length) {
      const read = fs.readSync(fd, buffer, size, buffer.length - size, null);
      if (!read) break;
      size += read;
    }
    if (size > limit) return null;
    const pem = buffer.subarray(0, size).toString('utf8').trim();
    if (!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----$/.test(pem)) return null;
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function verifyReceiptSignature(publicKey, {project, runId, workflowId, receipt}) {
  if (!Object.hasOwn(receipt, 'signature')) return 'unsigned';
  if (publicKey?.type !== 'public' || publicKey.asymmetricKeyType !== 'ed25519') return 'no_key';

  const {signature, ...payload} = receipt;
  if (typeof signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) return 'invalid';
  const bytes = Buffer.from(signature, 'base64');
  if (bytes.length !== 64 || bytes.toString('base64') !== signature) return 'invalid';

  const message = Buffer.from(JSON.stringify(['goldmine-node-receipt-v1', project, runId, workflowId, payload]), 'utf8');
  return verify(null, message, publicKey, bytes) ? 'valid' : 'invalid';
}
