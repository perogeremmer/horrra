import { hashPassword } from "../../app/Support/hash";
import { fakeEmail, fakeName } from "../../app/Support/fake";
import { User, type UserRow } from "../../app/Models/User";
import { Factory, type Attributes } from "./Factory";

/** Factory user. `withPassword()` menyimpan hash PBKDF2, bukan teks biasa. */
export class UserFactory extends Factory<UserRow> {
  readonly model = User;

  definition(): Attributes {
    return {
      name: fakeName(),
      email: fakeEmail("user"),
      role: "user",
      password_hash: null,
    };
  }

  admin(): this {
    return this.state({ role: "admin" });
  }

  withPassword(password = "password"): this {
    return this.state({ password_hash: hashPassword(password) });
  }

  named(name: string): this {
    return this.state({ name });
  }

  withEmail(email: string): this {
    return this.state({ email });
  }
}
