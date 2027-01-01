import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTriangleExclamation, faArrowLeft } from '@fortawesome/free-solid-svg-icons'

interface Props {
  onBack: () => void
}

export default function HelpPage({ onBack }: Props) {
  return (
    <div className="page">
      <div className="content-col">
        <header className="page-header page-header--back">
          <button className="btn btn--icon btn--ghost" onClick={onBack} aria-label="返回">
            <FontAwesomeIcon icon={faArrowLeft} />
          </button>
          <h1 className="page-title" style={{ flex: 1 }}>使用教程</h1>
        </header>

        <Section title="1. 创建 PAT 与权限说明" defaultOpen>
          <p>无论是新建博客还是连接已有博客，你都需要一个 GitHub 的细粒度个人访问令牌（Fine-grained PAT）。</p>
          <p><b>创建方式</b>：打开 <code>github.com/settings/personal-access-tokens</code>，点击 <b>Generate new token (Fine-grained)</b>。</p>
          <p><b>推荐的安全设置</b>：</p>
          <ul>
            <li><b>Resource owner</b> 选你自己的账号；<b>Repository access</b> 只勾选「仅选择仓库」并选中你的博客仓库，切勿选全部。</li>
            <li><b>Expiration</b> 设置过期时间（如 90 天），到期后重新生成即可，降低长期泄露风险。</li>
          </ul>
          <p><b>按用途最小授权</b>（只勾需要的，不要一上来全开）：</p>
          <ul>
            <li><b>日常写文章 / 传图（连接已有仓库）</b>：<code>Contents</code> Read and write、<code>Workflow</code> Read and write，两项即可。</li>
            <li><b>一键建站（额外、临时）</b>：再加 <code>Administration</code>（创建仓库/改设置）与 <code>Pages</code>（开启托管）。建站完成后，可在 GitHub 上把这两项权限移除，只留日常两项。</li>
          </ul>
          <p className="text-danger">
            <FontAwesomeIcon icon={faTriangleExclamation} style={{ marginRight: 6 }} />
            PAT 会加密后保存在本机（Web Crypto AES-GCM），不会以明文出现在 localStorage，也不会上传到任何服务器。用完可在「仓库配置」页点「退出登录」彻底清除。
          </p>
          <p className="text-sm text-secondary">
            说明：纯前端应用无法做到绝对不可读，加密能显著提高直接窃取门槛；真正的账号安全依赖于「最小权限 + 设置过期时间 + 只用单仓库」。
          </p>
        </Section>

        <Section title="2. 获取你的博客仓库">
          <p><b>方式 A：一键建站（推荐）</b></p>
          <ul>
            <li>在「仓库配置」页面点击「一键建站」。</li>
            <li>填入用户名、PAT、新仓库名称，并选择一个主题（如 Butterfly、Fluid 等）。</li>
            <li>点击生成后，系统会自动为你搭建 Hexo 源码，配置 dev/main 分支，并跑通自动部署工作流。</li>
            <li>约 2 分钟后，访问 <code>https://你的用户名.github.io/仓库名</code> 即可看到你的博客。</li>
          </ul>
          <p style={{ marginTop: 12 }}><b>方式 B：连接已有仓库</b></p>
          <ul>
            <li>如果你已经在本地或网页端建好了 Hexo 博客源码，直接回到设置页填入 Owner、仓库名、分支和 PAT。</li>
            <li>点击「自动读取 _config.yml」补全路径，保存即可。</li>
          </ul>
        </Section>

        <Section title="3. 编辑与保存文章">
          <ul>
            <li>在文章列表点击任何一篇文章进入编辑页，或者点击右上角「新建」。</li>
            <li>顶部提供「编辑 / 预览 / 分屏」三种模式。分屏模式在横屏或平板/PC上体验最佳。</li>
            <li>修改完成后点右上角「保存」。</li>
            <li>保存后，GitHub 的 Actions 会自动将内容部署到你的博客，稍等 1~2 分钟即可生效。</li>
          </ul>
        </Section>

        <Section title="4. 图片上传与草稿保护">
          <ul>
            <li><b>插入图片</b>：在编辑页点顶部的「图片」图标。拍完照后，图片会先在本地生成预览，等你点击「保存」时才会一并上传，防止生成冗余垃圾。</li>
            <li><b>草稿保护</b>：写文章时切后台、来电或切相机，内容会自动暂存。如果没保存就退出，再次进入该文章或去「草稿箱」即可恢复。</li>
            <li>草稿保留 7 天，保存成功后自动清除。</li>
          </ul>
        </Section>

        <Section title="常见问题">
          <p><b>Q：一键建站时提示权限不足？</b></p>
          <p>A：一键建站需要额外权限。请往上翻看第 1 步，确认你的 Fine-grained PAT 对目标仓库勾选了 Administration（建仓库/改设置）、Workflow、Pages 三项；日常写文章则只需 Contents 与 Workflow。</p>
          <p><b>Q：文章保存后，博客没更新？</b></p>
          <p>A：进入仓库的 Actions 页面查看工作流。如果显示黄灯表示正在排队/构建中，如果是红灯，点进去查看具体报错。</p>
          <p><b>Q：预览里刚插入的图片裂开了？</b></p>
          <p>A：刚上传的图片在 GitHub 页面缓存未及时更新，等部署完成（1~2 分钟）后，重新进预览或刷新网页即可正常显示。</p>
          <p><b>Q：图片加载失败或想用代理加速？</b></p>
          <p>A：预览优先加载博客 Pages 地址，失败后直连 GitHub raw；由于部分地区访问 raw 不稳定，直连失败时会自动按顺序尝试内置代理兜底，全部失败才显示「图片加载失败」。你可以在「设置 → 高级路径配置」中关闭自动兜底（完全不经过第三方）、填写自定义代理，或点「检测图片链路可用性」实测当前网络下每条链路的状态。</p>
          <p><b>Q：如何同时管理多个博客仓库？</b></p>
          <p>A：在「设置」页顶部「已保存的仓库」可点「+ 添加仓库」录入新的 owner/repo 与 PAT，也可随时切换或移除已有仓库；每个仓库的 PAT 独立加密存储，草稿也按仓库隔离，切换后不会串扰。编辑已保存仓库时 PAT 留空即沿用原令牌。</p>
        </Section>
      </div>
    </div>
  )
}

function Section({
  title, defaultOpen = false, children,
}: {
  title: string; defaultOpen?: boolean; children: React.ReactNode;
}) {
  return (
    <details className="help-details" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="help-details__body">{children}</div>
    </details>
  )
}