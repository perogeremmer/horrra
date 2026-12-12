import { UserFactory } from "./UserFactory";
// @demo:start
import { PostFactory } from "./PostFactory";
import { UploadFactory } from "./UploadFactory";
// @demo:end

export { Factory } from "./Factory";
export type { Attributes } from "./Factory";
export { UserFactory } from "./UserFactory";
// @demo:start
export { PostFactory } from "./PostFactory";
export { UploadFactory } from "./UploadFactory";
// @demo:end

/**
 * Factories are always created fresh so `state()`/`count()` does not leak into
 * the next use (between tests, for example).
 */
export function users(): UserFactory {
  return new UserFactory();
}

// @demo:start
export function posts(): PostFactory {
  return new PostFactory();
}

export function uploads(): UploadFactory {
  return new UploadFactory();
}
// @demo:end
