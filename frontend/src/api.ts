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
  can_confirm: boolean;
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

export type AdminReview = {
  id: number;
  rating: number;
  comment: string | null;
  is_hidden: boolean;
  created_at: string;
  booking_date: string;
  player_name: string;
  player_email: string;
  ground_name: string;
};

type ApiErrorBody = {
  error?: string;
  message?: string;
};

type RefreshedSession = {
  token: string;
  user: User;
};

let refreshRequest: Promise<RefreshedSession | null> | null = null;

function refreshSession(): Promise<RefreshedSession | null> {
  if (!refreshRequest) {
    const headers = new Headers();
    const currentToken = localStorage.getItem('khelhub_token');
    if (currentToken) headers.set('Authorization', `Bearer ${currentToken}`);
    refreshRequest = fetch(`${apiBaseUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers,
    })
      .then(async (response) => {
        if (response.status === 401) return null;
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const errorBody = body as ApiErrorBody | null;
          throw new Error(errorBody?.error ?? 'We could not renew your session.');
        }
        if (
          typeof body !== 'object' ||
          body === null ||
          !('token' in body) ||
          typeof body.token !== 'string' ||
          !('user' in body)
        ) {
          throw new Error('The session renewal response was invalid.');
        }
        const session = body as RefreshedSession;
        localStorage.setItem('khelhub_token', session.token);
        localStorage.setItem('khelhub_user', JSON.stringify(session.user));
        window.dispatchEvent(new CustomEvent<RefreshedSession>('khelhub:session-refreshed', {
          detail: session,
        }));
        return session;
      })
      .finally(() => {
        refreshRequest = null;
      });
  }
  return refreshRequest;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const sendRequest = () => fetch(`${apiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  let response = await sendRequest();
  if (
    response.status === 401 &&
    headers.has('Authorization') &&
    path !== '/auth/refresh'
  ) {
    const refreshedSession = await refreshSession();
    if (refreshedSession) {
      headers.set('Authorization', `Bearer ${refreshedSession.token}`);
      response = await sendRequest();
    }
    if (!refreshedSession || response.status === 401) {
      window.dispatchEvent(new Event('khelhub:session-expired'));
    }
  }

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

export function assetUrl(value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  const apiOrigin = new URL(apiBaseUrl, window.location.origin).origin;
  return new URL(value, apiOrigin).toString();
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
