import { Disclosure } from "@domos/ui/disclosure";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { useEffect, useRef, useState } from "react";
import { copy, useLanguage } from "./language.ts";
import { RoofBots } from "./roof-bots.tsx";

export function ProductDemo() {
  const language = useLanguage();
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(false);
  const [loadedLayout, setLoadedLayout] = useState<string | null>(null);
  const mobile = width < 720;
  const layoutKey = `${language}:${mobile ? "mobile" : "desktop"}`;
  const ready = loadedLayout === layoutKey;
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const resize = new ResizeObserver(([entry]) =>
      setWidth(entry?.contentRect.width ?? 0),
    );
    resize.observe(element);
    const updateVisibility = () =>
      frame.current?.contentWindow?.postMessage(
        {
          type: "domos-demo",
          action: "visibility",
          visible:
            !document.hidden &&
            element.getBoundingClientRect().bottom > 0 &&
            element.getBoundingClientRect().top < innerHeight,
        },
        location.origin,
      );
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry && entry.intersectionRatio >= 0.6) setActive(true);
        updateVisibility();
      },
      { threshold: [0, 0.6] },
    );
    observer.observe(element);
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== location.origin ||
        event.source !== frame.current?.contentWindow
      )
        return;
      if (event.data?.type === "domos-demo-ready") {
        setLoadedLayout(frame.current?.dataset.layout ?? null);
        updateVisibility();
      }
    };
    window.addEventListener("message", receive);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      resize.disconnect();
      observer.disconnect();
      window.removeEventListener("message", receive);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);
  const layout = width < 720 ? width : Math.max(width, 1280);
  const scale = width && layout ? width / layout : 1;
  return (
    <section
      id="product"
      className="product"
      aria-label={copy("Domos 交互演示")}
    >
      <RoofBots />
      <div className="product-window">
        <div className="window-bar">
          <span className="window-title">
            <img src="/icon.png" alt="" width="16" height="16" />
            {copy("Domos · 示例工作区")}
          </span>
          <a
            href={`/preview.html?lang=${language}`}
            target="_blank"
            rel="noopener"
          >
            {copy("展开体验")}
            <ArrowUpRightIcon size={12} />
          </a>
        </div>
        <div
          className="product-stage"
          data-ready={ready}
          ref={stage}
          style={{ height: width < 720 ? 620 : layout * 0.625 * scale }}
        >
          {active && width > 0 && (
            <iframe
              key={layoutKey}
              data-layout={layoutKey}
              ref={frame}
              src={`/preview.html?lang=${language}`}
              title={copy("Domos 桌面端交互演示")}
              sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox"
              style={{
                width: layout,
                height: width < 720 ? 620 : layout * 0.625,
                transform: `scale(${scale})`,
              }}
            />
          )}
          <picture className="product-poster">
            <source
              media="(max-width: 751px)"
              srcSet={
                language === "en"
                  ? "/workspace-preview-mobile-en.webp"
                  : "/workspace-preview-mobile.webp"
              }
            />
            <img
              src={
                language === "en"
                  ? "/workspace-preview-en.webp"
                  : "/workspace-preview.webp"
              }
              alt={copy("Domos 工作台预览")}
              width="1280"
              height="800"
            />
          </picture>
        </div>
      </div>
    </section>
  );
}

export function Questions() {
  const questions = [
    [
      "除了聊天，Bot 还能做什么？",
      "写代码、查网页、处理文件，也能操作浏览器和电脑。它会记住工作背景，并按你的设置执行定时任务。",
    ],
    [
      "可以用我现有的 Agent 吗？",
      "可以。Codex、Claude Code、OpenCode、Cursor、Pi 等都能接入，沿用各自的账号和模型。AI 费用仍由你选择的服务收取。",
    ],
    [
      "换一台电脑，还能接着用吗？",
      "可以连接已配置好的工作电脑，接着找原来的 Bot 工作。会话、记忆和文件留在那台电脑上。",
    ],
    [
      "怎么开始？",
      "下载 Windows 11 x64 版，连接你的 Agent，再创建一个 Bot。给它一个任务，就能开始一起工作。",
    ],
  ];
  return (
    <section id="faq" className="questions wrap">
      <h2>{copy("常见问题")}</h2>
      <div className="question-list">
        {questions.map(([question, answer]) => (
          <Disclosure key={question} label={copy(question ?? "")}>
            <p>{copy(answer ?? "")}</p>
          </Disclosure>
        ))}
      </div>
    </section>
  );
}
