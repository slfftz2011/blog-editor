/**
 * 版本号解析与比较，统一复用 scripts/version-code.mjs
 * （前端检查更新与 Gradle 构建脚本的单一真源）。
 */
export { versionCode, isNewer } from '../../scripts/version-code.mjs'
