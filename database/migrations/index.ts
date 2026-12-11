// AUTO-GENERATED oleh scripts/build-migrations.ts. JANGAN diedit manual.
// Tambahkan file migration baru, lalu jalankan `bun run build:migrations`.

import type { Migration } from "../../app/Database/Migrator";
import { migration as migration_0001CreateUsers_0 } from "./0001_create_users";
import { migration as migration_0002CreatePosts_1 } from "./0002_create_posts";
import { migration as migration_0003CreateActivityLogs_2 } from "./0003_create_activity_logs";
import { migration as migration_0005CreateSessions_3 } from "./0005_create_sessions";
import { migration as migration_0006CreateUploads_4 } from "./0006_create_uploads";
import { migration as migration_0007CreateRateLimits_5 } from "./0007_create_rate_limits";
import { migration as migration_0008CreateNotifications_6 } from "./0008_create_notifications";
import { migration as migration_0009CreateFailedJobs_7 } from "./0009_create_failed_jobs";

export const migrations: Migration[] = [
  migration_0001CreateUsers_0,
  migration_0002CreatePosts_1,
  migration_0003CreateActivityLogs_2,
  migration_0005CreateSessions_3,
  migration_0006CreateUploads_4,
  migration_0007CreateRateLimits_5,
  migration_0008CreateNotifications_6,
  migration_0009CreateFailedJobs_7,
];
