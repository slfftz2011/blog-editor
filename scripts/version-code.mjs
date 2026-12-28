/**
 * Android versionCode 单一真源（前端检查更新与 APK 构建脚本共用）。
 *
 * 阶梯：snapshot < alpha < beta < rc < pre < 正式版
 * 基线 2_000_000_000：早期预发布 APK 因正则不匹配而使用了时间戳作 versionCode
 * （约 1.79e9），抬高基线可保证正式版能正常覆盖安装，同时仍低于 Android 上限。
 */
export const VERSION_CODE_BASE = 2_000_000_000

export const STAGE_SUFFIX = Object.freeze({
  '': 999,
  snapshot: 10,
  alpha: 100,
  beta: 250,
  rc: 500,
  pre: 750,
})

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc|pre|snapshot)[.-]?(\d+)?)?$/i

export function versionCode(v) {
  const m = String(v || '').replace(/^v/, '').match(VERSION_RE)
  if (!m) return VERSION_CODE_BASE
  const base = (parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10)) * 1000
  const stage = (m[4] || '').toLowerCase()
  const n = Math.min(parseInt(m[5] || '1', 10) || 1, 89) // 各档间隔 >= 90，避免跨档
  const suffix = (STAGE_SUFFIX[stage] ?? 999) + (stage ? n : 0)
  return VERSION_CODE_BASE + base + suffix
}

export function isNewer(latest, current) {
  return versionCode(latest) > versionCode(current)
}
