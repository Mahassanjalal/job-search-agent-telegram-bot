import { type DomainError } from "./domain-error.js";

export abstract class ApplicationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly context: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class DomainApplicationError extends ApplicationError {
  constructor(public readonly cause: DomainError) {
    super(`Domain error: ${cause.message}`, cause.code, cause.context);
  }
}

export class AgentExecutionError extends ApplicationError {
  constructor(
    agentName: string,
    public readonly cause: Error,
  ) {
    super(
      `Agent '${agentName}' execution failed: ${cause.message}`,
      "AGENT_EXECUTION_ERROR",
      { agentName, originalError: cause.message },
    );
  }
}

export class WorkflowError extends ApplicationError {
  constructor(
    workflowName: string,
    message: string,
    context: Record<string, unknown>,
  ) {
    super(`Workflow '${workflowName}' failed: ${message}`, "WORKFLOW_ERROR", context);
  }
}
