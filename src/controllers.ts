import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException,
  Param, ParseIntPipe, Post, Put, Req, UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthedRequest, Public } from './auth.guard';
import { DbService } from './db.service';
import { productCategories, products, shops, shopTypes } from './seed';
import { orderJson, productJson, shopJson, userJson } from './serializers';
import { demoCode, hashCode, newCode } from './tokens';

const text = (value: unknown, field: string, min = 1, max = 100): string => {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min || s.length > max) {
    throw new BadRequestException(`${field} must be ${min}-${max} characters`);
  }
  return s;
};

const phone = (value: unknown): number => {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 12) {
    throw new BadRequestException('phone number format is not correct');
  }
  return Number(digits);
};

const search = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

@ApiTags('Auth')
@ApiBearerAuth()
@Controller()
export class AuthController {
  constructor(private readonly db: DbService) {}

  @Public()
  @ApiOperation({ summary: 'Log in; returns the user and a token' })
  @ApiBody({ schema: { type: 'object', example: { phone: '0912345678', password: 'password123' } } })
  @Post('login')
  @HttpCode(200)
  login(@Body() body: { phone?: unknown; password?: unknown }) {
    const user = this.db.data.users.find((u) => u.phone === phone(body.phone));
    if (!user || !this.db.checkPassword(user, String(body.password ?? ''))) {
      throw new UnauthorizedException('Wrong phone number or password');
    }
    return { user: userJson(user), token: this.db.issueToken(user) };
  }

  @Public()
  @ApiOperation({ summary: 'Create an account; the demo server returns the code as otp' })
  @ApiBody({ schema: { type: 'object', example: { first_name: 'Sam', last_name: 'Demo', phone: '0944000111', password: 'secret123' } } })
  @Post('register')
  register(@Body() body: Record<string, unknown>) {
    const number = phone(body.phone);
    if (this.db.data.users.some((u) => u.phone === number)) {
      throw new ConflictException('This phone number already has an account');
    }
    const user = this.db.createUser({
      first_name: text(body.first_name, 'first name', 2, 20),
      last_name: text(body.last_name, 'last name', 2, 20),
      phone: number,
      password: text(body.password, 'password', 8, 20),
      is_verified: 0,
      latitude: null,
      longitude: null,
    });
    const code = newCode();
    user.otp_hash = hashCode(user.id, code);
    return { user: userJson(user), token: this.db.issueToken(user), ...demoCode(code) };
  }

  @ApiOperation({ summary: 'Check the sign-up code (token from register)' })
  @ApiBody({ schema: { type: 'object', example: { otp: '123456' } } })
  @Post('register/otp')
  @HttpCode(200)
  otp(@Req() req: AuthedRequest, @Body() body: { otp?: unknown }) {
    const code = String(body.otp ?? '').trim();
    if (!req.user.otp_hash || hashCode(req.user.id, code) !== req.user.otp_hash) {
      throw new BadRequestException('The code is not correct');
    }
    req.user.is_verified = 1;
    req.user.otp_hash = null;
    this.db.save();
    // A new token, so other server instances also see the account as verified.
    return { status: true, token: this.db.issueToken(req.user) };
  }

  @ApiOperation({ summary: 'Send a new sign-up code' })
  @Post('register/resend')
  @HttpCode(200)
  resend(@Req() req: AuthedRequest) {
    if (req.user.is_verified) throw new BadRequestException('This account is already verified');
    const code = newCode();
    req.user.otp_hash = hashCode(req.user.id, code);
    this.db.save();
    return { status: true, token: this.db.issueToken(req.user), ...demoCode(code) };
  }

  @ApiOperation({ summary: 'End the session; the token stops working' })
  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: AuthedRequest) {
    this.db.revoke(req.token);
    return { status: true };
  }
}

@ApiTags('Profile')
@ApiBearerAuth()
@Controller('profile')
export class ProfileController {
  constructor(private readonly db: DbService) {}

  @ApiOperation({ summary: 'The signed-in user' })
  @Get()
  get(@Req() req: AuthedRequest) {
    return { user: userJson(req.user) };
  }

  @ApiOperation({ summary: 'Update name and delivery location; returns a fresh token' })
  @ApiBody({ schema: { type: 'object', example: { first_name: 'Sam', last_name: 'Demo', latitude: 33.51, longitude: 36.29 } } })
  @Put()
  update(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const firstName = text(body.first_name, 'first name', 2, 20);
    const lastName = text(body.last_name, 'last name', 2, 20);
    // Everyone shares the demo account: its location may change, its name stays.
    if (!this.db.isDemo(req.user)) {
      req.user.first_name = firstName;
      req.user.last_name = lastName;
    }
    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    if (body.latitude != null && body.longitude != null && Number.isFinite(lat) && Number.isFinite(lng)) {
      req.user.latitude = lat;
      req.user.longitude = lng;
    }
    this.db.save();
    return { user: userJson(req.user), token: this.db.issueToken(req.user) };
  }

  @ApiOperation({ summary: 'Delete the account and its orders' })
  @Delete()
  remove(@Req() req: AuthedRequest) {
    if (this.db.isDemo(req.user)) {
      throw new ForbiddenException('The demo account is shared and cannot be deleted');
    }
    const id = req.user.id;
    this.db.data.users = this.db.data.users.filter((u) => u.id !== id);
    this.db.data.orders = this.db.data.orders.filter((o) => o.user_id !== id);
    delete this.db.data.favorites[id];
    this.db.revoke(req.token);
    return { status: true };
  }
}

@ApiTags('Shops and dishes')
@ApiBearerAuth()
@Controller()
export class CatalogController {
  /** Shop types, e.g. "Pizza". */
  @ApiOperation({ summary: 'Shop types' })
  @Get('type')
  types() {
    return shopTypes;
  }

  /** Product categories that a shop sells. */
  @ApiOperation({ summary: 'Dish categories a shop sells' })
  @Get('type/:shopId/store')
  shopCategories(@Param('shopId', ParseIntPipe) shopId: number) {
    const ids = new Set(products.filter((p) => p.store_Id === shopId).map((p) => p.category_Id));
    return productCategories.filter((c) => ids.has(c.id));
  }

  @ApiOperation({ summary: 'All dish categories' })
  @Get('category')
  categories() {
    return productCategories;
  }

  @ApiOperation({ summary: 'All shops' })
  @Get('store')
  shops() {
    return shops.map(shopJson);
  }

  @ApiOperation({ summary: 'Shops of one type' })
  @Get('store/:typeId/type')
  shopsOfType(@Param('typeId', ParseIntPipe) typeId: number) {
    return shops.filter((s) => s.type_ids.includes(typeId)).map(shopJson);
  }

  @ApiOperation({ summary: 'One shop' })
  @Get('store/:id')
  shop(@Param('id', ParseIntPipe) id: number) {
    const shop = shops.find((s) => s.id === id);
    if (!shop) throw new NotFoundException('Shop not found');
    return shopJson(shop);
  }

  @ApiOperation({ summary: 'Search shops by name' })
  @ApiBody({ schema: { type: 'object', example: { store_name: 'burger' } } })
  @Post('store/search')
  @HttpCode(200)
  searchShops(@Body() body: { store_name?: unknown }) {
    const q = search(body.store_name);
    return shops.filter((s) => s.store_name.toLowerCase().includes(q)).map(shopJson);
  }

  @ApiOperation({ summary: "A shop's dishes" })
  @Get('product/:shopId/store')
  shopProducts(@Param('shopId', ParseIntPipe) shopId: number) {
    return products.filter((p) => p.store_Id === shopId).map(productJson);
  }

  @ApiOperation({ summary: 'Search dishes by name' })
  @ApiBody({ schema: { type: 'object', example: { product_name: 'pizza' } } })
  @Post('product/search')
  @HttpCode(200)
  searchProducts(@Body() body: { product_name?: unknown }) {
    const q = search(body.product_name);
    return products.filter((p) => p.product_name.toLowerCase().includes(q)).map(productJson);
  }
}

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('order')
export class OrderController {
  constructor(private readonly db: DbService) {}

  @ApiOperation({ summary: "The user's orders, newest first" })
  @Get()
  list(@Req() req: AuthedRequest) {
    return this.db.data.orders
      .filter((o) => o.user_id === req.user.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((o) => orderJson(o, products));
  }

  @ApiOperation({ summary: 'Place an order from the cart' })
  @ApiBody({ schema: { type: 'array', example: [{ product_id: 1, quantity: 2 }] } })
  @Post()
  create(@Req() req: AuthedRequest, @Body() body: unknown) {
    if (!Array.isArray(body) || body.length === 0) {
      throw new BadRequestException('The cart is empty');
    }
    const items = body.map((line) => {
      const product = products.find((p) => p.id === Number(line?.product_id));
      const quantity = Number(line?.quantity);
      if (!product || !Number.isInteger(quantity) || quantity < 1) {
        throw new BadRequestException('The cart has a product that is not available');
      }
      return { product_id: product.id, quantity };
    });
    const now = new Date().toISOString();
    const order = { id: this.db.nextId(this.db.data.orders), user_id: req.user.id, status: 'PENDING' as const, items, created_at: now, updated_at: now };
    this.db.data.orders.push(order);
    this.db.save();
    return orderJson(order, products);
  }

  @ApiOperation({ summary: 'Cancel a pending order' })
  @Delete('cancelled/:id')
  cancel(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const order = this.db.data.orders.find((o) => o.id === id && o.user_id === req.user.id);
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'PENDING') throw new BadRequestException('Only pending orders can be cancelled');
    order.status = 'CANCELLED';
    order.updated_at = new Date().toISOString();
    this.db.save();
    return orderJson(order, products);
  }
}

@ApiTags('Favourites')
@ApiBearerAuth()
@Controller('favorite')
export class FavoriteController {
  constructor(private readonly db: DbService) {}

  private ids(req: AuthedRequest): number[] {
    return (this.db.data.favorites[req.user.id] ??= []);
  }

  @ApiOperation({ summary: 'Favourite dishes' })
  @Get()
  list(@Req() req: AuthedRequest) {
    const ids = this.ids(req);
    return products.filter((p) => ids.includes(p.id)).map(productJson);
  }

  @ApiOperation({ summary: 'Is this dish a favourite?' })
  @Get('isFavorite/:id')
  isFavorite(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return { isFavorite: this.ids(req).includes(id) };
  }

  @ApiOperation({ summary: 'Add a favourite' })
  @Post(':id')
  add(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    if (!products.some((p) => p.id === id)) throw new NotFoundException('Product not found');
    const ids = this.ids(req);
    if (!ids.includes(id)) ids.push(id);
    this.db.save();
    return { status: true };
  }

  @ApiOperation({ summary: 'Remove a favourite' })
  @Delete(':id')
  remove(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    this.db.data.favorites[req.user.id] = this.ids(req).filter((x) => x !== id);
    this.db.save();
    return { status: true };
  }
}

/** GET /api: a quick check that the deployment works and where data is kept. */
@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(private readonly db: DbService) {}

  @ApiOperation({ summary: 'Health check: is the API up, and is storage shared?' })
  @Public()
  @Get()
  health() {
    return {
      name: 'Talabatak demo API',
      ok: true,
      sharedStorage: this.db.shared,
      // The deployed commit on Vercel, so CI can wait for a push to go live.
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    };
  }
}
