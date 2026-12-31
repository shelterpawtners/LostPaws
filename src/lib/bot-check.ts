import { useCallback, useRef, useState } from "react";

// Cloudflare Turnstile. The site key is public; the secret key lives only in
// Supabase Auth, which checks every token on the server.
const liveSiteKey = "0x4AAAAAAHKsgJvYbY0XJn8p";
const liveHosts = ["shelterpawtners.com", "www.shelterpawtners.com"];
const scriptUrl =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const waitMs = 15_000;

type Turnstile = {
  render: (element: HTMLElement, options: object) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

/** Other hosts (local work, tests) skip the check unless they set a test key. */
export function botCheckSiteKey(host: string, testKey?: string) {
  return liveHosts.includes(host) ? liveSiteKey : testKey || undefined;
}

export function botCheckMessage(error: { code?: string } | null) {
  return error?.code === "captcha_failed"
    ? "We couldn't confirm you're a person. Refresh the page and try again. If you use an ad blocker, turn it off for this page."
    : undefined;
}

const turnstile = () => (window as { turnstile?: Turnstile }).turnstile;
let loading: Promise<Turnstile | undefined> | undefined;
function loadTurnstile() {
  loading ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => resolve(turnstile());
    script.onerror = () => {
      loading = undefined;
      script.remove();
      resolve(undefined);
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Put `botCheckRef` on an empty element in the form, then send the token with
 * the request. Each token works once, so every submit asks for a new one. With
 * no token the request still goes out, and Supabase decides whether to refuse.
 */
export function useBotCheck(action: string) {
  const widget = useRef<string | undefined>(undefined);
  const settle = useRef<((token?: string) => void) | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  const [checking, setChecking] = useState(false);

  const botCheckRef = useCallback(
    (element: HTMLElement | null) => {
      const sitekey = botCheckSiteKey(
        location.hostname,
        import.meta.env.VITE_TURNSTILE_SITE_KEY,
      );
      if (!element || !sitekey) return;
      let gone = false;
      void loadTurnstile().then((api) => {
        if (gone || !api) return;
        const finish = (token?: string) => settle.current?.(token);
        const failed = () => {
          finish();
          return true;
        };
        widget.current = api.render(element, {
          sitekey,
          action,
          execution: "execute",
          appearance: "interaction-only",
          size: "flexible",
          retry: "never",
          "response-field": false,
          callback: finish,
          "error-callback": failed,
          "timeout-callback": failed,
          "unsupported-callback": failed,
          // Someone solving a puzzle may take as long as they need.
          "before-interactive-callback": () => clearTimeout(timer.current),
        });
      });
      return () => {
        gone = true;
        settle.current?.();
        if (widget.current) turnstile()?.remove(widget.current);
        widget.current = undefined;
      };
    },
    [action],
  );

  async function getBotToken() {
    if (
      !botCheckSiteKey(
        location.hostname,
        import.meta.env.VITE_TURNSTILE_SITE_KEY,
      )
    )
      return undefined;
    setChecking(true);
    try {
      return await new Promise<string | undefined>((resolve) => {
        settle.current = resolve;
        timer.current = window.setTimeout(() => resolve(undefined), waitMs);
        void loadTurnstile().then((api) => {
          if (!api || !widget.current) return resolve(undefined);
          api.reset(widget.current);
          api.execute(widget.current);
        });
      });
    } finally {
      clearTimeout(timer.current);
      settle.current = undefined;
      setChecking(false);
    }
  }

  return { botCheckRef, getBotToken, checking };
}
