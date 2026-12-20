/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL opcional que recebe um aviso de acesso (POST sem corpo), uma vez por sessão. */
  readonly VITE_ACCESS_NOTIFY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
