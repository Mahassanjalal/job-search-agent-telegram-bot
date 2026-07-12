/**
 * Result monad for typed error handling.
 * Never throw generic errors — use Result<T, E> instead.
 */

export type Result<T, E = Error> = Success<T, E> | Failure<T, E>;

class Success<T, E = Error> {
  public readonly ok = true as const;
  private constructor(public readonly value: T) {}

  public static of<T, E = Error>(value: T): Success<T, E> {
    return new Success(value);
  }

  public map<U>(fn: (value: T) => U): Result<U, E> {
    return Success.of(fn(this.value));
  }

  public mapErr<F>(_fn: (error: E) => F): Result<T, F> {
    return this as unknown as Result<T, F>;
  }

  public flatMap<U>(fn: (value: T) => Result<U, E>): Result<U, E> {
    return fn(this.value);
  }

  public match<U>(matchers: { ok: (value: T) => U; err: (error: E) => U }): U {
    return matchers.ok(this.value);
  }

  public unwrap(): T {
    return this.value;
  }

  public unwrapOr(_default: T): T {
    return this.value;
  }
}

class Failure<T, E = Error> {
  public readonly ok = false as const;
  private constructor(public readonly error: E) {}

  public static of<T, E = Error>(error: E): Failure<T, E> {
    return new Failure(error);
  }

  public map<U>(_fn: (value: T) => U): Result<U, E> {
    return this as unknown as Result<U, E>;
  }

  public mapErr<F>(fn: (error: E) => F): Result<T, F> {
    return Failure.of(fn(this.error));
  }

  public flatMap<U>(_fn: (value: T) => Result<U, E>): Result<U, E> {
    return this as unknown as Result<U, E>;
  }

  public match<U>(matchers: { ok: (value: T) => U; err: (error: E) => U }): U {
    return matchers.err(this.error);
  }

  public unwrap(): never {
    throw this.error;
  }

  public unwrapOr(defaultValue: T): T {
    return defaultValue;
  }
}

export const ok = Success.of;
export const fail = Failure.of;
