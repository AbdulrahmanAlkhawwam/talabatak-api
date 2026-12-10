import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DbService, User } from './db.service';
import { readToken } from './tokens';

export const Public = () => SetMetadata('public', true);

/** Accepts a signed "Authorization: Bearer <token>" and puts the user on request.user. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly db: DbService, private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest();
    const header: string = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const signed = readToken(token);
    if (!signed || this.db.data.revoked.includes(token)) {
      throw new UnauthorizedException('Not logged in');
    }
    let user = this.db.data.users.find((u) => u.id === signed.id);
    if (!user) {
      // Signed up on another server instance: take the account over from the token.
      user = { ...signed, password_hash: '' };
      this.db.data.users.push(user);
      this.db.save();
    } else if (!this.db.shared) {
      // Without shared storage this instance may hold an old copy; the app always
      // keeps the newest token (sign-up, verification and profile edits send one).
      Object.assign(user, signed);
    }
    request.user = user;
    request.token = token;
    return true;
  }
}

export type AuthedRequest = { user: User; token: string };
