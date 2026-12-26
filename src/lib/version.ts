/**
 * 版本号解析与比较。
 * 必须与 scripts/patch-android-signing.mjs 中的 toCode 保持完全一致。
 * 阶梯：snapshot < alpha < beta < rc < pre < 正式版
 *
 * 基线 2_000_000_000：早期预发布 APK 因正则不匹配而使用了时间戳作 versionCode
 * （约 1.79e9），抬高基线可保证正式版能正常覆盖安装，同时仍低于 Android 上限。
 */
const VERSION_CODE_BASE = 2_000_000_000

const STAGE_SUFFIX: Record<string, number> = {
  '': 999,
  snapshot: 10,
  alpha: 100,
  beta: 250,
  rc: 500,
  pre: 750,
}

export function versionCode(v: string): number {
  const m = v.replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc|pre|snapshot)[.-]?(\d+)?)?$/i)
  if (!m) return VERSION_CODE_BASE

  const base = (parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10)) * 1000
  const stage = (m[4] || '').toLowerCase()
  const n = Math.min(parseInt(m[5] || '1', 10) || 1, 89) // 各档间隔 >= 90，避免跨档
  const suffix = (STAGE_SUFFIX[stage] ?? 999) + (stage ? n : 0)

  return VERSION_CODE_BASE + base + suffix
}

export function isNewer(latest: string, current: string): boolean {
  return versionCode(latest) > versionCode(current)
}
