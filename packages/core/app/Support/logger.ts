export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogChannel {
  readonly name: string;
  write(level: LogLevel, message: string, context?: Record<string, unknown>): void;
}

/** Default channel: text lines on the console. */
export class ConsoleLogChannel implements LogChannel {
  readonly name = "console";

  write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    const line = `[${level}] ${message}`;
    const target = level === "error" ? console.error : level === "warn" ? console.warn : console.log;

    if (context && Object.keys(context).length > 0) target(line, context);
    else target(line);
  }
}

/** Single-line JSON channel, a good fit for log collectors. */
export class JsonLogChannel implements LogChannel {
  readonly name = "json";

  write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    const payload = JSON.stringify({
      time: new Date().toISOString(),
      level,
      message,
      ...(context ?? {}),
    });
    const target = level === "error" ? console.error : level === "warn" ? console.warn : console.log;

    target(payload);
  }
}

/** Channel for tests: keeps entries so they can be asserted. */
export class MemoryLogChannel implements LogChannel {
  readonly name = "memory";
  readonly entries: { level: LogLevel; message: string; context?: Record<string, unknown> }[] = [];

  write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    this.entries.push({ level, message, context });
  }

  clear(): void {
    this.entries.length = 0;
  }
}

let activeChannel: LogChannel = new ConsoleLogChannel();

/** Log facade, the equivalent of `Log::info()` in Laravel. */
export const Log = {
  use(channel: LogChannel): void {
    activeChannel = channel;
  },

  get channel(): LogChannel {
    return activeChannel;
  },

  write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    activeChannel.write(level, message, context);
  },

  debug(message: string, context?: Record<string, unknown>): void {
    Log.write("debug", message, context);
  },
  info(message: string, context?: Record<string, unknown>): void {
    Log.write("info", message, context);
  },
  warn(message: string, context?: Record<string, unknown>): void {
    Log.write("warn", message, context);
  },
  error(message: string, context?: Record<string, unknown>): void {
    Log.write("error", message, context);
  },
};
