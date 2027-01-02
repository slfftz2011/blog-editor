import YAML from 'yaml'

export interface FrontmatterResult {
  meta: Record<string, any>
  body: string
  /** YAML 语法错误或根节点非映射时的提示；此时 meta 降级为空对象，正文保持原样 */
  error?: string
}

const FM_RE = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

/**
 * 健壮解析 Hexo Front-matter：
 * - 使用 yaml 库支持嵌套对象、多行文本、转义、布尔/数字和未知字段
 * - 解析失败时保留完整原文并给出错误提示，不丢正文、不抛异常
 */
export function parseFrontmatter(content: string): FrontmatterResult {
  const match = content.match(FM_RE)
  if (!match) return { meta: {}, body: content }

  const body = content.slice(match[0].length)
  try {
    const parsed = YAML.parse(match[1])
    if (parsed === null || parsed === undefined) return { meta: {}, body }
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { meta: {}, body, error: 'Front-matter 顶层不是键值映射，已按空属性处理，正文未改动' }
    }
    return { meta: parsed as Record<string, any>, body }
  } catch (e: any) {
    return { meta: {}, body, error: `Front-matter YAML 解析失败：${e.message || e}。请先在源码中修正后再编辑属性。` }
  }
}

function isEmptyValue(v: any): boolean {
  if (v === undefined || v === null || v === '') return true
  if (Array.isArray(v)) return v.length === 0
  if (typeof v === 'object') return Object.keys(v).length === 0
  return false
}

/** 用 yaml 库序列化，自动转义特殊字符并保留未知字段/嵌套结构 */
export function stringifyFrontmatter(meta: Record<string, any>, body: string): string {
  const clean: Record<string, any> = {}
  for (const [k, v] of Object.entries(meta)) {
    if (!k.trim() || isEmptyValue(v)) continue
    clean[k] = v
  }
  if (Object.keys(clean).length === 0) return body
  const yamlText = YAML.stringify(clean, { indent: 2, lineWidth: 0 })
  return `---\n${yamlText}---\n${body}`
}

/** 将任意 YAML 值安全地展示在单行输入框中 */
export function fieldValue(v: any): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.map(fieldValue).join(', ')
  if (typeof v === 'object') return YAML.stringify(v, { flow: true, lineWidth: 0 }).trim()
  return String(v)
}

/** 将标签/分类值归一化为字符串数组 */
export function arrayValue(v: any): string[] {
  if (Array.isArray(v)) return v.map(fieldValue).filter(Boolean)
  const s = fieldValue(v)
  return s ? [s] : []
}
