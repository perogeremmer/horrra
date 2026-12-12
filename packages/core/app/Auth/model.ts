/**
 * The auth model contract.
 *
 * Middleware needs to turn a user id into a record, but the user model belongs
 * to the application. Instead of importing `app/Models/User`, the framework
 * asks for a provider that the app registers at boot:
 *
 *   useAuthModel(User);   // in createApp
 *
 * This is the same split as `config/auth.php` picking the User model in
 * Laravel. It is what lets the middleware live in the package.
 */
export interface AuthModelUser {
  id: number | string;
  email: string;
  name: string;
  role: string;
}

export interface AuthModel {
  find(id: number | string): Promise<AuthModelUser | null>;
}

let model: AuthModel | null = null;

export function useAuthModel(next: AuthModel): void {
  model = next;
}

export function authModel(): AuthModel {
  if (!model) {
    throw new Error(
      "No auth model registered. Call `useAuthModel(User)` inside createApp() before handling requests.",
    );
  }

  return model;
}

/** For tests and tooling that need to reset the registration. */
export function forgetAuthModel(): void {
  model = null;
}
