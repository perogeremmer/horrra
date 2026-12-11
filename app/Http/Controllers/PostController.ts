import { z } from "zod";
import { Controller } from "./Controller";
import { HttpError } from "../../Support/HttpError";
import { Post, type PostRow } from "../../Models/Post";
import { User } from "../../Models/User";
import type { AppContext } from "../context";

const createPostSchema = z.object({
  user_id: z.coerce.number().int().positive(),
  title: z.string().trim().min(1).max(180),
  body: z.string().max(10_000).optional(),
  published: z.coerce.boolean().optional(),
});

export class PostController extends Controller {
  /** GET /api/posts */
  index = async (c: AppContext) => {
    const page = Number(c.req.query("page") ?? 1);
    const perPage = Number(c.req.query("per_page") ?? 15);
    const result = await Post.paginate<PostRow>(page, perPage);
    return c.json({ data: result.data, meta: { ...result, data: undefined } });
  };

  /** GET /api/posts/:id */
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const post = await Post.find<PostRow>(id);
    if (!post) throw HttpError.notFound(`Post dengan id ${id} tidak ditemukan`);
    const author = await Post.author(id);
    return c.json({ data: { ...post, author } });
  };

  /** POST /api/posts */
  store = async (c: AppContext) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = createPostSchema.safeParse(payload);

    if (!parsed.success) {
      throw HttpError.unprocessable("Data post tidak valid", parsed.error.flatten());
    }

    const author = await User.find(parsed.data.user_id);
    if (!author) throw HttpError.unprocessable("user_id tidak ditemukan");

    const post = await Post.create<PostRow>({
      user_id: parsed.data.user_id,
      title: parsed.data.title,
      body: parsed.data.body ?? "",
      published: parsed.data.published ?? false,
    });

    return c.json({ data: post }, 201);
  };
}
