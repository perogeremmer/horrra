import { randomToken } from "@horrra/core/Support/encoding";
import { keyOf } from "@horrra/core/Models/relations";
import { Upload, type UploadRow } from "../../app/Models/Upload";
import type { UserRow } from "../../app/Models/User";
import { Factory, type Attributes } from "./Factory";

/** Upload row factory (metadata only, no file is stored). */
export class UploadFactory extends Factory<UploadRow> {
  readonly model = Upload;

  definition(): Attributes {
    const name = `${randomToken(8).toLowerCase()}.png`;

    return {
      user_id: null,
      path: `uploads/2024/01/${name}`,
      original_name: name,
      mime: "image/png",
      size: 128,
    };
  }

  forUser(user: UserRow | number | string): this {
    return this.state({ user_id: keyOf(user) });
  }

  pdf(): this {
    return this.state({
      mime: "application/pdf",
      path: `uploads/2024/01/${randomToken(8).toLowerCase()}.pdf`,
    });
  }
}
