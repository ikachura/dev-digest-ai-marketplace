export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** The middle value; for an even number of values the mean of the two in the middle. `values` must not be empty. */
export function median(values: number[]): number {
  const sorted = [...values].sort();
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
