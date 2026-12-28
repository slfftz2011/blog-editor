import { useEffect, useMemo, useRef } from 'react'
import mermaid from 'mermaid'
import type { RepoConfig } from '../types'
import { createMarkdown } from '../lib/markdown'
import { sanitizeHtml, escapeHtml } from '../lib/sanitize'
import { imageUrlMatchPrefix, trimSlashes, rawFileBase, buildImageFallbackChain, isRawImageUrl } from '../lib/imagePaths'

// P0-2: strict 阻止 Mermaid 图表内嵌 HTML/JS 执行
mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'strict' })
let mermaidCounter = 0

interface Props {
  config: RepoConfig
  content: string
  pendingImages?: { id: string; base64: string }[]
}

export default function MarkdownPreview({ config, content, pendingImages = [] }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // P0-2: markdown-it 开启 html:true，注入 DOM 前必须消毒
  const html = useMemo(
    () => sanitizeHtml(createMarkdown(config).render(content)),
    [config, content],
  )

  useEffect(() => {
    const root = ref.current
    if (!root) return

    // 1. 提取纯域名：即使用户填了 https://xxx.github.io/blog，也强行只取 https://xxx.github.io
    let origin = ''
    if (config.pagesBaseUrl) {
      try {
        origin = new URL(config.pagesBaseUrl).origin
      } catch {
        const m = config.pagesBaseUrl.match(/^(https?:\/\/[^/]+)/)
        if (m) origin = m[1]
      }
    }

    // 2. 统一路径前缀与候选加载链（Pages → 直连 raw → 自定义代理 → 内置兜底代理）
    const matchPrefix = imageUrlMatchPrefix(config)
    const cleanImgPrefix = trimSlashes(config.imageUrlPrefix || '')
    const cleanImgDir = trimSlashes(config.imageDir || '')

    const imgs = root.querySelectorAll<HTMLImageElement>('img')
    const handlers: Array<{ el: HTMLImageElement; fn: () => void }> = []

    imgs.forEach(img => {
      const src = img.getAttribute('src') || ''
      if (!src) return

      // 1. 本地暂存图片
      const pending = pendingImages.find((p: any) => src.includes(p.id))
      if (pending) {
        img.setAttribute('src', `data:image/jpeg;base64,${pending.base64}`)
        img.removeAttribute('data-cdn-src')
        return
      }

      let chain: string[] = []

      if (!src.startsWith('http') && !src.startsWith('data:')) {
        let relPath = src

        // 尝试截取真实的相对路径
        if (src.startsWith(matchPrefix)) {
          // 完美匹配：/blog/img/2025/... 截取为 2025/...
          relPath = src.substring(matchPrefix.length)
        } else {
          // 容错匹配：如果前缀对不上，直接把 img/ 及其后面的内容截出来
          const regex = new RegExp(`.*\\/${cleanImgPrefix}\\/`)
          relPath = src.replace(regex, '')
        }

        const rawUrl = rawFileBase(config) + cleanImgDir + '/' + relPath
        chain = buildImageFallbackChain(rawUrl, config)
        if (origin) {
          // 优先 Pages 真实地址：https://xxx.github.io/blog/img/2025/...
          chain.unshift(`${origin}${matchPrefix}${relPath}`)
        }
      } else if (isRawImageUrl(src)) {
        // 文章里直接写了 raw 链接时，同样享受代理兜底
        chain = buildImageFallbackChain(src, config)
      }

      if (chain.length <= 1) return

      img.setAttribute('src', chain[0])
      img.setAttribute('data-cdn-src', chain[1])

      // 3. 逐个尝试候选地址；全部失败后给出明确提示
      let idx = 0
      const fn = () => {
        idx++
        if (idx < chain.length) {
          const next = chain[idx]
          img.setAttribute('src', next)
          if (idx === 1) img.setAttribute('data-cdn-src', next)
        } else {
          img.classList.add('img-load-error')
          img.title = `图片加载失败：${src}`
          img.alt = `图片加载失败：${img.alt || src}`
        }
      }
      img.addEventListener('error', fn)
      handlers.push({ el: img, fn })
      if (img.complete && img.naturalWidth === 0) fn()
    })

    return () => handlers.forEach(({ el, fn }) => el.removeEventListener('error', fn))
  }, [html, config, pendingImages])

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const nodes = root.querySelectorAll<HTMLElement>('.mermaid')
    if (nodes.length === 0) return
    let cancelled = false
    ;(async () => {
      for (const node of Array.from(nodes)) {
        if (cancelled) return
        const code = node.textContent ?? ''
        if (!code.trim()) continue
        const id = `mmd-${++mermaidCounter}`
        try {
          const { svg } = await mermaid.render(id, code)
          // P0-2: 渲染出的 SVG 同样消毒后再注入
          if (!cancelled) node.innerHTML = sanitizeHtml(svg)
        } catch (e: any) {
          // P0-2: 错误消息转义，防止异常文本注入 DOM
          if (!cancelled) node.innerHTML = `<pre class="mermaid-error">Mermaid 错误: ${escapeHtml(String(e.message))}</pre>`
        }
      }
    })()
    return () => { cancelled = true }
  }, [html])

  return (
    <div className="preview-scroll">
      <div ref={ref} className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}