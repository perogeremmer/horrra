import { z } from "zod";
import { Controller } from "./Controller";
import { Database } from "../../Database/Database";
import { HttpError } from "../../Support/HttpError";
import { hashPassword } from "../../Support/hash";
import { Queue } from "../../Queue/Queue";
import { User, publicUser, type UserRow } from "../../Models/User";
import { Post } from "../../Models/Post";
import type { AppContext } from "../context";

const createUserSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(100),
  email: z.string().trim().email("Email tidak valid").max(255),
  password: z.string().min(8, "Password minimal 8 karakter").max(200).optional(),
  role: z.enum(["user", "admin"]).optional(),
});

export class UserController extends Controller {
  /** GET /users: halaman HTML. */
  webIndex = async (c: AppContext) => {
    const users = await User.all<UserRow>();
    return c.html(this.render("users/index.eta", { title: "Users", users }));
  };

  /** GET /api/users: JSON. */
  apiIndex = async (c: AppContext) => {
    const page = Number(c.req.query("page") ?? 1);
    const perPage = Number(c.req.query("per_page") ?? 15);
    const result = await User.paginate<UserRow>(page, perPage);
    return c.json({
      data: result.data.map(publicUser),
      meta: { ...result, data: undefined },
    });
  };

  /** GET /api/users/:id */
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const user = await User.find<UserRow>(id);
    if (!user) throw HttpError.notFound(`User dengan id ${id} tidak ditemukan`);
    return c.json({ data: publicUser(user) });
  };

  /** POST /api/users */
  store = async (c: AppContext) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = createUserSchema.safeParse(payload);

    if (!parsed.success) {
      throw HttpError.unprocessable("Data user tidak valid", parsed.error.flatten());
    }

    const { name, email, password, role } = parsed.data;

    if (await User.exists(email)) {
      throw new HttpError(409, `Email ${email} sudah terdaftar`);
    }

    const user = await User.create<UserRow>({
      name,
      email,
      role: role ?? "user",
      password_hash: password ? await hashPassword(password) : null,
    });

    // Contoh pemakaian queue: email welcome dikirim asynchronous.
    await Queue.dispatch("send-welcome-email", {
      userId: user.id,
      email: user.email,
      name: user.name,
    });

    return c.json(
      {
        data: publicUser(user),
        message: "User dibuat & job welcome email diantrekan",
      },
      201,
    );
  };

  /** DELETE /api/users/:id */
  destroy = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const deleted = await User.delete(id);
    if (deleted === 0) throw HttpError.notFound(`User dengan id ${id} tidak ditemukan`);
    return c.json({ message: `User ${id} dihapus`, deleted });
  };

  /** GET /api/raw/users: contoh raw query (join + agregasi). */
  raw = async (c: AppContext) => {
    const limit = Math.min(50, Math.max(1, Number(c.req.query("limit") ?? 10) || 10));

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
    const user = await User.find<UserRow>(id);
    if (!user) throw HttpError.notFound(`User dengan id ${id} tidak ditemukan`);
    return c.json({ data: await Post.byUser(id) });
  };
}
