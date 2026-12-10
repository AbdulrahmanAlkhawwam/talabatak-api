import { Order, User } from './db.service';
import { Product, Shop } from './seed';

/** JSON shapes the Flutter models parse. Prices are strings, as the app expects. */

export const userJson = (user: User) => ({
  id: user.id,
  first_name: user.first_name,
  last_name: user.last_name,
  phone: user.phone,
  is_verified: user.is_verified,
  latitude: user.latitude,
  longitude: user.longitude,
});

export const shopJson = (shop: Shop) => {
  const { type_ids, ...rest } = shop;
  return rest;
};

export const productJson = (product: Product) => ({ ...product, price: product.price.toFixed(2) });

export const orderJson = (order: Order, products: Product[]) => {
  const lines = order.items
    .map((item) => ({ item, product: products.find((p) => p.id === item.product_id) }))
    .filter((line): line is { item: Order['items'][number]; product: Product } => !!line.product);
  const total = lines.reduce((sum, { item, product }) => sum + item.quantity * product.price, 0);
  return {
    id: order.id,
    status: order.status,
    total_price: total.toFixed(2),
    created_at: order.created_at,
    updated_at: order.updated_at,
    products: lines.map(({ item, product }) => ({ ...productJson(product), pivot: { quantity: item.quantity } })),
  };
};
