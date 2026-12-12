/**
 * Row shapes for the framework owned token tables.
 *
 * The app declares them in `database/schema.ts` with `defineTable`, but the
 * shape itself belongs to the framework, so it lives here and the app imports
 * it. This keeps `App\Models` and the schema in sync without the package
 * importing application code.
 */
export interface RefreshTokenRow {
  id: number;
  user_id: number;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string | null;
  last_used_at: string | null;
  user_agent: string | null;
  ip: string | null;
}

export interface RememberTokenRow {
  id: number;
  user_id: number;
  selector: string;
  validator_hash: string;
  expires_at: string;
  created_at: string | null;
  user_agent: string | null;
  ip: string | null;
}
