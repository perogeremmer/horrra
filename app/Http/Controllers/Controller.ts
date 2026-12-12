import { gate } from "../../Auth/abilities";
import type { AppContainer } from "@horrra/core/Container";
import type { AppContext } from "@horrra/core/Http/context";
import { HttpError } from "@horrra/core/Support/HttpError";
// @web:start
import { view, type ViewData } from "@horrra/core/Views/view";
// @web:end
import { t } from "@horrra/core/Support/lang";

/**
 * Base controller: container access plus the view render helper.
 */
export abstract class Controller {
  constructor(protected readonly container: AppContainer) {}

  // @web:start
  protected render(name: string, data: ViewData = {}): string {
    return view(name, {
      appName: this.container.config.name,
      env: this.container.config.env,
      t,
      ...data,
    });
  }
  // @web:end

  /**
   * Throw 403 when the current user is not allowed to act on the subject.
   *
   *   await this.authorize(c, "upload.delete", row);
   */
  protected async authorize(c: AppContext, ability: string, ...subject: unknown[]): Promise<void> {
    await gate.authorize(c.get("user"), ability, ...subject);
  }

  protected requireParam(c: AppContext, key: string): string {
    const value = c.req.param(key);
    if (!value) throw HttpError.notFound(`Parameter "${key}" is missing`);
    return value;
  }

  protected numericParam(c: AppContext, key: string): number {
    const value = Number(this.requireParam(c, key));
    if (!Number.isInteger(value) || value <= 0) {
      throw HttpError.unprocessable(`Parameter "${key}" must be a positive number`);
    }
    return value;
  }
}
