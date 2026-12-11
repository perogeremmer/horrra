import { z } from "zod";
import { formRequest } from "./FormRequest";

/** Query pagination yang dipakai endpoint list (`?page=2&per_page=50`). */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1, "page minimal 1").default(1),
  per_page: z.coerce
    .number()
    .int()
    .min(1, "per_page minimal 1")
    .max(100, "per_page maksimal 100")
    .default(15),
});

export const paginationRequest = formRequest(paginationSchema, "Parameter pagination tidak valid");

/** Query untuk endpoint yang memakai `?limit=`. */
export const limitSchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "limit minimal 1")
    .max(50, "limit maksimal 50")
    .default(10),
});

export const limitRequest = formRequest(limitSchema, "Parameter limit tidak valid");
