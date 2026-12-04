// A select field's options and their optional group labels.

export interface Choice<Value extends string = string> {
  readonly value: Value;
  readonly label: string;
  /** The heading of the group it stands in; none for the options before the first heading. */
  readonly group?: string;
}
