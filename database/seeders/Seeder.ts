/**
 * Base seeder class: the `Illuminate\Database\Seeder` equivalent.
 * Every seeder has a unique name and an idempotent `run()` method
 * (safe to run repeatedly).
 */
export abstract class Seeder {
  abstract readonly name: string;
  abstract run(): Promise<void>;
}
