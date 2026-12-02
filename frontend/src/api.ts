export const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

export type Ground = {
  id: number;
  owner_id: number;
  name: string;
  sport_type: string;
  location: string;
  map_url: string | null;
  price_per_hour: number | string;
  opening_time: string;
  closing_time: string;
  facilities: string[] | null;
  rules: string | null;
  description: string | null;
  images: string[] | null;
  is_available: boolean;
  average_rating?: number | string | null;
  review_count?: number;
};

export type Slot = {
  startTime: string;
  endTime: string;
  available: boolean;
};

export type Booking = {
  id: number;
  ground_id: number;
  ground_name: string;
  location: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  booking_status: 'pending' | 'confirmed' | 'cancelled';
  payment_method: 'on_site' | 'online';
  payment_status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
  price_at_booking: number | string;
  rules_at_booking: string;
  can_review?: boolean;
  review_id?: number | null;
  review_rating?: number | null;
  review_comment?: string | null;
};

export type GroundReview = {
  id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
  player_name: string;
  booking_date: string;
};

export type User = {
  id: number;
  name: string;
  email: string;
  role: string;
};

export type Profile = User & {
  phone: string | null;
  address: string | null;
  is_verified: boolean;
  created_at?: string;
};

export type OwnerBooking = {
  id: number;
  user_id: number;
  player_name: string;
  player_phone: string | null;
  ground_id: number;
  ground_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  booking_status: 'pending' | 'confirmed' | 'cancelled';
  payment_method: 'on_site' | 'online';
  payment_status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
  price_at_booking: number | string;
  rules_at_booking: string;
};

export type OwnerRequest = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  created_at: string;
};

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  role: string;
  is_verified: boolean;
  created_at: string;
};

export type AdminGround = Ground & {
  owner_name: string;
  owner_email: string;
  created_at: string;
};

export type AdminBooking = {
  id: number;
  user_id: number;
  player_name: string;
  player_email: string;
  ground_id: number;
  ground_name: string;
  owner_id: number;
  owner_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  booking_status: 'pending' | 'confirmed' | 'cancelled';
  payment_method: 'on_site' | 'online';
  payment_status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
  price_at_booking: number | string;
  created_at: string;
  can_cancel: boolean;
};

type ApiErrorBody = {
  error?: string;
  message?: string;
};

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers,
  });

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null;
    throw new Error(errorBody?.error ?? errorBody?.message ?? `Request failed (${response.status})`);
  }

  return body as T;
}

export function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatTime(value: string): string {
  return value.slice(0, 5);
}
