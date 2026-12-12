import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest } from "@horrra/core/Http/FormRequest";
import { limitRequest, paginationRequest } from "@horrra/core/Http/requests";
import { Database } from "@horrra/core/Database/Database";
import { HttpError } from "@horrra/core/Support/HttpError";
import { hashPassword } from "@horrra/core/Support/hash";
import { Queue } from "@horrra/core/Queue/Queue";
import { User, publicUser, type UserRow } from "../../Models/User";
import { Post } from "../../Models/Post";
import type { AppContext } from "@horrra/core/Http/context";

const createUserRequest = formRequest(
  z.object({
    name: z.string().trim().min(1, "Name is required").max(100),
    email: z.string().trim().email("Invalid email").max(255),
    password: z.string().min(8, "Password must be at least 8 characters").max(200).optional(),
    role: z.enum(["user", "admin"]).optional(),
  }),
  "Invalid user data",
);

export class UserController extends Controller {
  /** GET /users: HTML page. */
  webIndex = async (c: AppContext) => {
    const users = await User.all();
    return c.html(this.render("users/index.eta", { title: "Users", users }));
  };

  /** GET /api/users: JSON. */
  apiIndex = async (c: AppContext) => {
    const { page, per_page: perPage } = await paginationRequest.validateQuery(c);
    const result = await User.paginate(page, perPage);
    return c.json({
      data: result.data.map(publicUser),
      meta: { ...result, data: undefined },
    });
  };

  /** GET /api/users/:id */
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const user = await User.find(id);
    if (!user) throw HttpError.notFound(`User with id ${id} not found`);
    return c.json({ data: publicUser(user) });
  };

  /** POST /api/users */
  store = async (c: AppContext) => {
    const { name, email, password, role } = await createUserRequest.validate(c);

    if (await User.exists(email)) {
      throw new HttpError(409, `Email ${email} is already registered`);
    }

    const user = await User.create({
      name,
      email,
      role: role ?? "user",
      password_hash: password ? await hashPassword(password) : null,
    });

    // Example queue usage: the welcome email is sent asynchronously.
    await Queue.dispatch("send-welcome-email", {
      userId: user.id,
      email: user.email,
      name: user.name,
    });

    return c.json(
      {
        data: publicUser(user),
        message: "User created & welcome email job queued",
      },
      201,
    );
  };

  /** DELETE /api/users/:id */
  destroy = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const deleted = await User.delete(id);
    if (deleted === 0) throw HttpError.notFound(`User with id ${id} not found`);
    return c.json({ message: `User ${id} deleted`, deleted });
  };

  /** GET /api/raw/users: raw query example (join + aggregation). */
  raw = async (c: AppContext) => {
    const { limit } = await limitRequest.validateQuery(c);

    const rows = await Database.raw<{ id: number; name: string; email: string; posts: number }>(
      `SELECT u.id, u.name, u.email, COUNT(p.id) AS posts
       FROM users u
       LEFT JOIN posts p ON p.user_id = u.id
       GROUP BY u.id
       ORDER BY posts DESC, u.id ASC
       LIMIT ?`,
      [limit],
    );

    return c.json({
      data: rows,
      sql: "SELECT u.id, u.name, u.email, COUNT(p.id) AS posts FROM users u LEFT JOIN posts p ...",
    });
  };

  /** GET /api/users/:id/posts */
  posts = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const user = await User.find(id);
    if (!user) throw HttpError.notFound(`User with id ${id} not found`);
    return c.json({ data: await Post.byUser(id) });
  };
}
