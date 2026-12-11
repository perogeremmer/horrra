import { describe, expect, test } from "bun:test";
import { view, viewNames } from "../../app/Views/view";

describe("Eta view engine", () => {
  test("semua template ter-registrasi", () => {
    const names = viewNames();

    expect(names).toContain("home.eta");
    expect(names).toContain("users/index.eta");
    expect(names).toContain("layouts/app.eta");
    expect(names).toContain("partials/nav.eta");
    expect(names).toContain("errors/404.eta");
  });

  test("render dengan layout + partials", () => {
    const html = view("users/index.eta", {
      title: "Users",
      users: [{ id: 1, name: "Budi", email: "budi@example.com", role: "admin", created_at: "2024" }],
    });

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<title>Users</title>");
    expect(html).toContain("budi@example.com");
    expect(html).toContain("Total:");
  });

  test("auto-escape HTML", () => {
    const html = view("errors/404.eta", {
      title: "404",
      path: '<script>alert("xss")</script>',
    });

    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  test("view tidak dikenal -> error jelas", () => {
    expect(() => view("tidak-ada.eta")).toThrow(/build:views/);
  });
});
