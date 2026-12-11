import { createMiddleware } from "hono/factory";
import type { AppContainer } from "../../Container";
import type { AppEnv } from "../context";
import { User, type UserRow } from "../../Models/User";

/**
 * Auth berbasis session (cookie), pasangan dari `authenticateJwt`.
 *
 * Login/registrasi menyimpan `user_id` di session, jadi route web bisa
 * memakai cookie tanpa mengirim token di setiap request.
 */
export const authenticateSession = (container: AppContainer) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const session = c.get("session");
    const userId = session?.get<number | string>("user_id");

    if (userId === undefined || userId === null || userId === "") {
      return c.json(
        { error: { message: "Belum login (session tidak ditemukan)", code: "session_missing" } },
        401,
      );
    }

    const user = await User.find<UserRow>(userId);
    if (!user) {
      // Session menunjuk user yang sudah dihapus: bersihkan.
      session.invalidate();
      return c.json(
        { error: { message: "User pada session sudah tidak ada", code: "session_invalid" } },
        401,
      );
    }

    c.set("user", {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      via: "session",
    });

    await next();
  });

/** Ekspos container agar pemakaian di route konsisten dengan middleware lain. */
export type { AppContainer };
