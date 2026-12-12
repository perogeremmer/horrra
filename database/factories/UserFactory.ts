import { hashPassword } from "@horrra/core/Support/hash";
import { fakeEmail, fakeName } from "@horrra/core/Support/fake";
import { User, type UserRow } from "../../app/Models/User";
import { Factory, type Attributes } from "./Factory";

/** User factory. `withPassword()` stores a PBKDF2 hash, not plain text. */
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
