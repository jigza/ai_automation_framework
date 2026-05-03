/** Serializable payload from frame.evaluate (matches collect script). */
export interface RawCollectedElement {
  tag: string;
  id?: string;
  role?: string;
  dataTestId?: string;
  nameAttr?: string;
  type?: string;
  placeholder?: string;
  ariaLabel?: string;
  href?: string;
  textSnippet: string;
  shadowPath: number[];
  /** Set for <h1>–<h6> or role="heading" with aria-level */
  headingLevel?: number;
}
