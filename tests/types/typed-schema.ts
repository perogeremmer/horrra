/**
 * Compile-time checks for the typed model layer.
 *
 * `tsc` runs this file (it lives inside tests/**), and every `@ts-expect-error`
 * fails the build once the error disappears, so the guarantees cannot silently
 * regress.
 */
import { User, type UserRow } from "../../app/Models/User";
import { Post, type PostRow } from "../../app/Models/Post";
import type { RowFor } from "../../database/schema";

export async function typedReads(): Promise<void> {
  // Return types follow the model, without call site generics.
  const user: UserRow | null = await User.find(1);
  const byEmail: UserRow | null = await User.first("email", "budi@example.com");
  const admins: UserRow[] = await User.where("role", "admin");
  const all: UserRow[] = await User.all();
  const paginated: UserRow[] = (await User.paginate(1, 10)).data;

  const post: PostRow | null = await Post.find(1);
  const published: PostRow[] = await Post.where("published", 1);

  void [user, byEmail, admins, all, paginated, post, published];
}

export async function typedSchemaMap(): Promise<void> {
  const fromMap: RowFor<"users"> = (await User.find(1)) as UserRow;
  void fromMap;
}

export async function rejectedCalls(): Promise<void> {
  // @ts-expect-error "emial" is not a column of users
  await User.where("emial", "x");

  // @ts-expect-error the id column is a number
  await User.where("id", "not-a-number");

  // @ts-expect-error posts have no "author" column
  await Post.first("author", "budi");

  // @ts-expect-error the role column is a string
  await User.where("role", 123);
}
