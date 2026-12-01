import { EngineMark } from "@domos/ui/avatar";
import { ActionMenu } from "@domos/ui/menu";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { GithubLogoIcon } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { GlobeIcon } from "@phosphor-icons/react/dist/csr/Globe";
import { WindowsLogoIcon } from "@phosphor-icons/react/dist/csr/WindowsLogo";
import { useEffect, useRef, useState } from "react";
import { ProductDemo, Questions } from "./demo.tsx";
import { FeatureTour } from "./feature-tour.tsx";
import { copy, setLanguage, useLanguage } from "./language.ts";
import { Lanyards } from "./lanyards.tsx";
import { release } from "./release.ts";

const agents = [
  { provider: "codex", name: "Codex" },
  { provider: "claude", name: "Claude Code" },
  { provider: "opencode", name: "OpenCode" },
  { provider: "cursor", name: "Cursor" },
  { provider: "pi", name: "Pi" },
  { provider: "antigravity", name: "Antigravity" },
] as const;

function AgentName() {
  const [shown, setShown] = useState<{
    current: number;
    previous: number | null;
  }>({ current: 0, previous: null });
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const timer = setInterval(() => {
      if (
        !reduced.matches &&
        document.visibilityState === "visible" &&
        (root.current?.getBoundingClientRect().bottom ?? 0) > 0
      )
        setShown(({ current }) => ({
          current: (current + 1) % agents.length,
          previous: current,
        }));
    }, 2400);
    return () => clearInterval(timer);
  }, []);
  const agent = agents[shown.current] ?? agents[0];
  const previous = shown.previous === null ? null : agents[shown.previous];
  return (
    <span className="agent-name" ref={root} aria-hidden="true">
      {previous && (
        <span key={previous.provider} className="agent-outgoing">
          <EngineMark provider={previous.provider} />
          {previous.name}
        </span>
      )}
      <span
        key={agent.provider}
        className={previous ? "agent-incoming" : undefined}
      >
        <EngineMark provider={agent.provider} />
        {agent.name}
      </span>
    </span>
  );
}

export function App() {
  const language = useLanguage();
  const title = copy("Domos｜开源的 Bot 协作空间");
  const description = copy(
    "把你的 Codex、Claude Code、Grok、Cursor、OpenCode、Antigravity、Devin 等 AI Agent 带进 Domos，让 Bot 随时随地一起工作。",
  );
  useEffect(() => {
    document.title = title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", description);
    document
      .querySelector('meta[property="og:title"]')
      ?.setAttribute("content", document.title);
    document
      .querySelector('meta[property="og:description"]')
      ?.setAttribute("content", description);
  }, [title, description]);
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.animate(
            [
              { opacity: 0, transform: "translateY(16px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.1 },
    );
    for (const element of document.querySelectorAll(".questions, .download"))
      observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <a className="skip-link" href="#main">
        {copy("跳到正文")}
      </a>
      <header className="site-header" id="top">
        <nav className="wrap" aria-label={copy("主导航")}>
          <a className="brand" href="#top" aria-label={copy("Domos 首页")}>
            <img src="/icon.png" alt="" width="32" height="32" />
            Domos
          </a>
          <div className="nav-links">
            <a href="#product">{copy("产品")}</a>
            <a href="#features">{copy("功能")}</a>
            <a href="#faq">{copy("常见问题")}</a>
          </div>
          <div className="nav-actions">
            <ActionMenu
              label={copy("应用语言")}
              trigger={
                <button
                  type="button"
                  className="language-trigger"
                  aria-label={copy("应用语言")}
                >
                  <GlobeIcon size={16} />
                  <span>{language === "en" ? "English" : "简体中文"}</span>
                </button>
              }
              items={[
                { label: "English", onSelect: () => setLanguage("en") },
                { label: "简体中文", onSelect: () => setLanguage("zh-CN") },
              ]}
            />
            <a
              className="github-link"
              href={release.repository}
              aria-label={copy("Domos GitHub 源码")}
            >
              <GithubLogoIcon size={20} />
            </a>
            <a className="cta cta-small" href="#download">
              {copy("下载")}
              <ArrowDownIcon size={14} />
            </a>
          </div>
        </nav>
      </header>
      <main id="main">
        <section className="hero">
          <Lanyards />
          <div className="hero-content">
            <h1>
              <span>{copy("把你的")}</span>
              <span className="sr-only">Agent</span>
              <AgentName />
              <span className="hero-brand">
                {copy("带进")}{" "}
                <img src="/icon.png" alt="" width="66" height="66" /> Domos
              </span>
            </h1>
            <p className="hero-description">
              {copy("在同一个界面，用熟悉的 AI 写代码、做调研、处理日常工作。")}
              <br className="desktop-break" />
              {copy("连接你的工作电脑，带上已有的账户和模型。")}
            </p>
            <div className="hero-actions">
              <a className="cta" href="#download">
                <WindowsLogoIcon size={18} weight="fill" />
                {copy("下载 Windows 版")}
                <ArrowDownIcon size={16} />
              </a>
              <a className="cta cta-secondary" href={release.repository}>
                <GithubLogoIcon size={18} />
                {copy("查看源码")}
              </a>
            </div>
            <p className="version-note">
              {release.platform}
              <span>·</span>
              {release.version}
            </p>
          </div>
        </section>
        <ProductDemo />
        <section className="engines wrap" aria-label={copy("支持的 Agent")}>
          {agents.map(({ provider, name }) => (
            <span key={provider}>
              <EngineMark provider={provider} />
              {name}
            </span>
          ))}
        </section>
        <FeatureTour />
        <Questions />
        <section id="download" className="download wrap">
          <img
            className="download-icon"
            src="/icon.png"
            alt=""
            width="64"
            height="64"
          />
          <h2>{copy("认识你的下一位搭档。")}</h2>
          <p>{copy("从你正在用的电脑和 Agent 开始。")}</p>
          <a className="cta" href={release.installer}>
            <WindowsLogoIcon size={18} weight="fill" />
            {copy("下载 Windows 版")}
            <ArrowDownIcon size={16} />
          </a>
          <p className="version-note">
            {release.platform}
            <span>·</span>
            {release.version}
          </p>
          <div className="download-notice">
            <p>{copy("Alpha 安装包尚未签名，Windows 可能显示安全提示。")}</p>
            <a href={release.notes}>
              {copy("发布说明与 SHA256 校验值")}
              <ArrowUpRightIcon size={13} />
            </a>
          </div>
        </section>
      </main>
      <footer className="site-footer wrap">
        <a className="brand" href="#top">
          <img src="/icon.png" alt="" width="28" height="28" />
          Domos
        </a>
        <nav aria-label={copy("页脚导航")}>
          <a href={release.repository}>GitHub</a>
          <a href={`${release.repository}#readme`}>{copy("使用指南")}</a>
          <a href={release.notes}>{copy("发布说明")}</a>
        </nav>
        <span>{copy("你的 Agent，一起工作。")}</span>
      </footer>
    </>
  );
}
