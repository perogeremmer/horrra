import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";
import { Database } from "@horrra/core/Database/Database";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
const PDF = new Uint8Array([...Buffer.from("%PDF-1.7\n"), 0x25, 0x00]);

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

interface UploadBody {
  data: { id: number; mime: string; size: number; original_name: string; path: string; url: string };
}

async function registerUser(email = "rina@example.com") {
  const res = await ctx.app.request("/api/auth/register", {
    method: "POST",
    ...jsonRequest({ name: "Rina", email, password: "secret-secret" }),
  });

  const body = (await res.json()) as { data: { user: { id: number }; token: string } };
  return { id: body.data.user.id, token: body.data.token };
}

function multipart(bytes: Uint8Array, name = "file.png", type = "application/octet-stream") {
  const form = new FormData();
  form.set("file", new File([bytes], name, { type }));
  return form;
}

async function upload(
  token: string,
  form: FormData,
): Promise<Response> {
  return ctx.app.request("/api/uploads", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
}

describe("POST /api/uploads", () => {
  test("401 without a token", async () => {
    const res = await ctx.app.request("/api/uploads", {
      method: "POST",
      body: multipart(PNG),
    });

    expect(res.status).toBe(401);
  });

  test("201 stores the PNG and records its metadata", async () => {
    const { token, id } = await registerUser();
    const res = await upload(token, multipart(PNG, "profile photo.png", "image/png"));

    expect(res.status).toBe(201);
    const body = (await res.json()) as UploadBody;

    expect(body.data.mime).toBe("image/png");
    expect(body.data.size).toBe(PNG.byteLength);
    expect(body.data.original_name).toBe("profile photo.png");
    expect(body.data.path).toMatch(/^uploads\/\d{4}\/\d{2}\/[A-Za-z0-9_-]+\.png$/);
    expect(body.data.url).toBe(`/api/uploads/${body.data.id}`);

    const row = await Database.first<{ user_id: number }>(
      "SELECT user_id FROM uploads WHERE id = ?",
      [body.data.id],
    );
    expect(row?.user_id).toBe(id);
    expect(ctx.storage.size).toBe(1);
  });

  test("accepts a PDF", async () => {
    const { token } = await registerUser();
    const res = await upload(token, multipart(PDF, "report.pdf", "application/pdf"));

    expect(res.status).toBe(201);
    const body = (await res.json()) as UploadBody;
    expect(body.data.mime).toBe("application/pdf");
  });

  test("422 for content that is not an image/PDF even when named .png", async () => {
    const { token } = await registerUser();
    const res = await upload(
      token,
      multipart(new Uint8Array([...Buffer.from("<html><script>alert(1)</script>")]), "x.png", "image/png"),
    );

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("Unrecognized file type");
    expect(ctx.storage.size).toBe(0);
  });

  test("422 without a file in the form", async () => {
    const { token } = await registerUser();
    const form = new FormData();
    form.set("title", "no file");

    const res = await upload(token, form);

    expect(res.status).toBe(422);
  });

  test("413 for a file that exceeds UPLOAD_MAX_BYTES", async () => {
    const small = await createTestContext({ UPLOAD_MAX_BYTES: "8" });
    const register = await small.app.request("/api/auth/register", {
      method: "POST",
      ...jsonRequest({ name: "Budi", email: "budi@example.com", password: "secret-secret" }),
    });
    const { token } = ((await register.json()) as { data: { token: string } }).data;

    const form = new FormData();
    form.set("file", new File([PNG], "large.png", { type: "image/png" }));

    const res = await small.app.request("/api/uploads", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });

    expect(res.status).toBe(413);
  });
});

describe("GET /api/uploads/:id", () => {
  test("sends the file content with safe headers", async () => {
    const { token } = await registerUser();
    const created = (await (await upload(token, multipart(PNG, "photo.png", "image/png"))).json()) as UploadBody;

    const res = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-disposition")).toContain("photo.png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  });

  test("403 when not the file owner", async () => {
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");
    const created = (await (await upload(owner.token, multipart(PNG))).json()) as UploadBody;

    const res = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${other.token}` },
    });

    expect(res.status).toBe(403);
  });

  test("404 for an id that does not exist", async () => {
    const { token } = await registerUser();

    const res = await ctx.app.request("/api/uploads/999", {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(404);
  });
});

describe("GET /api/uploads", () => {
  test("only shows the caller's own uploads", async () => {
    const owner = await registerUser("owner@example.com");
    const other = await registerUser("other@example.com");

    await upload(owner.token, multipart(PNG));
    await upload(owner.token, multipart(PDF, "doc.pdf", "application/pdf"));

    const res = await ctx.app.request("/api/uploads", {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    const body = (await res.json()) as {
      data: UploadBody["data"][];
      meta: { total: number };
    };
    expect(body.data).toHaveLength(2);
    expect(body.meta.total).toBe(2);

    const otherRes = await ctx.app.request("/api/uploads", {
      headers: { authorization: `Bearer ${other.token}` },
    });
    const otherBody = (await otherRes.json()) as { data: unknown[] };
    expect(otherBody.data).toHaveLength(0);
  });
});

describe("DELETE /api/uploads/:id", () => {
  test("deletes the database row and the file", async () => {
    const { token } = await registerUser();
    const created = (await (await upload(token, multipart(PNG))).json()) as UploadBody;

    const res = await ctx.app.request(created.data.url, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
    expect(await Database.first("SELECT id FROM uploads WHERE id = ?", [created.data.id])).toBeNull();
    expect(await ctx.storage.exists(created.data.path)).toBe(false);

    const after = await ctx.app.request(created.data.url, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(after.status).toBe(404);
  });
});
