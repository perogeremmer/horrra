import { beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import {
  formRequest,
  issuesToFields,
  ValidationError,
} from "@horrra/core/Http/FormRequest";
import { limitRequest, paginationRequest } from "@horrra/core/Http/requests";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

const personSchema = z.object({
  name: z.string().min(1, "Name is required"),
  age: z.coerce.number().int().min(17, "Must be at least 17"),
});

describe("issuesToFields", () => {
  test("groups messages per field and uses _ for a root error", () => {
    const fields = issuesToFields([
      { path: ["email"], message: "Invalid email" },
      { path: ["email"], message: "Email is required" },
      { path: ["profile", "age"], message: "Must be at least 17" },
      { path: [], message: "Data must be an object" },
    ]);

    expect(fields).toEqual({
      email: ["Invalid email", "Email is required"],
      "profile.age": ["Must be at least 17"],
      _: ["Data must be an object"],
    });
  });
});

describe("FormRequest", () => {
  test("returns the parsed data", async () => {
    const form = formRequest(personSchema);
    const context = {
      req: { header: () => "", json: async () => ({ name: "Budi", age: "20" }) },
    } as never;

    const data = await form.validate(context);

    expect(data).toEqual({ name: "Budi", age: 20 });
  });

  test("throws a ValidationError with the right fields", async () => {
    const form = formRequest(personSchema, "Invalid person data");
    const context = {
      req: { header: () => "", json: async () => ({ name: "", age: 10 }) },
    } as never;

    try {
      await form.validate(context);
      throw new Error("it should have failed");
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const validation = error as ValidationError;
      expect(validation.status).toBe(422);
      expect(validation.message).toBe("Invalid person data");
      expect(validation.fields).toEqual({
        name: ["Name is required"],
        age: ["Must be at least 17"],
      });
      expect(validation.details).toEqual({ fields: validation.fields });
    }
  });

  test("a non-JSON body counts as a validation failure", async () => {
    const form = formRequest(personSchema);
    const context = {
      req: {
        header: () => "",
        json: async () => {
          throw new Error("not json");
        },
      },
    } as never;

    await expect(form.validate(context)).rejects.toBeInstanceOf(ValidationError);
  });

  test("validateQuery applies defaults and rejects out-of-range values", async () => {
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

describe("validation error shape in the endpoints", () => {
  test("POST /api/users: field errors", async () => {
    const res = await ctx.app.request("/api/users", {
      method: "POST",
      ...jsonRequest({ name: "", email: "not-an-email" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { message: string; details: { fields: Record<string, string[]> } };
    };
    expect(body.error.message).toBe("Invalid user data");
    expect(body.error.details.fields.email).toContain("Invalid email");
    expect(body.error.details.fields.name).toContain("Name is required");
  });

  test("POST /api/auth/register: password too short", async () => {
    const res = await ctx.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({ name: "Rina", email: "rina@example.com", password: "short" }),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { details: { fields: Record<string, string[]> } };
    };
    expect(body.error.details.fields.password?.[0]).toContain("at least 8");
  });

  test("POST /api/posts: user_id and title fields", async () => {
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

  test("POST /api/jobs/welcome-email: invalid email", async () => {
    const res = await ctx.app.request("/api/jobs/welcome-email", {
      method: "POST",
      ...jsonRequest({ email: "not-an-email" }, ctx.authHeaders),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { message: string; details: { fields: Record<string, string[]> } };
    };
    expect(body.error.message).toBe("Invalid job payload");
    expect(body.error.details.fields.email).toBeDefined();
  });

  test("GET /api/users: a valid pagination is used, an invalid one is rejected", async () => {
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
