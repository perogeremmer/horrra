import { z } from "zod";
import { formRequest } from "./FormRequest";

/** Pagination query used by list endpoints (`?page=2&per_page=50`). */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1, "page must be at least 1").default(1),
  per_page: z.coerce
    .number()
    .int()
    .min(1, "per_page must be at least 1")
    .max(100, "per_page must be at most 100")
    .default(15),
});

export const paginationRequest = formRequest(paginationSchema, "Invalid pagination parameters");

/** Query for endpoints that use `?limit=`. */
export const limitSchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "limit must be at least 1")
    .max(50, "limit must be at most 50")
    .default(10),
});

export const limitRequest = formRequest(limitSchema, "Invalid limit parameters");
