/**
 * 本地凭据加密模块（P0-1）
 *
 * 目标：避免 PAT 以明文形式落在 localStorage。
 * 做法：用 Web Crypto 的 AES-GCM 加密 token，密钥由 PBKDF2 从
 *      「应用内固定口令 + 设备随机 salt」派生，密文与 salt 分开存储。
 *
 * 安全边界说明：纯前端、无后端、无用户登录口令的场景下，密钥材料最终仍在本机，
 * 因此本模块能防住「直接翻阅/导出 localStorage 看到明文 token」以及随意的脚本抓取，
 * 但无法防御同源下的恶意脚本在运行时调用本模块。要彻底解决需 OAuth Device Flow + 后端，
 * 属于后续规划。真正降低账号风险的核心仍是「缩小 PAT 权限 + 设置过期时间」。
 */

const SALT_KEY = 'blog-editor-secure-salt'
const CIPHER_KEY = 'blog-editor-secure-token'
const SLOT_PREFIX = 'blog-editor-secure-token::'

/** 仓库独立凭据键；不传 id 时使用旧版单槽位键 */
function tokenKey(id?: string): string {
  return id ? `${SLOT_PREFIX}${id}` : CIPHER_KEY
}
// 应用内固定口令：非机密，作用是让 localStorage 里单独出现的 salt 不能直接用于解密
const APP_SECRET = 'blog-editor::local-credential::v1'
const PBKDF2_ITERATIONS = 120_000

function bytesToB64(bytes: Uint8Array): string {
  let bin = ''
  bytes.forEach(b => (bin += String.fromCharCode(b)))
  return btoa(bin)
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function getCrypto(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('当前环境不支持 Web Crypto，无法安全存储凭据')
  }
  return crypto.subtle
}

/** 读取或创建设备级随机 salt */
function getSalt(): Uint8Array {
  let saltB64 = localStorage.getItem(SALT_KEY)
  if (!saltB64) {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    saltB64 = bytesToB64(salt)
    localStorage.setItem(SALT_KEY, saltB64)
  }
  return b64ToBytes(saltB64)
}

/** 由固定口令 + salt 派生 AES-GCM 密钥 */
async function deriveKey(salt: Uint8Array): Promise<CryptoKey> {
  const subtle = getCrypto()
  const material = await subtle.importKey(
    'raw',
    new TextEncoder().encode(APP_SECRET),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** 加密 token 并写入 localStorage；空 token 直接清除对应槽位密文 */
export async function storeToken(token: string, id?: string): Promise<void> {
  const k = tokenKey(id)
  if (!token || !token.trim()) {
    localStorage.removeItem(k)
    return
  }
  const subtle = getCrypto()
  const salt = getSalt()
  const key = await deriveKey(salt)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(token.trim()),
  )
  // 存 12 字节 IV + 密文，整体 base64
  const payload = new Uint8Array(iv.length + cipher.byteLength)
  payload.set(iv, 0)
  payload.set(new Uint8Array(cipher), iv.length)
  localStorage.setItem(k, bytesToB64(payload))
}

/** 读取并解密 token；无密文或解密失败返回空串 */
export async function loadToken(id?: string): Promise<string> {
  const cipherB64 = localStorage.getItem(tokenKey(id))
  if (!cipherB64) return ''
  try {
    const subtle = getCrypto()
    const salt = getSalt()
    const key = await deriveKey(salt)
    const payload = b64ToBytes(cipherB64)
    const iv = payload.slice(0, 12)
    const data = payload.slice(12)
    const plain = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      data as BufferSource,
    )
    return new TextDecoder().decode(plain)
  } catch {
    // 密文损坏或密钥不匹配（如用户清了 salt）：视为未登录
    return ''
  }
}

/** 删除单个仓库的加密凭据 */
export function removeStoredToken(id: string): void {
  localStorage.removeItem(tokenKey(id))
}

/** 彻底清除全部本地凭据（所有仓库密文 + salt） */
export function clearStoredToken(): void {
  const toRemove: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k === CIPHER_KEY || k === SALT_KEY || k?.startsWith(SLOT_PREFIX)) toRemove.push(k)
  }
  toRemove.forEach(k => localStorage.removeItem(k))
}

/** 是否存在已存储的凭据（不限定仓库时检查任意槽位） */
export function hasStoredToken(id?: string): boolean {
  if (id !== undefined) return !!localStorage.getItem(tokenKey(id))
  if (localStorage.getItem(CIPHER_KEY)) return true
  for (let i = 0; i < localStorage.length; i++) {
    if (localStorage.key(i)?.startsWith(SLOT_PREFIX)) return true
  }
  return false
}
