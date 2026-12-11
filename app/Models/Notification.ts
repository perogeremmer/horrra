import { BaseModel } from "./BaseModel";
import type { Row } from "../Database/types";

export interface NotificationRow extends Row {
  id: number;
  notifiable_id: number;
  type: string;
  data: string;
  read_at: string | null;
  created_at: string;
}

export class NotificationModel extends BaseModel {
  readonly table = "notifications";
  readonly fillable = ["notifiable_id", "type", "data", "read_at"];
}

export const AppNotification = new NotificationModel();
