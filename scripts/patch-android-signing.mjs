import { readFileSync, writeFileSync } from 'node:fs'
import { versionCode } from './version-code.mjs'

const GRADLE_PATH = 'android/app/build.gradle'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))

const tag = process.env.GITHUB_REF_NAME ?? ''
const versionName = tag.replace(/^v/, '') || pkg.version || '0.1.0'
const code = versionCode(versionName)

let gradle = readFileSync(GRADLE_PATH, 'utf8')
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${code}`)
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`)

writeFileSync(GRADLE_PATH, gradle)
console.log(`Patched Version: ${versionName}, Code: ${code}`)
