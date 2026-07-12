export abstract class DomainError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly context: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class JobNotFoundError extends DomainError {
  constructor(jobId: string) {
    super(`Job not found: ${jobId}`, "JOB_NOT_FOUND", { jobId });
  }
}

export class InvalidJobDataError extends DomainError {
  constructor(issues: readonly string[]) {
    super(`Invalid job data: ${issues.join("; ")}`, "INVALID_JOB_DATA", { issues });
  }
}

export class UserNotFoundError extends DomainError {
  constructor(userId: string) {
    super(`User not found: ${userId}`, "USER_NOT_FOUND", { userId });
  }
}

export class InvalidSalaryError extends DomainError {
  constructor(min: number, max: number) {
    super(`Invalid salary range: min ${min} > max ${max}`, "INVALID_SALARY", { min, max });
  }
}

export class InvalidLocationError extends DomainError {
  constructor(location: string) {
    super(`Invalid location: ${location}`, "INVALID_LOCATION", { location });
  }
}

export class PreferenceNotFoundError extends DomainError {
  constructor(userId: string) {
    super(`Preferences not found for user: ${userId}`, "PREFERENCE_NOT_FOUND", { userId });
  }
}
