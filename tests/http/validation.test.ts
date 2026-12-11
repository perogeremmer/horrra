import { beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import {
  formRequest,
  issuesToFields,
  ValidationError,
} from "../../app/Http/FormRequest";
import { limitRequest, paginationRequest } from "../../app/Http/requests";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

const personSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  age: z.coerce.number().int().min(17, "Minimal 17 tahun"),
});

describe("issuesToFields", () => {
  test("mengelompokkan pesan per field dan memakai _ untuk error root", () => {
    const fields = issuesToFields([
      { path: ["email"], message: "Email tidak valid" },
      { path: ["email"], message: "Email wajib diisi" },
      { path: ["profile", "age"], message: "Minimal 17 tahun" },
      { path: [], message: "Data harus berupa object" },
    ]);

    expect(fields).toEqual({
      email: ["Email tidak valid", "Email wajib diisi"],
      "profile.age": ["Minimal 17 tahun"],
      _: ["Data harus berupa object"],
    });
  });
});

describe("FormRequest", () => {
  test("mengembalikan data hasil parse", async () => {
    const form = formRequest(personSchema);
    const context = {
      req: { json: async () => ({ name: "Budi", age: "20" }) },
    } as never;

    const data = await form.validate(context);

    expect(data).toEqual({ name: "Budi", age: 20 });
  });

  test("melempar ValidationError dengan field yang benar", async () => {
    const form = formRequest(personSchema, "Data orang tidak valid");
    const context = {
      req: { json: async () => ({ name: "", age: 10 }) },
    } as never;

    try {
      await form.validate(context);
      throw new Error("harusnya gagal");
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const validation = error as ValidationError;
      expect(validation.status).toBe(422);
      expect(validation.message).toBe("Data orang tidak valid");
      expect(validation.fields).toEqual({
        name: ["Nama wajib diisi"],
        age: ["Minimal 17 tahun"],
      });
      expect(validation.details).toEqual({ fields: validation.fields });
    }
  });

  test("body bukan JSON dianggap gagal validasi", async () => {
    const form = formRequest(personSchema);
    const context = {
      req: {
        json: async () => {
          throw new Error("bukan json");
        },
      },
    } as never;

    await expect(form.validate(context)).rejects.toBeInstanceOf(ValidationError);
  });

  test("validateQuery memakai default dan menolak nilai di luar batas", async () => {
    const context = (query: Record<string, string>) =>
      ({ req: { query: () => query } }) as never;

    expect(await paginationRequest.validateQuery(context({}))).toEqual({ page: 1, per_page: 15 });
    expect(await paginationRequest.validateQuery(context({ page: "3", per_page: "50" }))).toEqual({
      page: 3,
      per_page: 50,
    });

    await expect(paginationRequest.validateQuery(context({ page: "0" }))).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      paginationRequest.validateQuery(context({ per_page: "500" })),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(paginationRequest.validateQuery(context({ page: "abc" }))).rejects.toBeInstanceOf(
      ValidationError,
    );

    expect(await limitRequest.validateQuery(context({}))).toEqual({ limit: 10 });
  });

});

describe("bentuk error validasi di endpoint", () => {
  test("POST /api/users: field errors", async () => {
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest({ name: "", email: "bukan-email" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { message: string; details: { fields: Record<string, string[]> } };
    };
    expect(body.error.message).toBe("Data user tidak valid");
    expect(body.error.details.fields.email).toContain("Email tidak valid");
    expect(body.error.details.fields.name).toContain("Nama wajib diisi");
  });

  test("POST /api/auth/register: password terlalu pendek", async () => {
    const res = await ctx.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({ name: "Rina", email: "rina@example.com", password: "pendek" }),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { details: { fields: Record<string, string[]> } };
    };
    expect(body.error.details.fields.password?.[0]).toContain("minimal 8");
  });

  test("POST /api/posts: field user_id dan title", async () => {
    const res = await ctx.app.request("/api/posts", {
      method: "POST",
      ...jsonRequest({ user_id: "abc", title: "" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { details: { fields: Record<string, string[]> } };
    };
    expect(Object.keys(body.error.details.fields).sort()).toEqual(["title", "user_id"]);
  });

  test("POST /api/jobs/welcome-email: email tidak valid", async () => {
    const res = await ctx.app.request("/api/jobs/welcome-email", {
      method: "POST",
      ...jsonRequest({ email: "bukan-email" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { message: string; details: { fields: Record<string, string[]> } };
    };
    expect(body.error.message).toBe("Payload job tidak valid");
    expect(body.error.details.fields.email).toBeDefined();
  });

  test("GET /api/users: pagination valid dipakai, tidak valid ditolak", async () => {
    const ok = await ctx.app.request("/api/users?page=1&per_page=5", {
      headers: ctx.authHeaders,
    });
    expect(ok.status).toBe(200);

    const invalid = await ctx.app.request("/api/users?page=0", { headers: ctx.authHeaders });
    expect(invalid.status).toBe(422);
    const body = (await invalid.json()) as {
      error: { details: { fields: Record<string, string[]> } };
    };
    expect(body.error.details.fields.page).toBeDefined();

    const tooBig = await ctx.app.request("/api/users?per_page=500", {
      headers: ctx.authHeaders,
    });
    expect(tooBig.status).toBe(422);
  });
});
