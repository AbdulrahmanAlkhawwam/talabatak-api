import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';

/** Where the server keeps its data between requests. */
export interface Store {
  readonly name: string;
  /** True when every server instance sees the same data. */
  readonly shared: boolean;
  read(): Promise<string | null>;
  write(json: string): Promise<void>;
}

/** A JSON file: data/db.json locally, /tmp on Vercel (wiped when the instance stops). */
class FileStore implements Store {
  readonly shared = false;

  constructor(private readonly file: string) {}

  get name() {
    return this.file;
  }

  async read() {
    return existsSync(this.file) ? readFileSync(this.file, 'utf8') : null;
  }

  async write(json: string) {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, json);
  }
}

/** Upstash Redis over its REST API (Vercel Marketplace sets these variables). */
class RedisStore implements Store {
  readonly name = 'Upstash Redis';
  readonly shared = true;
  private readonly key = process.env.STORE_KEY || 'flashycart:db';

  constructor(private readonly url: string, private readonly token: string) {}

  private async call(command: string[]): Promise<unknown> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
    });
    if (!response.ok) throw new Error(`Redis answered ${response.status}`);
    return ((await response.json()) as { result: unknown }).result;
  }

  async read() {
    return (await this.call(['GET', this.key])) as string | null;
  }

  async write(json: string) {
    await this.call(['SET', this.key, json]);
  }
}

export function createStore(): Store {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new RedisStore(url, token);
  const file = process.env.VERCEL ? '/tmp/flashycart-db.json' : join(__dirname, '..', 'data', 'db.json');
  return new FileStore(file);
}
