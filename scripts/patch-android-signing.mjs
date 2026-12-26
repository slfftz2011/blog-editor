import { readFileSync, writeFileSync } from 'node:fs'

const GRADLE_PATH = 'android/app/build.gradle'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))

const tag = process.env.GITHUB_REF_NAME ?? ''
const versionName = tag.replace(/^v/, '') || pkg.version || '0.1.0'

// 与 src/lib/version.ts 的 versionCode 保持完全一致
const VERSION_CODE_BASE = 2_000_000_000
const STAGE_SUFFIX = { '': 999, snapshot: 10, alpha: 100, beta: 250, rc: 500, pre: 750 }

function toCode(v) {
  const m = v.replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc|pre|snapshot)[.-]?(\d+)?)?$/i)
  if (!m) return VERSION_CODE_BASE
  const base = (parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10)) * 1000
  const stage = (m[4] || '').toLowerCase()
  const n = Math.min(parseInt(m[5] || '1', 10) || 1, 89)
  const suffix = (STAGE_SUFFIX[stage] ?? 999) + (stage ? n : 0)
  return VERSION_CODE_BASE + base + suffix
}
const versionCode = toCode(versionName)

let gradle = readFileSync(GRADLE_PATH, 'utf8')
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`)

writeFileSync(GRADLE_PATH, gradle)
console.log(`Patched Version: ${versionName}, Code: ${versionCode}`)