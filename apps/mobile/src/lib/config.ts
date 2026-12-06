// Values come from apps/mobile/.env (see .env.example). EXPO_PUBLIC_ values are baked into the app at build time.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

// Reps sign in with mobile number + 6-digit PIN. Under the hood that is a Supabase
// email login of <mobile>@<REP_EMAIL_DOMAIN>. Must match REP_EMAIL_DOMAIN in apps/web.
export const REP_EMAIL_DOMAIN = process.env.EXPO_PUBLIC_REP_EMAIL_DOMAIN ?? 'rep.onlytruth.app';

export const LOCATION_TASK = 'otf-background-location';
export const PHOTO_BUCKET = 'photos';

/** Public address of a product photo (the "products" bucket is public). */
export const productImageUrl = (path: string | null | undefined) =>
  path && SUPABASE_URL ? `${SUPABASE_URL.trim().replace(/\/+$/, '')}/storage/v1/object/public/products/${path.split('/').map(encodeURIComponent).join('/')}` : null;

export const NO_ORDER_REASONS = [
  'Stock still available',
  'Owner not present',
  'Shop closed',
  'Price / margin concern',
  'Credit / payment pending',
  'Will order next visit',
];

export const OUTLET_TYPES = [
  'Kirana / general store',
  'Supermarket',
  'Chemist',
  'Pan & cold drinks',
  'Dry fruits',
  'Bakery & sweets',
  'Gym / café',
];
