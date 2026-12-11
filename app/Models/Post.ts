import { BaseModel } from "./BaseModel";
import type { Row } from "../Database/types";
import { Database } from "../Database/Database";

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

  byUser(userId: number) {
    return this.where<PostRow>("user_id", userId);
  }

  /** Relasi sederhana tanpa ORM berat. */
  author(postId: number) {
    return Database.first<{ id: number; name: string; email: string }>(
      `SELECT u.id, u.name, u.email
       FROM posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = ? LIMIT 1`,
      [postId],
    );
  }
}

export const Post = new PostModel();
