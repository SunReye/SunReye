/** A typed coordinate, with a comma or a point; empty or not a number is none. */
export function coordinate(text: string): number | undefined {
  const value = Number(text.trim().replace(",", "."));

  return text.trim() === "" || Number.isNaN(value) ? undefined : value;
}
