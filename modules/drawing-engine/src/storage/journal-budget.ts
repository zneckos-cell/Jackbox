export const MAX_JOURNAL_BYTES = 8 * 1024 * 1024;
export const MAX_JOURNAL_OPERATIONS = 10000;

export type JournalBudgetState = "normal" | "warning" | "full";

// Bytes refer to the serialized journal body, excluding the hash.
export function classifyJournalBudget(bytes: number, operations: number): JournalBudgetState {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || !Number.isSafeInteger(operations) || operations < 0)
    throw new RangeError("invalidJournalUsage");
  if (bytes >= MAX_JOURNAL_BYTES || operations >= MAX_JOURNAL_OPERATIONS) return "full";
  if (bytes >= MAX_JOURNAL_BYTES * 0.75 || operations >= MAX_JOURNAL_OPERATIONS * 0.75) return "warning";
  return "normal";
}
