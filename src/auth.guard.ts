import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DbService, User } from './db.service';

export const Public = () => SetMetadata('public', true);

/** Accepts "Authorization: Bearer <token>" and puts the user on request.user. */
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
    const userId = this.db.data.tokens[token];
    const user = this.db.data.users.find((u) => u.id === userId);
    if (!user) {
      throw new UnauthorizedException('Not logged in');
    }
    request.user = user;
    request.token = token;
    return true;
  }
}

export type AuthedRequest = { user: User; token: string };
