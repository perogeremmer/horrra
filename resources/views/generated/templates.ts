// AUTO-GENERATED oleh scripts/build-views.ts. JANGAN diedit manual.
// Jalankan `bun run build:views` setelah mengubah file .eta.
//
// Template sudah dikompilasi menjadi fungsi (tanpa `new Function`),
// sehingga aman berjalan di Cloudflare Workers.
// @ts-nocheck: kode hasil generate, bukan ditulis tangan.

const template0 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

__eta.res+='<!DOCTYPE html>\n<html lang="id">\n  <body>\n    <h1>Halo '
__eta.res+=__eta.e(it.name ?? "there")
__eta.res+='!</h1>\n    <p>Terima kasih sudah mendaftar di <strong>'
__eta.res+=__eta.e(it.appName ?? "Horrra")
__eta.res+='</strong>.</p>\n    <p>Akun dengan email <code>'
__eta.res+=__eta.e(it.email ?? "-")
__eta.res+='</code> sudah aktif.</p>\n    <p>Kalau ada pertanyaan, cukup balas email ini.</p>\n  </body>\n</html>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template1 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

layout("layouts/app.eta", { title: "404 - Not Found" })
__eta.res+='<section>\n  <h1>404</h1>\n  <p>'
__eta.res+=__eta.e(it.message ?? "Halaman yang kamu cari tidak ada.")
__eta.res+='</p>\n  <p>Path: <code>'
__eta.res+=__eta.e(it.path)
__eta.res+='</code></p>\n  <p><a href="/">Kembali ke home</a></p>\n</section>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template2 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

layout("layouts/app.eta", { title: it.title })
__eta.res+='<section>\n  <h1>'
__eta.res+=__eta.e(it.status)
__eta.res+='</h1>\n  <p>'
__eta.res+=__eta.e(it.message)
__eta.res+='</p>\n  <p><a href="/">Kembali ke home</a></p>\n</section>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template3 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

layout("layouts/app.eta", { title: "Home" })
__eta.res+='<section>\n  <h1>'
__eta.res+=__eta.e(it.appName)
__eta.res+='</h1>\n  <p class="lead">\n    Boilerplate Hono untuk Bun &amp; Cloudflare Workers dengan struktur mirip Laravel.\n  </p>\n\n  <p class="request-id-row">\n    <span class="label">Request ID</span>\n    <code class="request-id" title="Request ID">'
__eta.res+=__eta.e(it.requestId)
__eta.res+='</code>\n  </p>\n\n  <div class="stats">\n    <div class="stat">\n      <span class="stat-label">Driver</span>\n      <strong>'
__eta.res+=__eta.e(it.stats.driver)
__eta.res+='</strong>\n    </div>\n    <div class="stat">\n      <span class="stat-label">Users</span>\n      <strong>'
__eta.res+=__eta.e(it.stats.users)
__eta.res+='</strong>\n    </div>\n    <div class="stat">\n      <span class="stat-label">Posts</span>\n      <strong>'
__eta.res+=__eta.e(it.stats.posts)
__eta.res+='</strong>\n    </div>\n    <div class="stat">\n      <span class="stat-label">Migration</span>\n      <strong>'
__eta.res+=__eta.e(it.stats.migrations)
__eta.res+='</strong>\n    </div>\n  </div>\n\n  <div class="card">\n    <h2>Yang sudah tersedia</h2>\n    <ul>\n      '
it.features.forEach((feature) => {
__eta.res+='        <li>'
__eta.res+=__eta.e(feature)
__eta.res+='</li>\n      '
});
__eta.res+='    </ul>\n  </div>\n\n  <div class="card">\n    <h2>Coba cepat</h2>\n    <ul>\n      <li><a href="/users">Halaman users (server-rendered)</a></li>\n      <li><code>GET /api/users</code>: butuh header <code>Authorization: Bearer &lt;token&gt;</code></li>\n      <li><code>POST /api/users</code>: JSON <code>{ "name": "...", "email": "..." }</code></li>\n      <li><code>POST /api/jobs/welcome-email</code>: untuk mencoba queue</li>\n    </ul>\n  </div>\n</section>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template4 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

__eta.res+='<!DOCTYPE html>\n<html lang="id">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <meta name="csrf-token" content="'
__eta.res+=__eta.e(it.csrfToken ?? "")
__eta.res+='" />\n    <title>'
__eta.res+=__eta.e(it.title)
__eta.res+='</title>\n    <style>\n      :root {\n        color-scheme: light dark;\n        --bg: #ffffff;\n        --fg: #111827;\n        --muted: #4b5563;\n        --border: #e5e7eb;\n        --surface: #f9fafb;\n        --surface-2: #f3f4f6;\n        --accent: #c2410c;\n        --code-bg: #f3f4f6;\n        --code-fg: #111827;\n        --code-border: #e5e7eb;\n      }\n\n      @media (prefers-color-scheme: dark) {\n        :root {\n          --bg: #0f172a;\n          --fg: #e5e7eb;\n          --muted: #9ca3af;\n          --border: #1f2937;\n          --surface: #111c33;\n          --surface-2: #1a2740;\n          --accent: #fb923c;\n          --code-bg: #1f2937;\n          --code-fg: #f9fafb;\n          --code-border: #374151;\n        }\n      }\n\n      * { box-sizing: border-box; }\n\n      body {\n        margin: 0;\n        line-height: 1.65;\n        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;\n        background: var(--bg);\n        color: var(--fg);\n      }\n\n      a { color: var(--accent); }\n      a:hover { text-decoration: none; }\n\n      header.nav {\n        display: flex;\n        flex-wrap: wrap;\n        gap: 1rem 1.5rem;\n        align-items: center;\n        padding: 1rem 1.5rem;\n        border-bottom: 1px solid var(--border);\n        background: var(--bg);\n      }\n      header.nav .brand { font-weight: 700; color: var(--accent); text-decoration: none; }\n      header.nav nav { display: flex; flex-wrap: wrap; gap: 1rem; }\n      header.nav nav a { color: var(--muted); text-decoration: none; font-size: .95rem; }\n      header.nav nav a:hover { color: var(--accent); }\n\n      main { max-width: 52rem; margin: 0 auto; padding: 2rem 1.5rem 1rem; }\n\n      h1 { line-height: 1.25; margin: 0 0 .5rem; font-size: clamp(1.6rem, 4vw, 2.2rem); }\n      h2 { margin: 0 0 .75rem; font-size: 1.1rem; }\n      p { margin: .5rem 0; }\n      ul { margin: .5rem 0; padding-left: 1.25rem; }\n      li + li { margin-top: .35rem; }\n\n      code {\n        font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;\n        font-size: .875em;\n        background: var(--code-bg);\n        color: var(--code-fg);\n        border: 1px solid var(--code-border);\n        padding: .1rem .4rem;\n        border-radius: .3rem;\n        overflow-wrap: anywhere;\n      }\n\n      .lead { color: var(--muted); font-size: 1.02rem; }\n\n      .request-id-row { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-top: 1rem; }\n      .request-id-row .label {\n        font-size: .72rem;\n        letter-spacing: .08em;\n        text-transform: uppercase;\n        color: var(--muted);\n        font-weight: 700;\n      }\n      .request-id {\n        user-select: all;\n        font-size: .8rem;\n        background: var(--surface-2);\n        color: var(--fg);\n        border: 1px dashed var(--border);\n      }\n\n      .stats {\n        display: grid;\n        grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));\n        gap: .75rem;\n        margin: 1.75rem 0 1rem;\n      }\n      .stat {\n        background: var(--surface);\n        border: 1px solid var(--border);\n        border-radius: .75rem;\n        padding: .75rem 1rem;\n      }\n      .stat .stat-label {\n        display: block;\n        font-size: .72rem;\n        letter-spacing: .08em;\n        text-transform: uppercase;\n        color: var(--muted);\n      }\n      .stat strong { display: block; font-size: 1.15rem; margin-top: .15rem; overflow-wrap: anywhere; }\n\n      .card {\n        background: var(--surface);\n        border: 1px solid var(--border);\n        border-radius: .75rem;\n        padding: 1rem 1.25rem;\n        margin: 1rem 0;\n      }\n\n      table { border-collapse: collapse; width: 100%; }\n      th, td { text-align: left; padding: .5rem .75rem; border-bottom: 1px solid var(--border); }\n      th { color: var(--muted); font-size: .8rem; text-transform: uppercase; letter-spacing: .05em; }\n      tbody tr:last-child td { border-bottom: none; }\n\n      footer {\n        text-align: center;\n        padding: 1.5rem;\n        font-size: .85rem;\n        color: var(--muted);\n        border-top: 1px solid var(--border);\n        margin-top: 1.5rem;\n      }\n      footer p { margin: 0; }\n\n      .badge {\n        display: inline-block;\n        font-size: .72rem;\n        font-weight: 700;\n        letter-spacing: .04em;\n        text-transform: uppercase;\n        background: var(--accent);\n        color: #ffffff;\n        border-radius: 999px;\n        padding: .1rem .6rem;\n      }\n\n      @media (max-width: 480px) {\n        main { padding: 1.5rem 1rem .5rem; }\n        header.nav { padding: .85rem 1rem; }\n      }\n    </style>\n  </head>\n  <body>\n    '
__eta.res+=include("partials/nav.eta", it)
__eta.res+='    <main>\n      '
__eta.res+=it.body
__eta.res+='    </main>\n    '
__eta.res+=include("partials/footer.eta", it)
__eta.res+='  </body>\n</html>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template5 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

__eta.res+='<footer>\n  <p>\n    <span class="badge">'
__eta.res+=__eta.e(it.env ?? "development")
__eta.res+='</span>\n    Horrra &middot; Hono + Bun + Cloudflare Workers &middot; template Eta (Blade-like)\n  </p>\n</footer>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template6 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

__eta.res+='<header class="nav">\n  <a class="brand" href="/">'
__eta.res+=__eta.e(it.appName ?? "Horrra")
__eta.res+='</a>\n  <nav>\n    <a href="/">Home</a>\n    <a href="/users">Users</a>\n    <a href="/api/health">API Health</a>\n    <a href="/missing-page">404 Demo</a>\n  </nav>\n</header>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

const template7 = function (it, options) {

let include = (template, data) => this.render(template, data, options);
let includeAsync = (template, data) => this.renderAsync(template, data, options);

let __eta = {res: "", e: this.config.escapeFunction, f: this.config.filterFunction};

function layout(path, data) {
  __eta.layout = path;
  __eta.layoutData = data;
}

layout("layouts/app.eta", { title: "Users" })
__eta.res+='<section>\n  <h1>Users</h1>\n  <p>Total: <strong>'
__eta.res+=__eta.e(it.users.length)
__eta.res+='</strong> user. Data diambil lewat model <code>User.all()</code>.</p>\n\n  '
if (it.users.length === 0) {
__eta.res+='    <div class="card">\n      <p>Belum ada user. Jalankan <code>bun run seed</code> atau POST ke <code>/api/users</code>.</p>\n    </div>\n  '
} else {
__eta.res+='    <table>\n      <thead>\n        <tr><th>#</th><th>Nama</th><th>Email</th><th>Role</th><th>Dibuat</th></tr>\n      </thead>\n      <tbody>\n        '
it.users.forEach((user) => {
__eta.res+='          <tr>\n            <td>'
__eta.res+=__eta.e(user.id)
__eta.res+='</td>\n            <td>'
__eta.res+=__eta.e(user.name)
__eta.res+='</td>\n            <td>'
__eta.res+=__eta.e(user.email)
__eta.res+='</td>\n            <td>'
__eta.res+=__eta.e(user.role)
__eta.res+='</td>\n            <td>'
__eta.res+=__eta.e(user.created_at)
__eta.res+='</td>\n          </tr>\n        '
});
__eta.res+='      </tbody>\n    </table>\n  '
}
__eta.res+='</section>\n'

if (__eta.layout) {
  __eta.res = include (__eta.layout, {...it, body: __eta.res, ...__eta.layoutData});
}

return __eta.res;

};

export const templates = {
  "emails/welcome.eta": template0,
  "errors/404.eta": template1,
  "errors/500.eta": template2,
  "home.eta": template3,
  "layouts/app.eta": template4,
  "partials/footer.eta": template5,
  "partials/nav.eta": template6,
  "users/index.eta": template7,
};
