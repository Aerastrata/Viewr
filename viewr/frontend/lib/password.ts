import { randomBytes, scrypt, timingSafeEqual } from 'crypto'
import { promisify } from 'util'

// Profile locks are optional, Netflix-style. We hash with scrypt (built into
// Node, no extra dependency) and store "salt:hash" hex. There is no login
// system here — a password just gates switching INTO a locked profile.
const scryptAsync = promisify(scrypt)
const KEYLEN = 64

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const derived = (await scryptAsync(password, salt, KEYLEN)) as Buffer
  return `${salt}:${derived.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const derived = (await scryptAsync(password, salt, KEYLEN)) as Buffer
  const hashBuf = Buffer.from(hash, 'hex')
  return hashBuf.length === derived.length && timingSafeEqual(hashBuf, derived)
}
