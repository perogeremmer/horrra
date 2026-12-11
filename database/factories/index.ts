import { PostFactory } from "./PostFactory";
import { UploadFactory } from "./UploadFactory";
import { UserFactory } from "./UserFactory";

export { Factory } from "./Factory";
export type { Attributes } from "./Factory";
export { PostFactory } from "./PostFactory";
export { UploadFactory } from "./UploadFactory";
export { UserFactory } from "./UserFactory";

/**
 * Factories are always created fresh so `state()`/`count()` does not leak into
 * the next use (between tests, for example).
 */
export function users(): UserFactory {
  return new UserFactory();
}

export function posts(): PostFactory {
  return new PostFactory();
}

export function uploads(): UploadFactory {
  return new UploadFactory();
}
