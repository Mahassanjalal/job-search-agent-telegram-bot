import { ApplicationError } from "./application-error.js";

export abstract class InfrastructureError extends ApplicationError {
  public abstract readonly retryable: boolean;

  constructor(
    message: string,
    code: string,
    context: Record<string, unknown>,
  ) {
    super(message, code, context);
    this.name = this.constructor.name;
  }
}

export class DatabaseError extends InfrastructureError {
  public readonly retryable: boolean;

  constructor(
    code: string,
    message: string,
    context: Record<string, unknown>,
    retryable = false,
  ) {
    super(message, code, context);
    this.retryable = retryable;
  }
}

export class RedisError extends InfrastructureError {
  public readonly retryable = true;

  constructor(
    message: string,
    context: Record<string, unknown>,
  ) {
    super(message, "REDIS_ERROR", context);
  }
}

export class HttpError extends InfrastructureError {
  public readonly retryable: boolean;
  public readonly statusCode: number;

  constructor(
    message: string,
    context: Record<string, unknown>,
    statusCode: number,
    retryable = false,
  ) {
    super(message, "HTTP_ERROR", context);
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export class ConfigurationError extends InfrastructureError {
  public readonly retryable = false;

  constructor(
    message: string,
    context: Record<string, unknown>,
  ) {
    super(message, "CONFIGURATION_ERROR", context);
  }
}
