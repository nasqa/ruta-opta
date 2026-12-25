'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SignInOptions } from './sign-in-options';

type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

// Cloudflare's script, only when a sign-in sheet or page needs it (explicit rendering: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/)
const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<Turnstile> | undefined;

const loadTurnstile = () =>
  (loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => {
      const turnstile = (window as unknown as { turnstile?: Turnstile }).turnstile;
      if (turnstile) resolve(turnstile);
      else reject(new Error('turnstile did not load'));
    };
    script.onerror = () => reject(new Error('turnstile did not load'));
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  }));

// A single-use token from the captcha: the stand-in's is a constant, Turnstile's arrives after the widget runs (invisibly unless Cloudflare wants
// an interaction) and must be renewed after each request. `mount` is the callback ref of the element the widget renders into; `renew` asks
// for a fresh token
export const useCaptcha = (options: SignInOptions['captcha'] | null) => {
  const [target, mount] = useState<HTMLDivElement | null>(null);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const siteKey = options?.kind === 'turnstile' ? options.siteKey : null;
  useEffect(() => {
    if (!siteKey || !target) return;
    let cancelled = false;
    let id: string | undefined;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled) return;
        id = turnstile.render(target, {
          sitekey: siteKey,
          appearance: 'interaction-only',
          // The page's scheme, which the reader may have chosen against the system
          theme: document.documentElement.dataset.theme,
          callback: (token: string) => setTurnstileToken(token),
          'expired-callback': () => setTurnstileToken(null),
          'error-callback': () => setFailed(true),
        });
        setWidgetId(id);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (id) (window as unknown as { turnstile?: Turnstile }).turnstile?.remove(id);
    };
  }, [siteKey, target]);

  const renew = useCallback(() => {
    setTurnstileToken(null);
    setFailed(false);
    if (widgetId) (window as unknown as { turnstile?: Turnstile }).turnstile?.reset(widgetId);
  }, [widgetId]);

  return { mount, token: options?.kind === 'stand-in' ? options.token : turnstileToken, failed, renew };
};
