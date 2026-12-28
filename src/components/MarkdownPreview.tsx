import { useEffect, useMemo, useRef } from 'react'
import mermaid from 'mermaid'
import type { RepoConfig } from '../types'
import { createMarkdown } from '../lib/markdown'
import { sanitizeHtml, escapeHtml } from '../lib/sanitize'
import { imageUrlMatchPrefix, trimSlashes, rawFileBase, proxyImageUrl } from '../lib/imagePaths'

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

    // 2. 统一路径前缀与降级地址（默认直连 raw，仅当用户配置代理时才中转）
    const matchPrefix = imageUrlMatchPrefix(config)
    const cleanImgPrefix = trimSlashes(config.imageUrlPrefix || '')
    const cleanImgDir = trimSlashes(config.imageDir || '')
    const fallbackBase = proxyImageUrl(rawFileBase(config), config.imageProxy)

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

      // 2. 远端图片处理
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

        // 拼装降级地址（直连 raw 或用户自定义代理）
        const fallbackUrl = fallbackBase + cleanImgDir + '/' + relPath

        if (origin) {
          // 优先 Pages 真实地址：https://xxx.github.io/blog/img/2025/...
          img.setAttribute('src', `${origin}${matchPrefix}${relPath}`)
        } else {
          img.setAttribute('src', fallbackUrl)
        }
        img.setAttribute('data-cdn-src', fallbackUrl)
      }

      // 3. Pages 失败降级到 raw；若降级地址也失败则给出明确提示
      const fallbackSrc = img.getAttribute('data-cdn-src')
      if (fallbackSrc) {
        const fn = () => {
          if (img.src === fallbackSrc) {
            img.classList.add('img-load-error')
            img.title = `图片加载失败：${src}`
            img.alt = `图片加载失败：${img.alt || src}`
            return
          }
          img.src = fallbackSrc
        }
        img.addEventListener('error', fn)
        handlers.push({ el: img, fn })
        if (img.complete && img.naturalWidth === 0) fn()
      }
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