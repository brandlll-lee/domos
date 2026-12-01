import { t } from "@domos/ui/use-locale";
import { copy } from "../language.ts";
import { addTakeover, stopPlayback, waitForTurn } from "./client.ts";
import { computer } from "./data.ts";
import { delay, tour } from "./tour.ts";
import "./playback.css";

export function startPlayback() {
  const controller = new AbortController();
  const { signal } = controller;
  let started = false;
  const cursor = document.createElement("div");
  cursor.className = "demo-cursor";
  cursor.hidden = true;
  cursor.setAttribute("aria-hidden", "true");
  cursor.innerHTML =
    '<svg viewBox="0 0 24 28"><path d="M3 2v20l5-5 4 9 4-2-4-8h8Z"/></svg>';

  const element = (selector: string, text?: string): Promise<HTMLElement> => {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const find = () =>
        Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
          (node) =>
            node.getBoundingClientRect().width &&
            (!text ||
              node.textContent?.trim() === text ||
              node.getAttribute("aria-label") === text ||
              (node.getAttribute("role") === "menuitem" &&
                node.textContent?.trim().startsWith(text))),
        );
      const cleanup = () => {
        observer.disconnect();
        timeout.abort();
        signal.removeEventListener("abort", abort);
      };
      const check = () => {
        const node = find();
        if (node) {
          cleanup();
          resolve(node);
        }
      };
      const abort = () => {
        cleanup();
        reject(signal.reason);
      };
      const observer = new MutationObserver(check);
      const timeout = new AbortController();
      void delay(15_000, AbortSignal.any([signal, timeout.signal])).then(
        () => {
          cleanup();
          reject(new Error(`Demo control missing: ${selector} ${text ?? ""}`));
        },
        () => {},
      );
      observer.observe(document.body, {
        subtree: true,
        childList: true,
      });
      signal.addEventListener("abort", abort, { once: true });
      check();
    });
  };
  const wait = (ms: number) => delay(ms, signal);
  const reveal = (node: Element) => {
    for (
      let parent = node.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (!/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) continue;
      const rect = node.getBoundingClientRect();
      const area = parent.getBoundingClientRect();
      if (rect.top < area.top || rect.bottom > area.bottom)
        parent.scrollTo({
          top:
            parent.scrollTop +
            rect.top -
            area.top -
            (parent.clientHeight - rect.height) / 2,
          behavior: "smooth",
        });
      break;
    }
  };
  const point = async (node: HTMLElement) => {
    reveal(node);
    await wait(250);
    cursor.hidden = false;
    const rect = node.getBoundingClientRect();
    cursor.style.transform = `translate(${rect.x + rect.width / 2}px, ${rect.y + rect.height / 2}px)`;
    await wait(380);
  };
  const click = async (selector: string, text?: string) => {
    const node = await element(selector, text);
    await point(node);
    signal.throwIfAborted();
    cursor.classList.add("demo-cursor-click");
    node.click();
    await wait(220);
    cursor.classList.remove("demo-cursor-click");
  };
  const type = async (selector: string, text: string) => {
    const node = await element(selector);
    await point(node);
    node.focus();
    for (let end = 4; end < text.length + 4; end += 4) {
      const value = text.slice(0, end);
      if (
        node instanceof HTMLInputElement ||
        node instanceof HTMLTextAreaElement
      ) {
        const prototype =
          node instanceof HTMLInputElement
            ? HTMLInputElement.prototype
            : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(
          node,
          value,
        );
      } else node.textContent = value;
      node.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertText",
          data: value,
        }),
      );
      await wait(45);
    }
  };
  const step = (name: string) => {
    signal.throwIfAborted();
    document.documentElement.dataset.demoStep = name;
  };
  const run = async () => {
    document.body.append(cursor);
    await wait(800);
    switch (tour?.id) {
      case "agents":
        for (const provider of [
          "codex",
          "claude",
          "opencode",
          "cursor",
          "pi",
          "antigravity",
        ]) {
          step(`models-${provider}`);
          await click('.model-selector-rail [role="tab"]', provider);
          const list = await element(".model-selector-options");
          await wait(450);
          if (list.lastElementChild) reveal(list.lastElementChild);
          await wait(950);
        }
        await click('.model-selector-rail [role="tab"]', "antigravity");
        await click('[role="option"]');
        await wait(900);
        break;
      case "computers": {
        step(`computer-${computer.id}`);
        await wait(2000);
        if (computer.id === "server") {
          await click(".environment-trigger");
          await wait(1000);
          break;
        }
        await click(
          '[role="menuitem"]',
          copy(computer.id === "local" ? "工作室电脑" : "开发服务器"),
        );
        return;
      }
      case "execution": {
        step("working");
        const prompt = copy("检查搜索页，确认浏览器中的效果。");
        await type('[contenteditable="true"][role="textbox"]', prompt);
        await click("button", t("发送"));
        cursor.hidden = true;
        await waitForTurn(2, signal);
        cursor.hidden = false;
        for (const service of ["browser", "desktop"] as const) {
          step(`takeover-${service}`);
          addTakeover(service);
          await click(".messages button", t("接管"));
          const screen = await element(`img[alt="${t("工作电脑画面")}"]`);
          await wait(1200);
          await point(screen);
          const rect = screen.getBoundingClientRect();
          for (const event of ["pointerdown", "pointerup"])
            screen.dispatchEvent(
              new PointerEvent(event, {
                bubbles: true,
                pointerId: 1,
                button: 0,
                buttons: event === "pointerdown" ? 1 : 0,
                clientX: rect.x + rect.width / 2,
                clientY: rect.y + rect.height / 2,
              }),
            );
          await wait(1800);
          await click(".messages button", t("完成并继续"));
          await wait(850);
        }
        break;
      }
      case "files": {
        for (const path of [
          "src/page.tsx",
          "src/search.test.ts",
          "README.md",
          "src/search.ts",
        ]) {
          step(`file-${path}`);
          if (
            document.querySelector(".project-back")?.getBoundingClientRect()
              .width
          )
            await click(".project-back");
          await click(`.project-entry[title="${path}"]`);
          await wait(1400);
        }
        await type(".project-find input", "query");
        await wait(700);
        if (
          document
            .querySelector('[contenteditable="true"]')
            ?.textContent?.includes("src/search.ts")
        )
          break;
        const code = await element(".project-code code");
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        document.dispatchEvent(new Event("selectionchange"));
        await click(".project-selection button", t("引用到聊天"));
        await wait(900);
        break;
      }
      case "memory":
        step("memory-read");
        await click(".memory-entry");
        await wait(1000);
        await click(".memory-reading-actions button", t("编辑"));
        step("memory-edit");
        await type(
          ".memory-editor textarea",
          copy("周报先写结果，再写下一步。"),
        );
        await click('button[form="memory-editor"][type="submit"]');
        await wait(1800);
        break;
      case "team":
        step("team-start");
        await type(
          '[contenteditable="true"][role="textbox"]',
          copy("准备周五的产品发布。请一起完成页面、简报和素材。"),
        );
        await click("button", t("发送"));
        cursor.hidden = true;
        await waitForTurn("launch", signal);
        await wait(1200);
        break;
      case "routines":
        step("routine-schedule");
        await click(".routine-task-open");
        await wait(1400);
        step("routine-run");
        await click(".routine-detail button", t("试跑一次"));
        await element(".routine-run");
        await waitForTurn(3, signal);
        await wait(1200);
        break;
    }
    step("complete");
    cursor.remove();
    parent.postMessage({ type: "domos-demo-complete" }, location.origin);
  };
  const pause = () => {
    if (signal.aborted) return;
    controller.abort();
    stopPlayback();
    cursor.remove();
    document.documentElement.dataset.demoStep = "paused";
  };
  const interact = (event: Event) => {
    if (!event.isTrusted) return;
    pause();
    parent.postMessage({ type: "domos-demo-interaction" }, location.origin);
  };
  const receive = (event: MessageEvent) => {
    if (
      event.origin !== location.origin ||
      event.source !== parent ||
      event.data?.type !== "domos-demo"
    )
      return;
    if (event.data.autoplay === false) {
      if (started) pause();
      return;
    }
    if (!event.data.visible || started || signal.aborted) return;
    started = true;
    void run().catch((error) => {
      if (signal.aborted) return;
      cursor.remove();
      document.documentElement.dataset.demoStep = "error";
      console.error(error);
    });
  };
  for (const event of ["pointerdown", "keydown", "wheel"])
    window.addEventListener(event, interact, { passive: true });
  window.addEventListener("message", receive);
  parent.postMessage(
    { type: "domos-demo-ready", scene: tour?.id },
    location.origin,
  );
  return () => {
    pause();
    window.removeEventListener("message", receive);
    for (const event of ["pointerdown", "keydown", "wheel"])
      window.removeEventListener(event, interact);
  };
}
