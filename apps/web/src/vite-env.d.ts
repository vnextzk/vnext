/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface Window {
  turnstile?: {
    render: (
      container: HTMLElement,
      options: {
        sitekey: string;
        theme?: "auto" | "light" | "dark";
        callback?: (token: string) => void;
        "expired-callback"?: () => void;
        "error-callback"?: () => void;
        action?: string;
        execution?: "render" | "execute";
        size?: "normal" | "compact" | "invisible";
      },
    ) => string;
    execute: (widgetId?: string) => void;
    reset: (widgetId?: string) => void;
    remove: (widgetId: string) => void;
  };
}
