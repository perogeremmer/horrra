import { afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { API, applyVariant, manifestFor, stripBlocks, stripDemoBlocks, tagsForVariant } from "./variant";
import { variantFromFlags } from "./scaffold";

const work: string[] = [];

afterEach(async () => {
  for (const dir of work.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function tempProject(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "horrra-variant-"));
  work.push(dir);

  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path);
    await mkdir(join(full, ".."), { recursive: true });
    await writeFile(full, content, "utf8");
  }

  return dir;
}

describe("stripDemoBlocks", () => {
  test("removes TS blocks and their markers", () => {
    const source = [
      "const keep = 1;",
      "// @demo:start",
      "const demo = 2;",
      "// @demo:end",
      "const alsoKeep = 3;",
    ].join("\n");

    expect(stripDemoBlocks(source)).toBe("const keep = 1;\nconst alsoKeep = 3;");
  });

  test("removes HTML comment blocks used by templates", () => {
    const source = ["<div>keep</div>", "<!-- @demo:start -->", "<p>demo</p>", "<!-- @demo:end -->"].join("\n");

    expect(stripDemoBlocks(source)).toBe("<div>keep</div>");
  });

  test("api strips demo and web blocks, minimal strips demo only", () => {
    const source = [
      "keep",
      "// @demo:start",
      "demo",
      "// @demo:end",
      "// @web:start",
      "web",
      "// @web:end",
      "also keep",
    ].join("\n");

    expect(stripBlocks(source, ["demo"])).toBe("keep\n// @web:start\nweb\n// @web:end\nalso keep");
    expect(stripBlocks(source, ["demo", "web"])).toBe("keep\nalso keep");
    expect(tagsForVariant("full")).toEqual([]);
    expect(tagsForVariant("minimal")).toEqual(["demo"]);
    expect(tagsForVariant("api")).toEqual(["demo", "web"]);
  });

  test("leaves content without markers untouched", () => {
    const source = "export const a = 1;\n";
    expect(stripDemoBlocks(source)).toBe(source);
  });
});

describe("applyVariant", () => {
  test("full keeps everything", async () => {
    const dir = await tempProject({ "app/Models/Post.ts": "export const Post = 1;\n" });

    const result = await applyVariant(dir, "full");

    expect(result.excluded).toEqual([]);
    expect(result.stripped).toEqual([]);
    expect(existsSync(join(dir, "app/Models/Post.ts"))).toBe(true);
    expect(manifestFor("full")).toBeNull();
  });

  test("api also removes the web layer", async () => {
    const dir = await tempProject({
      "routes/web.ts": "export const web = 1;\n",
      "routes/api.ts": "export const api = 1;\n",
      "resources/views/home.eta": "<h1>home</h1>",
      "app/Http/Controllers/HomeController.ts": "export const home = 1;\n",
      "app/Http/Controllers/AuthController.ts": "export const auth = 1;\n",
    });

    const result = await applyVariant(dir, "api");

    expect(existsSync(join(dir, "routes/web.ts"))).toBe(false);
    expect(existsSync(join(dir, "resources/views"))).toBe(false);
    expect(existsSync(join(dir, "app/Http/Controllers/HomeController.ts"))).toBe(false);
    expect(existsSync(join(dir, "routes/api.ts"))).toBe(true);
    expect(existsSync(join(dir, "app/Http/Controllers/AuthController.ts"))).toBe(true);
    expect(result.excluded).toContain("routes/web.ts");
    expect(API.dirs).toContain("resources/views");
  });

  test("minimal deletes the demo files, dirs, and tests", async () => {
    const dir = await tempProject({
      "app/Models/Post.ts": "export const Post = 1;\n",
      "app/Models/User.ts": "export const User = 1;\n",
      "resources/views/users/index.eta": "<p>users</p>",
      "resources/views/home.eta": "<p>home</p>",
      "tests/example.test.ts": "// example\n",
      "tests/helpers.ts": "// helpers\n",
      "tests/http/random.test.ts": "// repo only\n",
      "database/migrations/0002_create_posts.ts": "// posts\n",
    });

    const result = await applyVariant(dir, "minimal");

    expect(existsSync(join(dir, "app/Models/Post.ts"))).toBe(false);
    expect(existsSync(join(dir, "resources/views/users"))).toBe(false);
    expect(existsSync(join(dir, "database/migrations/0002_create_posts.ts"))).toBe(false);
    expect(existsSync(join(dir, "tests/http/random.test.ts"))).toBe(false);

    // The user model, views, and the shipped test files stay.
    expect(existsSync(join(dir, "app/Models/User.ts"))).toBe(true);
    expect(existsSync(join(dir, "resources/views/home.eta"))).toBe(true);
    expect(existsSync(join(dir, "tests/example.test.ts"))).toBe(true);
    expect(existsSync(join(dir, "tests/helpers.ts"))).toBe(true);

    expect(result.excluded).toContain("app/Models/Post.ts");
    expect(result.excluded).toContain("resources/views/users");
    expect(result.excluded).toContain("tests/http/random.test.ts");
  });

  test("minimal strips the demo wiring from the files it keeps", async () => {
    const dir = await tempProject({
      "routes/web.ts": [
        "import { home } from './home';",
        "// @demo:start",
        "import { users } from './users';",
        "// @demo:end",
        "export const routes = [home];",
      ].join("\n"),
    });

    const result = await applyVariant(dir, "minimal");
    const routes = await readFile(join(dir, "routes/web.ts"), "utf8");

    expect(routes).not.toContain("users");
    expect(routes).not.toContain("@demo");
    expect(result.stripped).toEqual(["routes/web.ts"]);
  });
});

describe("variantFromFlags", () => {
  test("defaults to full", () => {
    expect(variantFromFlags([])).toBe("full");
    expect(variantFromFlags(["--no-install"])).toBe("full");
  });

  test("honours --minimal, --full, and --variant=", () => {
    expect(variantFromFlags(["--minimal"])).toBe("minimal");
    expect(variantFromFlags(["--full"])).toBe("full");
    expect(variantFromFlags(["--variant=minimal"])).toBe("minimal");
    expect(variantFromFlags(["--variant=nonsense"])).toBe("full");
  });
});
