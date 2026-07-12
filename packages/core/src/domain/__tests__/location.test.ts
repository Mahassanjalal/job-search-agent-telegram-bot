import { describe, it, expect } from "vitest";
import { resolveLocation } from "../location.js";

describe("resolveLocation", () => {
  it("resolves GCC cities to the correct country", () => {
    expect(resolveLocation("Riyadh")).toEqual({ city: "Riyadh", country: "SA" });
    expect(resolveLocation("Dubai")).toEqual({ city: "Dubai", country: "AE" });
    expect(resolveLocation("Doha")).toEqual({ city: "Doha", country: "QA" });
  });

  it("resolves country names and phrases", () => {
    expect(resolveLocation("Saudi Arabia")).toEqual({ city: "Saudi", country: "SA" });
    expect(resolveLocation("Find me jobs in the UAE")).toEqual({
      city: "UAE",
      country: "AE",
    });
  });

  it("maps common non-GCC regions", () => {
    expect(resolveLocation("New York")).toEqual({ city: "New York", country: "US" });
    expect(resolveLocation("London")).toEqual({ city: "London", country: "GB" });
  });

  it("returns undefined for unrecognized or empty input", () => {
    expect(resolveLocation(undefined)).toBeUndefined();
    expect(resolveLocation("")).toBeUndefined();
    expect(resolveLocation("software engineer")).toBeUndefined();
  });
});
