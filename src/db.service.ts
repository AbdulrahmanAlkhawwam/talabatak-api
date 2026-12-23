import { Injectable, Logger } from '@nestjs/common';
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';
import { demoUser } from './seed';
import { createStore } from './store';
import { signToken } from './tokens';

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  phone: number;
  password_hash: string;
  is_verified: 0 | 1;
  latitude: number | null;
  longitude: number | null;
  /** Hash of the verification code waiting to be entered, if any. */
  otp_hash?: string | null;
}

export type OrderStatus = 'PENDING' | 'COMPLETED' | 'CANCELLED';

export interface Order {
  id: number;
  user_id: number;
  status: OrderStatus;
  items: { product_id: number; quantity: number }[];
  created_at: string;
  updated_at: string;
}

const DEMO_ID = 1;

interface Data {
  users: User[];
  /** Tokens that were logged out before they expire. */
  revoked: string[];
  orders: Order[];
  favorites: Record<string, number[]>;
}

/**
 * Users, orders and favourites. Kept in memory and written to a store after each
 * change: data/db.json locally, Upstash Redis on Vercel when it is connected
 * (otherwise /tmp, which Vercel wipes now and then). Delete the file or the
 * Redis key to start over.
 */
@Injectable()
export class DbService {
  private readonly log = new Logger(DbService.name);
  private readonly store = createStore();
  private loaded = false;
  private dirty = false;
  data: Data = this.fresh();

  constructor() {
    this.log.log(`Data store: ${this.store.name}`);
  }

  /** True when all server instances share the data (Redis). */
  get shared(): boolean {
    return this.store.shared;
  }

  /** Loads the latest data. Called before each request (shared stores change under us). */
  async refresh(): Promise<void> {
    if (this.loaded && !this.store.shared) return;
    const json = await this.store.read();
    if (json) {
      const data = JSON.parse(json);
      this.data = { ...this.fresh(), ...data, revoked: data.revoked ?? [] };
      if (this.restoreDemo()) await this.flush();
    } else {
      this.log.log('No saved data yet: starting from the demo data');
      this.dirty = true;
      await this.flush();
    }
    this.loaded = true;
  }

  /** The published demo account, which visitors share and may not remove. */
  isDemo(user: { id: number }): boolean {
    return user.id === DEMO_ID;
  }

  /**
   * Brings the demo account back when the saved data has lost it, or has it
   * without a password (the guard re-creates a deleted account that way from
   * a token still in use). True when something was changed.
   */
  private restoreDemo(): boolean {
    const found = this.data.users.find((u) => this.isDemo(u));
    if (found?.password_hash) return false;

    const { users, orders, favorites } = this.fresh();
    // First in the list, so login finds it before anyone who took its number.
    this.data.users = [users[0], ...this.data.users.filter((u) => u !== found)];
    if (!this.data.orders.some((o) => o.user_id === DEMO_ID)) {
      for (const order of orders) {
        this.data.orders.push({ ...order, id: this.nextId(this.data.orders) });
      }
    }
    this.data.favorites[DEMO_ID] ??= favorites[DEMO_ID];
    this.save();
    this.log.warn('The demo account was missing and has been restored');
    return true;
  }

  /** Marks the data as changed; it is written once the request is done. */
  save(): void {
    this.dirty = true;
  }

  async flush(): Promise<void> {
    if (!this.dirty) return;
    this.dirty = false;
    await this.store.write(JSON.stringify(this.data));
  }

  nextId(items: { id: number }[]): number {
    return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  }

  createUser(fields: Omit<User, 'id' | 'password_hash'> & { password: string }): User {
    const { password, ...rest } = fields;
    // Random ids, so two server instances never hand out the same one.
    const user: User = { id: randomInt(1000, 2_000_000_000), password_hash: hash(password), ...rest };
    this.data.users.push(user);
    this.save();
    return user;
  }

  checkPassword(user: User, password: string): boolean {
    const [salt, expected] = user.password_hash.split(':');
    if (!salt || !expected) return false;
    const actual = scryptSync(password, salt, 32);
    return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
  }

  issueToken(user: User): string {
    return signToken(user);
  }

  revoke(token: string): void {
    this.data.revoked = [...this.data.revoked.slice(-499), token];
    this.save();
  }

  private fresh(): Data {
        const now = Date.now();
    const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
    return {
      users: [
        {
          id: DEMO_ID,
          first_name: demoUser.first_name,
          last_name: demoUser.last_name,
          phone: demoUser.phone,
          password_hash: hash(demoUser.password),
          is_verified: 1,
          latitude: demoUser.latitude,
          longitude: demoUser.longitude,
        },
      ],
      revoked: [],
      orders: [
        { id: 1, user_id: 1, status: 'PENDING', items: [{ product_id: 1, quantity: 2 }, { product_id: 4, quantity: 1 }], created_at: at(1), updated_at: at(1) },
        { id: 2, user_id: 1, status: 'COMPLETED', items: [{ product_id: 6, quantity: 3 }], created_at: at(26), updated_at: at(25) },
        { id: 3, user_id: 1, status: 'COMPLETED', items: [{ product_id: 15, quantity: 1 }, { product_id: 18, quantity: 2 }], created_at: at(74), updated_at: at(73) },
        { id: 4, user_id: 1, status: 'CANCELLED', items: [{ product_id: 19, quantity: 1 }], created_at: at(120), updated_at: at(119) },
      ],
      favorites: { '1': [6, 19, 11] },
    };
  }
}

function hash(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
}
