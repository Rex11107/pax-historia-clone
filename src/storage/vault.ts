// Cassaforte della chiave API (corte 09, capo 4). Prima stava in chiaro nelle impostazioni. Ora si salva solo cifrata:
//  - nell'app Android con una chiave AES dell'Android Keystore, che non esce mai dal dispositivo (VaultPlugin.java);
//  - nel browser, o se il Keystore non risponde, con una chiave AES-GCM di WebCrypto non esportabile, custodita in IndexedDB.
// Se il testo cifrato non si apre più (dati ripristinati su un altro telefono) la chiave si reinserisce: non si torna mai al chiaro.

import { Capacitor, registerPlugin } from '@capacitor/core';

export interface Sealed { v: 1; by: 'keystore' | 'web'; iv: string; data: string }
/** Chi cifra davvero. */
export interface Locker { by: Sealed['by']; seal(text: string): Promise<{ iv: string; data: string }>; open(x: { iv: string; data: string }): Promise<string> }

interface VaultNative { seal(o: { text: string }): Promise<{ iv: string; data: string }>; open(o: { iv: string; data: string }): Promise<{ text: string }> }
const native = registerPlugin<VaultNative>('Vault');
const keystore: Locker = { by: 'keystore', seal: (text) => native.seal({ text }), open: async (x) => (await native.open({ iv: x.iv, data: x.data })).text };

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Cassaforte WebCrypto; `load` dà la chiave del dispositivo (creandola la prima volta). */
export function webLocker(load: () => Promise<CryptoKey>): Locker {
  return {
    by: 'web',
    seal: async (text) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      return { iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await load(), new TextEncoder().encode(text))) };
    },
    open: async (x) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(x.iv) }, await load(), unb64(x.data))),
  };
}
export const newWebKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

/** La chiave WebCrypto vive in un suo IndexedDB: un oggetto non esportabile, mai il suo contenuto. */
async function deviceKey(): Promise<CryptoKey> {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('regnum-vault', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  try {
    const get = () => new Promise<CryptoKey | undefined>((ok, no) => { const r = db.transaction('keys').objectStore('keys').get('aes'); r.onsuccess = () => ok(r.result as CryptoKey | undefined); r.onerror = () => no(r.error); });
    const old = await get();
    if (old) return old;
    const key = await newWebKey();
    await new Promise<void>((ok, no) => { const t = db.transaction('keys', 'readwrite'); t.objectStore('keys').put(key, 'aes'); t.oncomplete = () => ok(); t.onerror = () => no(t.error); });
    return key;
  } finally { db.close(); }
}

const web = webLocker(deviceKey);
const lockers = (): Locker[] => (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' ? [keystore, web] : [web]);

/** Cifra con la prima cassaforte che risponde, e controlla subito che si riapra. Lancia un errore se nessuna funziona. */
export async function sealText(text: string, list: Locker[] = lockers()): Promise<Sealed> {
  let last: unknown;
  for (const l of list) {
    try {
      const x = await l.seal(text);
      if ((await l.open(x)) !== text) throw new Error('verifica fallita');
      return { v: 1, by: l.by, iv: x.iv, data: x.data };
    } catch (e) { last = e; }
  }
  throw new Error(`cifratura non disponibile (${(last as Error)?.message ?? last})`);
}
/** Apre un testo cifrato; null se su questo dispositivo non si può. */
export async function openText(x: Sealed, list: Locker[] = lockers()): Promise<string | null> {
  const l = list.find((y) => y.by === x.by);
  if (!l) return null;
  try { return await l.open(x); } catch { return null; }
}
