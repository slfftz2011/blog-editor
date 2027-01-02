/** 运行核心库单元测试：先把 TS 模块编译到临时目录，再用 node --test 执行 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'

const outDir = '.test-dist'
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

try {
  execFileSync(
    './node_modules/.bin/esbuild',
    [
      'src/lib/version.ts',
      'src/lib/imagePaths.ts',
      'src/lib/audit.ts',
      'src/lib/storage.ts',
      'src/lib/draft.ts',
      'src/lib/secureToken.ts',
      'src/lib/frontmatter.ts',
      'src/lib/github.ts',
      'src/lib/actions.ts',
      '--bundle',
      '--format=esm',
      '--platform=node',
      '--external:yaml',
      `--outdir=${outDir}`,
      '--log-level=warning',
    ],
    { stdio: 'inherit' },
  )
  const tests = readdirSync('tests')
    .filter(f => f.endsWith('.test.mjs'))
    .map(f => `tests/${f}`)
  execFileSync(process.execPath, ['--test', ...tests], { stdio: 'inherit' })
} finally {
  rmSync(outDir, { recursive: true, force: true })
}
