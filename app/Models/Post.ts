import { BaseModel } from "@horrra/core/Models/BaseModel";
import { keyOf } from "@horrra/core/Models/relations";
import type { PostRow, UserRow } from "../../database/schema";

export type { PostRow } from "../../database/schema";

export class PostModel extends BaseModel<PostRow> {
  readonly table = "posts";
  readonly fillable: readonly (keyof PostRow & string)[] = ["user_id", "title", "body", "published"];

  byUser(userId: number | string) {
    return this.where("user_id", Number(userId));
  }

  /** belongsTo relation: `await Post.author(post.user_id).get()`. */
  author(post: PostRow | number | string) {
    return this.belongsTo<UserRow>("users", "id", keyOf(post, "user_id"));
  }
}

export const Post = new PostModel();
