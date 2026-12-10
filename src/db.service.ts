import { Injectable, Logger } from '@nestjs/common';
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { demoUser } from './seed';

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  phone: number;
  password_hash: string;
  is_verified: 0 | 1;
  latitude: number | null;
  longitude: number | null;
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

interface Data {
  users: User[];
  tokens: Record<string, number>;
  orders: Order[];
  favorites: Record<string, number[]>;
}

const FILE = join(__dirname, '..', 'data', 'db.json');

/**
 * Users, sessions, orders and favourites. Kept in memory and saved to data/db.json,
 * so restarting the server keeps everyone logged in. Delete that file to start over.
 */
@Injectable()
export class DbService {
  private readonly log = new Logger(DbService.name);
  readonly data: Data;

  constructor() {
    this.data = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : this.fresh();
    this.save();
  }

  save(): void {
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(this.data, null, 2));
  }

  nextId(items: { id: number }[]): number {
    return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  }

  createUser(fields: Omit<User, 'id' | 'password_hash'> & { password: string }): User {
    const { password, ...rest } = fields;
    const user: User = { id: this.nextId(this.data.users), password_hash: hash(password), ...rest };
    this.data.users.push(user);
    this.save();
    return user;
  }

  checkPassword(user: User, password: string): boolean {
    const [salt, expected] = user.password_hash.split(':');
    const actual = scryptSync(password, salt, 32);
    return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
  }

  issueToken(user: User): string {
    const token = randomBytes(24).toString('hex');
    this.data.tokens[token] = user.id;
    this.save();
    return token;
  }

  private fresh(): Data {
    this.log.log('Creating data/db.json with the demo account');
    const now = Date.now();
    const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
    return {
      users: [
        {
          id: 1,
          first_name: demoUser.first_name,
          last_name: demoUser.last_name,
          phone: demoUser.phone,
          password_hash: hash(demoUser.password),
          is_verified: 1,
          latitude: demoUser.latitude,
          longitude: demoUser.longitude,
        },
      ],
      tokens: {},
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
