/**
 * Hachage de mots de passe PBKDF2-SHA-256 via Web Crypto (natif, rapide).
 * Pourquoi : le hachage par défaut de Better Auth (scrypt en JS pur) dépasse la
 * limite de temps CPU du plan Workers gratuit. Cloudflare plafonne PBKDF2 à
 * 100 000 itérations : c'est inférieur à la recommandation OWASP (600 000) ;
 * compromis documenté dans docs/ARCHITECTURE.md.
 */
const ITERATIONS = 100_000;
const KEY_BITS = 256;
const enc = new TextEncoder();

const toB64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, KEY_BITS),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2-sha256$${ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  const parts = hash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 1_000_000) return false;
  try {
    const expected = fromB64(parts[3]);
    const actual = await derive(password, fromB64(parts[2]), iterations);
    if (expected.length !== actual.length) return false;
    let diff = 0; // comparaison en temps constant
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ actual[i];
    return diff === 0;
  } catch {
    return false;
  }
}
