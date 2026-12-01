/** Request/response shapes for foundation routes. Team routes add their own shapes here. */
import type { City, Profile, Role } from "./types.ts";

/** GET /api/me */
export interface MeResponse {
  profile: Pick<Profile, "user_id" | "full_name" | "role" | "city_id" | "agency_id">;
  email: string | null;
  city: City | null;
  agency: { id: string; name_he: string; agency_code: string } | null;
  clock: ClockState | null;
}

/** Simulated clock of a city. Real time unless the simulator moves it. */
export interface ClockState {
  /** ISO time of the city's clock now. */
  now: string;
  /** 1 = real time. */
  speed: number;
  simulated: boolean;
}

/** Every error response from the server. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/** Landing route after login, per role. */
export const HOME_ROUTE: Record<Role, string> = {
  city_commander: "/status",
  city_operator: "/status",
  agency_user: "/agency",
  admin: "/admin",
};

// ---------------------------------------------------------------------------
// Admin API (/api/admin/*), system admin only
// ---------------------------------------------------------------------------

export interface AdminCity {
  id: string;
  city_code: string;
  name_he: string;
  center_lat: number;
  center_lng: number;
  default_zoom: number;
  created_at: string;
  user_count: number;
  agency_count: number;
}

export interface AdminAgency {
  id: string;
  agency_code: string;
  name_he: string;
  category: import("./types.ts").AgencyCategory;
  default_confidence: number;
  active: boolean;
  created_at: string;
  /** City ids this agency may report to. */
  city_ids: string[];
  user_count: number;
  active_key_count: number;
}

export interface AdminUser {
  user_id: string;
  email: string | null;
  full_name: string;
  role: Role;
  city_id: string | null;
  agency_id: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  banned: boolean;
}

export interface AdminApiKey {
  id: string;
  agency_id: string;
  label: string;
  revoked: boolean;
  last_used_at: string | null;
  created_at: string;
}

export interface AdminOverview {
  cities: AdminCity[];
  agencies: AdminAgency[];
  users: AdminUser[];
  keys: AdminApiKey[];
}

/** Returned once when a user is created: the temporary password is never shown again. */
export interface CreatedUserResponse {
  user: AdminUser;
  temporaryPassword: string;
}

/** Returned once when a key is issued: the plaintext key is never shown again. */
export interface IssuedKeyResponse {
  key: AdminApiKey;
  plaintext: string;
}
