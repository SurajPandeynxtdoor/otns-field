export type Role = 'rep' | 'manager' | 'admin';
export type RetailerStatus = 'pending' | 'active' | 'rejected';
export type OrderStatus = 'placed' | 'accepted' | 'dispatched' | 'delivered' | 'rejected' | 'cancelled';

export interface Profile {
  id: string;
  name: string;
  phone: string | null;
  role: Role;
  distributor_id: string | null;
  active: boolean;
  tier?: 'rep' | 'sales_manager' | 'regional_manager';
  reports_to?: string | null;
}

export interface Settings {
  geofence_m: number;
  ping_interval_s: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  short_name: string;
  category: string;
  pack_size: string;
  mrp: number;
  ptr: number;
  gst_rate: number;
  case_size: number;
  color: string;
  active: boolean;
  sort: number;
  /** file in the public "products" photo bucket, or null for the drawn pack */
  image_path: string | null;
}

export interface Beat {
  id: string;
  name: string;
  rep_id: string | null;
  days: number[];
  active: boolean;
}

export interface Retailer {
  id: string;
  name: string;
  owner_name: string | null;
  phone: string | null;
  outlet_type: string;
  beat_id: string;
  address: string | null;
  pincode: string | null;
  gstin: string | null;
  /** null for imported outlets until a rep's first check-in saves the location */
  lat: number | null;
  lng: number | null;
  outlet_code?: string | null;
  area?: string | null;
  zone?: string | null;
  status: RetailerStatus;
  photo_path: string | null;
  created_by: string | null;
  created_at: string;
  /** true until the row has reached the server */
  _local?: boolean;
}

export interface Attendance {
  rep_id: string;
  work_date: string;
  started_at: string;
  ended_at: string | null;
  start_lat: number | null;
  start_lng: number | null;
  end_lat: number | null;
  end_lng: number | null;
  km?: number | null; // worked out by the server at punch-out
}

export interface Visit {
  id: string;
  rep_id: string;
  retailer_id: string;
  work_date: string;
  checkin_at: string;
  checkout_at: string | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  mocked: boolean;
  distance_m: number | null;
  outside_geofence: boolean;
  photo_path: string | null;
  outcome: 'order' | 'no_order' | null;
  no_order_reason: string | null;
  order_id: string | null;
}

export interface OrderLine {
  product_id: string;
  product_name: string;
  qty: number;
  ptr: number;
  gst_rate: number;
}

export interface Order {
  id: string;
  order_no: string | null;
  retailer_id: string;
  order_date: string;
  placed_at: string;
  status: OrderStatus;
  subtotal: number;
  tax: number;
  total: number;
  note: string | null;
  items: OrderLine[];
  _local?: boolean;
}

export interface Ping {
  recorded_at: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  mocked: boolean;
  source: 'bg' | 'start' | 'end' | 'checkin';
}

/** Work waiting to be sent to the server, oldest first. */
export type Op =
  | { kind: 'attendance'; row: Attendance }
  | { kind: 'visit'; row: Visit }
  | { kind: 'retailer'; row: Omit<Retailer, '_local'> }
  | { kind: 'order'; payload: { id: string; retailer_id: string; visit_id: string | null; order_date: string; placed_at: string; note: string | null; items: { product_id: string; qty: number }[] } }
  | { kind: 'photo'; localUri: string; path: string };

export interface QueuedOp {
  qid: string;
  op: Op;
  attempts: number;
  error?: string;
}
