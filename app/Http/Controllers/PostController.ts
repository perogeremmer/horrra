import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest } from "../FormRequest";
import { paginationRequest } from "../requests";
import { HttpError } from "../../Support/HttpError";
import { Post, type PostRow } from "../../Models/Post";
import { User } from "../../Models/User";
import type { AppContext } from "../context";

const createPostRequest = formRequest(
  z.object({
    user_id: z.coerce.number().int().positive(),
    title: z.string().trim().min(1).max(180),
    body: z.string().max(10_000).optional(),
    published: z.coerce.boolean().optional(),
  }),
  "Data post tidak valid",
);

export class PostController extends Controller {
  /** GET /api/posts */
  index = async (c: AppContext) => {
    const { page, per_page: perPage } = await paginationRequest.validateQuery(c);
    const result = await Post.paginate<PostRow>(page, perPage);
    return c.json({ data: result.data, meta: { ...result, data: undefined } });
  };

  /** GET /api/posts/:id */
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const post = await Post.find<PostRow>(id);
    if (!post) throw HttpError.notFound(`Post dengan id ${id} tidak ditemukan`);

    const author = await Post.author(post).get();
    return c.json({ data: { ...post, author } });
  };

  /** POST /api/posts */
  store = async (c: AppContext) => {
    const data = await createPostRequest.validate(c);

    const author = await User.find(data.user_id);
    if (!author) throw HttpError.unprocessable("user_id tidak ditemukan");

    const post = await Post.create<PostRow>({
      user_id: data.user_id,
      title: data.title,
      body: data.body ?? "",
      published: data.published ?? false,
    });

    return c.json({ data: post }, 201);
  };
}
