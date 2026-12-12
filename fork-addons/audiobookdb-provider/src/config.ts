export const VERSION = '0.1.0';

export const DEFAULT_API_URL = 'https://api.audiobookdb.org/api';

export interface Config {
  port: number;
  apiUrl: string;
  /** Used when BookOrbit sends no Authorization header. */
  apiKey: string | null;
  userAgent: string;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const port = Number.parseInt(env.PORT ?? '', 10);
  const contact = env.AUDIOBOOKDB_CONTACT?.trim();
  const apiKey = env.AUDIOBOOKDB_API_KEY?.trim();
  return {
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 8080,
    apiUrl: (env.AUDIOBOOKDB_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, ''),
    apiKey: apiKey ? apiKey : null,
    // AudiobookDB refuses keyed calls whose User-Agent looks like a library default, and asks for a way to reach the operator.
    userAgent: `athenaeum-audiobookdb-provider/${VERSION} (${contact ? contact : '+https://github.com/dustjacketghost/athenaeum'})`,
  };
}
