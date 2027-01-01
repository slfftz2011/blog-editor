export interface DraftItem {
  path: string
  content: string
  savedAt: number
  isNew: boolean
  expiresAt: number
}

interface Draft {
  content: string
  savedAt: number
  isNew: boolean
}

const PREFIX = 'draft:'
const TTL = 7 * 24 * 60 * 60 * 1000

/** 草稿键加入仓库维度，防止切换仓库时草稿串扰 */
const scopedPrefix = (repoKey?: string) => (repoKey ? `${PREFIX}${repoKey}:` : PREFIX)
const key = (path: string, repoKey?: string) => scopedPrefix(repoKey) + path

export function saveDraft(path: string, content: string, isNew: boolean, repoKey?: string): void {
  try {
    localStorage.setItem(
      key(path, repoKey),
      JSON.stringify({ content, savedAt: Date.now(), isNew }),
    )
  } catch {}
}

export function loadDraft(path: string, repoKey?: string): Draft | null {
  const k = key(path, repoKey)
  try {
    const raw = localStorage.getItem(k)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    if (Date.now() - d.savedAt > TTL) {
      localStorage.removeItem(k)
      return null
    }
    return d
  } catch {
    return null
  }
}

export function clearDraft(path: string, repoKey?: string): void {
  localStorage.removeItem(key(path, repoKey))
}

/** 仅列出当前仓库的草稿 */
export function listDrafts(repoKey?: string): DraftItem[] {
  const prefix = scopedPrefix(repoKey)
  const items: DraftItem[] = []
  const now = Date.now()
  const toRemove: string[] = []

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k || !k.startsWith(prefix)) continue
    try {
      const raw = localStorage.getItem(k)
      if (!raw) continue
      const d = JSON.parse(raw) as Draft
      const expiresAt = d.savedAt + TTL
      if (now > expiresAt) {
        toRemove.push(k)
        continue
      }
      items.push({
        path: k.substring(prefix.length),
        content: d.content,
        savedAt: d.savedAt,
        isNew: d.isNew,
        expiresAt,
      })
    } catch {
      toRemove.push(k)
    }
  }

  toRemove.forEach(k => localStorage.removeItem(k))
  return items.sort((a, b) => b.savedAt - a.savedAt)
}

/** 迁移旧版无仓库维度的草稿到指定仓库命名空间 */
export function migrateLegacyDrafts(repoKey: string): void {
  const toMove: Array<[string, string]> = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k || !k.startsWith(PREFIX)) continue
    const rest = k.substring(PREFIX.length)
    // 已有仓库前缀或其他特殊键不动
    if (!rest || rest.includes(':')) continue
    const raw = localStorage.getItem(k)
    if (raw) toMove.push([k, `${PREFIX}${repoKey}:${rest}`])
  }
  for (const [from, to] of toMove) {
    const raw = localStorage.getItem(from)
    if (raw) localStorage.setItem(to, raw)
    localStorage.removeItem(from)
  }
}
