import { BaseModel } from "@horrra/core/Models/BaseModel";
import { keyOf } from "@horrra/core/Models/relations";
import type { UserRow } from "../../database/schema";
// @demo:start
import type { PostRow } from "../../database/schema";
// @demo:end

export type { UserRow } from "../../database/schema";

export class UserModel extends BaseModel<UserRow> {
  readonly table = "users";
  readonly fillable: readonly (keyof UserRow & string)[] = ["name", "email", "password_hash", "role"];

  findByEmail(email: string) {
    return this.first("email", email);
  }

  async exists(email: string): Promise<boolean> {
    return (await this.findByEmail(email)) !== null;
  }

  // @demo:start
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
  // @demo:end
}

/** User without the secret columns, safe to send in a response. */
export type PublicUser = Omit<UserRow, "password_hash">;

export function publicUser(row: UserRow): PublicUser {
  const { password_hash: _passwordHash, ...rest } = row;
  return rest;
}

/** Single instance, used like `User::` in Laravel. */
export const User = new UserModel();
