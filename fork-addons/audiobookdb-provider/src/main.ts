import { createServer } from 'node:http';

import { AudiobookDbClient } from './audiobookdb-client.ts';
import { loadConfig, VERSION } from './config.ts';
import { AudiobookDbProvider } from './provider.ts';
import { createHandler } from './server.ts';

const config = loadConfig(process.env);
const client = new AudiobookDbClient({ apiUrl: config.apiUrl, userAgent: config.userAgent, apiKey: config.apiKey });
const log = (line: string): void => console.log(`${new Date().toISOString()} ${line}`);
const handler = createHandler(new AudiobookDbProvider(client), log);

const server = createServer((req, res) => {
  void handler(req, res);
});
server.listen(config.port, () => {
  log(`[audiobookdb.startup] [end] version=${VERSION} port=${config.port} apiKey=${config.apiKey ? 'set' : 'none'} - AudiobookDB add-on listening`);
});

const shutdown = (): void => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
