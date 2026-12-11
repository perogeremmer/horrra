import { BaseModel } from "./BaseModel";
import type { Row } from "../Database/types";

export interface UploadRow extends Row {
  id: number;
  user_id: number | null;
  path: string;
  original_name: string;
  mime: string;
  size: number;
  created_at: string;
  updated_at: string;
}

export class UploadModel extends BaseModel {
  readonly table = "uploads";
  readonly fillable = ["user_id", "path", "original_name", "mime", "size"];

  byUser(userId: number | string) {
    return this.raw<UploadRow>(
      "SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC",
      [userId],
    );
  }
}

/** Instance tunggal, dipakai seperti `Upload::` di Laravel. */
export const Upload = new UploadModel();
