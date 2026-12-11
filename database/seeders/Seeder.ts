/**
 * Base class seeder — analog `Illuminate\Database\Seeder`.
 * Setiap seeder punya nama unik dan method `run()` yang idempotent
 * (aman dijalankan berulang).
 */
export abstract class Seeder {
  abstract readonly name: string;
  abstract run(): Promise<void>;
}
