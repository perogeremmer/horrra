import { BaseModel } from "@horrra/core/Models/BaseModel";
import type { NotificationRow } from "../../database/schema";

export type { NotificationRow } from "../../database/schema";

export class NotificationModel extends BaseModel<NotificationRow> {
  readonly table = "notifications";
  readonly fillable: readonly (keyof NotificationRow & string)[] = [
    "notifiable_id",
    "type",
    "data",
    "read_at",
  ];
}

export const AppNotification = new NotificationModel();
