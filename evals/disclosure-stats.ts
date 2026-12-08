import type { DisclosureRun } from "./disclosure";

export const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export function tokensPerChar(results: DisclosureRun[]): number {
  const upfront = results.filter((result) => result.setup === "upfront" && result.contexts.length);
  const [small, large] = [Math.min, Math.max].map((pick) => pick(...upfront.map((result) => result.size)));
  if (!upfront.length || small === large) return 0.404;
  const at = (size: number, value: (result: DisclosureRun) => number) => median(upfront.filter((result) => result.size === size).map(value));
  return (
    (at(large, (r) => r.contexts[0]) - at(small, (r) => r.contexts[0])) / (at(large, (r) => r.agentsMdChars) - at(small, (r) => r.agentsMdChars))
  );
}
