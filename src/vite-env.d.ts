/// <reference types="vite/client" />

declare const process: {
  readonly env: {
    readonly API_KEY?: string;
    readonly GEMINI_API_KEY?: string;
  };
};
