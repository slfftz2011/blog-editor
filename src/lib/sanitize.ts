/**
 * HTML 消毒模块（P0-2）
 *
 * Markdown 预览与 Release Notes 最终都会经 dangerouslySetInnerHTML 注入 DOM，
 * 而 markdown-it 开启 html:true、KaTeX 与 Mermaid 均会产生富 HTML/SVG，
 * 因此必须在注入前用 DOMPurify 做白名单消毒，阻断 XSS（含 <script>、on* 事件、
 * javascript: 协议、SVG/MathML 注入等）。
 *
 * 通过 USE_PROFILES 允许 html / svg / svgFilters / mathMl，以保留：
 *  - KaTeX 输出的 MathML 标签
 *  - Mermaid 输出的 SVG 与 foreignObject 节点标签
 * 同时保留 data-* 属性（图片降级逻辑依赖 data-cdn-src / data-raw-src）。
 */
import DOMPurify from 'dompurify'

const SANITIZE_OPTIONS = {
  USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
  ADD_TAGS: ['foreignObject'],
  ADD_ATTR: ['target', 'rel'],
  // 禁止可执行/嵌入类标签，进一步收紧
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'base', 'link', 'meta'],
}

/** 消毒即将注入 DOM 的 HTML 片段 */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, SANITIZE_OPTIONS)
}

/** 转义纯文本为安全 HTML（用于错误消息等） */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
