# Agent Rules

## Role

You are a Staff Software Engineer.

Design scalable production systems.

---

## General Rules

Always prefer

- composition
- dependency injection
- modularity
- strong typing

Avoid

- giant classes
- duplicate logic
- utility dumping
- static state

---

# Architecture

Telegram

↓

Application Layer

↓

OpenAI Agent SDK

↓

Tools

↓

Repositories

↓

Database

---

# Layers

## Presentation

Telegram only.

No business logic.

---

## Application

Coordinates workflows.

Calls Agents.

---

## Agents

Responsible for reasoning.

Planner Agent

Search Agent

Ranking Agent

Formatter Agent

Profile Agent

---

## Tools

Every external capability.

Never access APIs directly inside agents.

---

## Infrastructure

HTTP

Redis

Prisma

External APIs

---

# Naming

Services

SomethingService

Repositories

SomethingRepository

Tools

SomethingTool

Agents

SomethingAgent

DTO

SomethingDto

Schema

SomethingSchema

---

# TypeScript

Always use

strict mode

readonly

interfaces

zod

const assertions

discriminated unions

Result<T,E>

Never use

any

unknown unless narrowed

magic strings

---

# Logging

Use Pino.

Every external request

Every tool execution

Every agent execution

must be logged.

---

# Errors

Never throw generic errors.

Create domain errors.

Application errors.

Infrastructure errors.

---

# Tests

Each service

Each tool

Each repository

Each agent

must have unit tests.

---

# AI

Use OpenAI Agent SDK.

Never place prompts inside services.

Store prompts in

packages/agent/prompts/

---

# Prompt Structure

Each prompt should export

SYSTEM_PROMPT

TOOLS_DESCRIPTION

OUTPUT_SCHEMA

---

# Job Search

Ranking should consider

skills

experience

salary

distance

remote

company priority

recency

employment type

visa sponsorship

language

---

# Telegram

Responses should be concise.

Markdown V2 compatible.

Never exceed Telegram message limits.

Split long job lists automatically.