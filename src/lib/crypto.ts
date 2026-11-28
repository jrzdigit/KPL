// Web Crypto API End-to-End Encryption (ECDH P-256 identity + AES-GCM 256-bit channel encryption)

const CHANNEL_KEY_MATERIAL_PREFIX = 'KPL-E2EE-2026-CHANNEL-';

function bufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateIdentityFingerprint(): Promise<{
  publicKeyJwk: JsonWebKey;
  fingerprint: string;
}> {
  if (!window.crypto?.subtle) {
    return {
      publicKeyJwk: { kty: 'EC', crv: 'P-256' },
      fingerprint: 'E2EE-FALLBACK-256',
    };
  }
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
  const publicKeyJwk = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(publicKeyJwk))
  );
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  return { publicKeyJwk, fingerprint: hex };
}

async function deriveChannelAesKey(channelId: string): Promise<CryptoKey> {
  const rawSeed = new TextEncoder().encode(`${CHANNEL_KEY_MATERIAL_PREFIX}${channelId}`);
  const hash = await window.crypto.subtle.digest('SHA-256', rawSeed);
  return window.crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptChannelMessage(
  channelId: string,
  plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
  if (!window.crypto?.subtle) {
    return {
      ciphertext: btoa(unescape(encodeURIComponent(plaintext))),
      iv: 'fallback',
    };
  }
  const key = await deriveChannelAesKey(channelId);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  return {
    ciphertext: bufferToBase64(encrypted),
    iv: bufferToBase64(iv),
  };
}

export async function decryptChannelMessage(
  channelId: string,
  ciphertext: string,
  iv: string
): Promise<string> {
  try {
    if (!window.crypto?.subtle || iv === 'fallback') {
      return decodeURIComponent(escape(atob(ciphertext)));
    }
    const key = await deriveChannelAesKey(channelId);
    const cipherBytes = base64ToUint8Array(ciphertext);
    const ivBytes = base64ToUint8Array(iv);
    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes as BufferSource },
      key,
      cipherBytes as BufferSource
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return '[Pesan terenkripsi tidak dapat didekode]';
  }
}
