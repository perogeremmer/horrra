import { BaseModel } from "./BaseModel";
import type { Row } from "../Database/types";
import { keyOf } from "./relations";
import type { UserRow } from "./User";

export interface PostRow extends Row {
  id: number;
  user_id: number;
  title: string;
  body: string;
  published: number;
  created_at: string;
  updated_at: string;
}

export class PostModel extends BaseModel {
  readonly table = "posts";
  readonly fillable = ["user_id", "title", "body", "published"];

  byUser(userId: number | string) {
    return this.where<PostRow>("user_id", userId);
  }

  /** belongsTo relation: `await Post.author(post.user_id).get()`. */
  author(post: PostRow | number | string) {
    return this.belongsTo<UserRow>("users", "id", keyOf(post, "user_id"));
  }
}

export const Post = new PostModel();
