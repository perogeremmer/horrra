import { BaseModel } from "@horrra/core/Models/BaseModel";
import type { UploadRow } from "../../database/schema";

export type { UploadRow } from "../../database/schema";

export class UploadModel extends BaseModel<UploadRow> {
  readonly table = "uploads";
  readonly fillable: readonly (keyof UploadRow & string)[] = [
    "user_id",
    "path",
    "original_name",
    "mime",
    "size",
  ];

  byUser(userId: number | string) {
    return this.raw<UploadRow>(
      "SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC",
      [userId],
    );
  }
}

/** Single instance, used like `Upload::` in Laravel. */
export const Upload = new UploadModel();
