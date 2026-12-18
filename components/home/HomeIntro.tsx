"use client";

import { useLayoutEffect, useRef } from "react";
import type { Locale } from "@/lib/i18n";

declare global {
  interface Window {
    __kkIntro?: { done: Promise<void> };
  }
}

type Props = {
  locale: Locale;
  onDone: () => void;
};

let playState: "idle" | "running" | "done" = "idle";

/**
 * SSR: black cover (letters hidden until .go).
 * useLayoutEffect: set corner positions BEFORE paint, then reveal + animate.
 */
export function HomeIntro({ locale, onDone }: Props) {
  const skip = locale === "pl" ? "Pomiń" : "Skip";
  const skipRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    document.documentElement.classList.remove("opn-boot");

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try {
      seen = !!sessionStorage.getItem("introSeen");
    } catch {
      /* ignore */
    }

    if (playState === "running") return;
    if (playState === "done") {
      document.documentElement.classList.remove("opn-on");
      onDone();
      return;
    }
    if (seen || reduce) {
      playState = "done";
      document.documentElement.classList.remove("opn-on");
      document.documentElement.classList.add("intro-seen");
      onDone();
      return;
    }

    playState = "running";
    try {
      sessionStorage.setItem("introSeen", "1");
    } catch {
      /* ignore */
    }

    const ssr = document.getElementById("home-intro");
    if (ssr) ssr.style.display = "none";

    document.querySelectorAll(".opn-js").forEach((x) => x.remove());
    const el = document.createElement("div");
    el.className = "opn opn-js";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute(
      "aria-label",
      locale === "pl" ? "Introdukcja strony" : "Site introduction",
    );
    el.style.cssText =
      "position:fixed;inset:0;z-index:2147483646;background:#121212;color:#fff";
    el.innerHTML = `<div class="opn__w" aria-hidden="true"><span>K</span><span>A</span><span>R</span><span>O</span></div><button type="button" class="opn__skip">${skip}</button>`;
    document.body.appendChild(el);
    document.documentElement.classList.add("opn-on");

    const skipBtn = el.querySelector<HTMLButtonElement>(".opn__skip");

    const done = new Promise<void>((res) => {
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        el.classList.add("out");
        playState = "done";
        document.documentElement.classList.remove("opn-on");
        document.documentElement.classList.add("intro-seen");
        onDone();
        setTimeout(() => {
          el.remove();
        }, 1100);
        setTimeout(res, 500);
      };

      const W = innerWidth;
      const pad = Math.max(16, W * 0.025);
      const L = [...el.querySelectorAll<HTMLElement>(".opn__w span")];
      const pos = L.map((s, i) => {
        const r = s.getBoundingClientRect();
        const right = W - pad - r.width - r.left;
        const top = pad - r.top;
        const left = pad - r.left;
        const TL: [number, number] = [left, top];
        const TR: [number, number] = [right, top];
        const BR: [number, number] = [right, 0];
        const Z: [number, number] = [0, 0];
        return [[Z], [BR, Z], [TR, BR, Z], [TL, TR, BR, Z]][i];
      });
      const set = (i: number, p: [number, number]) => {
        L[i].style.translate = `${p[0]}px ${p[1]}px`;
      };
      L.forEach((_, i) => set(i, pos[i][0]));
      el.getBoundingClientRect();
      el.classList.add("go");
      [1000, 2200, 3400].forEach((ms, k) => {
        setTimeout(() => {
          for (let i = 1; i < 4; i++) {
            if (k + 1 < pos[i].length) set(i, pos[i][k + 1]);
          }
        }, ms);
      });
      setTimeout(end, 4900);
      el.addEventListener("click", end);
      skipBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        end();
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Escape") end();
      });
    });

    window.__kkIntro = { done };
  }, [onDone, skip, locale]);

  return (
    <div
      id="home-intro"
      className="opn"
      role="dialog"
      aria-modal="true"
      aria-label={locale === "pl" ? "Introdukcja strony" : "Site introduction"}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483646,
        background: "#121212",
        color: "#fff",
      }}
    >
      <div className="opn__w" aria-hidden="true">
        <span>K</span>
        <span>A</span>
        <span>R</span>
        <span>O</span>
      </div>
      <button ref={skipRef} type="button" className="opn__skip">
        {skip}
      </button>
    </div>
  );
}
