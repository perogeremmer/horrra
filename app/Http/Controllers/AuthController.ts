import { z } from "zod";
import { Controller } from "./Controller";
import { HttpError } from "../../Support/HttpError";
import { hashPassword, needsRehash, verifyPassword } from "../../Support/hash";
import { signJwt } from "../../Support/jwt";
import { User, publicUser, type UserRow } from "../../Models/User";
import type { Session } from "../../Session/Session";
import type { AppContext, AuthUser } from "../context";

/**
 * Registrasi publik tidak menerima `role`: peran hanya bisa diberikan lewat
 * seeder, admin, atau perubahan langsung di database.
 */
const registerSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(100),
  email: z.string().trim().email("Email tidak valid").max(255),
  password: z.string().min(8, "Password minimal 8 karakter").max(200),
});

const loginSchema = z.object({
  email: z.string().trim().email("Email tidak valid").max(255),
  password: z.string().min(1, "Password wajib diisi").max(200),
});

export interface IssuedToken {
  token: string;
  token_type: "Bearer";
  expires_in: number;
}

/**
 * Auth berbasis JWT (stateless).
 *
 * Token dikirim lewat header `Authorization: Bearer <token>`.
 * Session (cookie) dipasang oleh middleware session, lihat AuthController
 * bagian login/logout untuk regenerasi id.
 */
export class AuthController extends Controller {
  /** POST /api/auth/register */
  register = async (c: AppContext) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = registerSchema.safeParse(payload);

    if (!parsed.success) {
      throw HttpError.unprocessable("Data registrasi tidak valid", parsed.error.flatten());
    }

    const { name, email, password } = parsed.data;
    if (await User.exists(email)) {
      throw new HttpError(409, `Email ${email} sudah terdaftar`);
    }

    const user = await User.create<UserRow>({
      name,
      email,
      role: "user",
      password_hash: await hashPassword(password),
    });

    this.attachSession(c.get("session"), user);

    return c.json({ data: { user: publicUser(user), ...(await this.issueToken(user)) } }, 201);
  };

  /** POST /api/auth/login */
  login = async (c: AppContext) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = loginSchema.safeParse(payload);

    if (!parsed.success) {
      throw HttpError.unprocessable("Data login tidak valid", parsed.error.flatten());
    }

    const user = await User.findByEmail(parsed.data.email);
    const valid = user ? await verifyPassword(parsed.data.password, user.password_hash) : false;

    // Pesan disamakan supaya tidak membocorkan email mana yang terdaftar.
    if (!user || !valid) throw HttpError.unauthorized("Email atau password salah");

    if (needsRehash(user.password_hash)) {
      await User.update<UserRow>(user.id, {
        password_hash: await hashPassword(parsed.data.password),
      });
    }

    // Id session baru setelah login (mencegah session fixation).
    this.attachSession(c.get("session"), user);

    return c.json({ data: { user: publicUser(user), ...(await this.issueToken(user)) } });
  };

  /** GET /api/auth/me */
  me = async (c: AppContext) => {
    const auth = c.get("user");
    if (!auth) throw HttpError.unauthorized("Belum login");

    const user = await User.find<UserRow>(auth.id);
    if (!user) throw HttpError.notFound("User dari token ini sudah tidak ada");

    return c.json({
      data: { user: publicUser(user), claims: c.get("jwt") ?? null },
    });
  };

  /** POST /api/auth/logout */
  logout = async (c: AppContext) => {
    const auth: AuthUser | undefined = c.get("user");

    // Buang data session + id lama; cookie baru yang kosong dikirim middleware.
    c.get("session")?.invalidate();

    return c.json({ data: { logged_out: true, user_id: auth?.id ?? null } });
  };

  /** Simpan user di session (login/registrasi). */
  private attachSession(session: Session | undefined, user: UserRow): void {
    if (!session) return;
    session.regenerate();
    session.set("user_id", user.id);
  }

  /** Terbitkan JWT untuk user (dipakai register/login). */
  private async issueToken(user: UserRow): Promise<IssuedToken> {
    const { config } = this.container;
    const token = await signJwt(
      { sub: String(user.id), email: user.email, name: user.name, role: user.role },
      {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        expiresInSeconds: config.jwtTtlSeconds,
      },
    );

    return { token, token_type: "Bearer", expires_in: config.jwtTtlSeconds };
  }
}
