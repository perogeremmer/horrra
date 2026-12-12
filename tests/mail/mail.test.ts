import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { Mail } from "@horrra/core/Mail/Mail";
import { LogMailDriver } from "@horrra/core/Mail/drivers/LogMailDriver";
import { MemoryMailDriver } from "@horrra/core/Mail/drivers/MemoryMailDriver";
import { ResendMailDriver } from "@horrra/core/Mail/drivers/ResendMailDriver";
import { notifier } from "@horrra/core/Notifications/Notifier";
import { WelcomeNotification } from "../../app/Notifications/WelcomeNotification";
import { Database } from "@horrra/core/Database/Database";
import { Queue } from "@horrra/core/Queue/Queue";
import { users } from "../../database/factories";
import { viewNames } from "@horrra/core/Views/view";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

describe("Mail facade", () => {
  test("sends a message through the active driver", async () => {
    await Mail.send({ to: "budi@example.com", subject: "Hello", text: "Body" });

    expect(Mail.driver.name).toBe("memory");
    expect(ctx.mail.last()).toMatchObject({ to: "budi@example.com", subject: "Hello" });
  });

  test("sendTemplate renders Eta into HTML", async () => {
    expect(viewNames()).toContain("emails/welcome.eta");

    await Mail.sendTemplate("emails/welcome.eta", {
      to: "budi@example.com",
      subject: "Welcome",
      data: { name: "Budi", email: "budi@example.com", appName: "Horrra" },
    });

    const message = ctx.mail.last();
    expect(message?.html).toContain("Hello Budi!");
    expect(message?.html).toContain("budi@example.com");
    expect(message?.subject).toBe("Welcome");
  });

  test("validates the address, subject, and body", async () => {
    await expect(Mail.send({ to: "not-an-email", subject: "x", text: "y" })).rejects.toThrow(
      /Invalid email address/,
    );
    await expect(Mail.send({ to: "a@b.c", subject: " ", text: "y" })).rejects.toThrow(
      /Email subject/,
    );
    await expect(Mail.send({ to: "a@b.c", subject: "x" })).rejects.toThrow(/html or text/);
  });

  test("LogMailDriver does not throw and does not deliver", async () => {
    const driver = new LogMailDriver();

    await expect(
      driver.send({ to: "a@b.c", subject: "x", text: "y" }),
    ).resolves.toBeUndefined();
    expect(driver.name).toBe("log");
  });

  test("MemoryMailDriver keeps a history", async () => {
    const driver = new MemoryMailDriver();

    await driver.send({ to: "a@b.c", subject: "first", text: "1" });
    await driver.send({ to: "a@b.c", subject: "second", text: "2" });

    expect(driver.sent).toHaveLength(2);
    expect(driver.last()?.subject).toBe("second");

    driver.clear();
    expect(driver.sent).toHaveLength(0);
  });
});

describe("ResendMailDriver", () => {
  function fakeFetch(response: { ok: boolean; status?: number; body?: unknown }) {
    const calls: { url: string; init: RequestInit }[] = [];

    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(response.body ?? { id: "msg_1" }), {
        status: response.status ?? (response.ok ? 200 : 400),
      });
    }) as unknown as typeof fetch;

    return { fetchImpl, calls };
  }

  test("sends the correct payload to Resend", async () => {
    const { fetchImpl, calls } = fakeFetch({ ok: true });
    const driver = new ResendMailDriver({
      apiKey: "secret",
      from: "no-reply@horrra.dev",
      fetchImpl,
    });

    await driver.send({
      to: "budi@example.com",
      subject: "Hello",
      html: "<p>Hi</p>",
      replyTo: "support@horrra.dev",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe("Bearer secret");

    const payload = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({
      from: "no-reply@horrra.dev",
      to: ["budi@example.com"],
      subject: "Hello",
      html: "<p>Hi</p>",
      reply_to: "support@horrra.dev",
    });
  });

  test("throws when Resend rejects the request", async () => {
    const { fetchImpl } = fakeFetch({ ok: false, status: 422, body: { message: "domain not verified" } });
    const driver = new ResendMailDriver({ apiKey: "x", from: "a@b.c", fetchImpl });

    await expect(driver.send({ to: "a@b.c", subject: "s", text: "t" })).rejects.toThrow(
      /domain not verified/,
    );
  });

  test("the api key is required", () => {
    expect(() => new ResendMailDriver({ apiKey: "", from: "a@b.c" })).toThrow(/API_KEY/);
  });
});

describe("notifications", () => {
  test("sends an email and stores a database row", async () => {
    const user = await users().createOne({ name: "Budi", email: "budi@example.com" });

    const result = await notifier.send(user, new WelcomeNotification());

    expect(result.channels).toEqual(["mail", "database"]);
    expect(ctx.mail.last()).toMatchObject({ to: "budi@example.com" });

    const rows = await Database.query<{ type: string; data: string; read_at: string | null }>(
      "SELECT type, data, read_at FROM notifications",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.type).toBe("WelcomeNotification");
    expect(rows[0]?.data).toContain("Welcome");
    expect(rows[0]?.read_at).toBeNull();
  });

  test("notification endpoints: list, unread, mark as read", async () => {
    const user = await users().withPassword().createOne({ email: "rina@example.com" });
    await notifier.send(user, new WelcomeNotification());

    const login = await ctx.app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "rina@example.com", password: "password" }),
    });
    const token = ((await login.json()) as { data: { token: string } }).data.token;
    const auth = { authorization: `Bearer ${token}` };

    const list = await ctx.app.request("/api/notifications", { headers: auth });
    expect(list.status).toBe(200);
    const body = (await list.json()) as {
      data: { id: number; type: string; read: boolean; data: { message: string } }[];
      unread: number;
    };
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({ type: "WelcomeNotification", read: false });
    expect(body.data[0]?.data.message).toContain("Welcome");
    expect(body.unread).toBe(1);

    const unreadOnly = await ctx.app.request("/api/notifications?unread=1", { headers: auth });
    expect(((await unreadOnly.json()) as { data: unknown[] }).data).toHaveLength(1);

    const read = await ctx.app.request(`/api/notifications/${body.data[0]!.id}/read`, {
      method: "POST",
      headers: auth,
    });
    expect(read.status).toBe(200);

    const after = await ctx.app.request("/api/notifications", { headers: auth });
    const afterBody = (await after.json()) as { data: { read: boolean }[]; unread: number };
    expect(afterBody.data[0]?.read).toBe(true);
    expect(afterBody.unread).toBe(0);

    const noneLeft = await ctx.app.request("/api/notifications?unread=1", { headers: auth });
    expect(((await noneLeft.json()) as { data: unknown[] }).data).toHaveLength(0);
  });

  test("cannot read another user's notifications", async () => {
    const owner = await users().withPassword().createOne({ email: "owner@example.com" });
    await users().withPassword().createOne({ email: "other@example.com" });
    await notifier.send(owner, new WelcomeNotification());

    const otherLogin = await ctx.app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "other@example.com", password: "password" }),
    });
    const otherToken = ((await otherLogin.json()) as { data: { token: string } }).data.token;

    const list = await ctx.app.request("/api/notifications", {
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(((await list.json()) as { data: unknown[] }).data).toHaveLength(0);

    const rows = await Database.query<{ id: number }>("SELECT id FROM notifications");
    const res = await ctx.app.request(`/api/notifications/${rows[0]!.id}/read`, {
      method: "POST",
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(res.status).toBe(404);
  });
});

describe("job welcome email", () => {
  test("the queue sends the email through Mail", async () => {
    await Queue.dispatch("send-welcome-email", {
      email: "budi@example.com",
      name: "Budi",
      userId: 1,
    });
    await ctx.queue.drain();

    const message = ctx.mail.last();
    expect(message?.to).toBe("budi@example.com");
    expect(message?.html).toContain("Hello Budi!");

    const log = await Database.first<{ event: string }>(
      "SELECT event FROM activity_logs WHERE event = ? LIMIT 1",
      ["send-welcome-email"],
    );
    expect(log?.event).toBe("send-welcome-email");
  });
});
