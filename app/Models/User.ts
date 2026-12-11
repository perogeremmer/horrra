import { BaseModel } from "./BaseModel";
import type { Row } from "../Database/types";
import { keyOf } from "./relations";
import type { PostRow } from "./Post";

export interface UserRow extends Row {
  id: number;
  name: string;
  email: string;
  password_hash: string | null;
  role: string;
  created_at: string;
  updated_at: string;
}

export class UserModel extends BaseModel {
  readonly table = "users";
  readonly fillable = ["name", "email", "password_hash", "role"];

  findByEmail(email: string) {
    return this.first<UserRow>("email", email);
  }

  async exists(email: string): Promise<boolean> {
    return (await this.findByEmail(email)) !== null;
  }

  /** hasMany relation: `await User.posts(user.id).get()`. */
  posts(user: UserRow | number | string) {
    return this.hasMany<PostRow>("posts", "user_id", keyOf(user), { orderBy: "id" });
  }

  /** hasMany relation to the uploads table. */
  uploads(user: UserRow | number | string) {
    return this.hasMany("uploads", "user_id", keyOf(user), { orderBy: "id", direction: "DESC" });
  }

  /** Raw join query example (posts → users). */
  withPostCounts() {
    return this.raw<{ id: number; name: string; email: string; posts: number }>(
      `SELECT u.id, u.name, u.email, COUNT(p.id) AS posts
       FROM users u
       LEFT JOIN posts p ON p.user_id = u.id
       GROUP BY u.id
       ORDER BY u.id ASC`,
    );
  }
}

/** User without the secret columns, safe to send in a response. */
export type PublicUser = Omit<UserRow, "password_hash">;

export function publicUser(row: UserRow): PublicUser {
  const { password_hash: _passwordHash, ...rest } = row;
  return rest;
}

/** Single instance, used like `User::` in Laravel. */
export const User = new UserModel();
