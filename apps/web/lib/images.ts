import { SUPABASE_URL } from "./env";

/** Public web address of a product photo stored in the "products" bucket. */
export const productImageUrl = (path: string | null | undefined) =>
  path ? `${SUPABASE_URL}/storage/v1/object/public/products/${path.split("/").map(encodeURIComponent).join("/")}` : null;
