export type CandidateSpec =
  | { strategy: "testId"; testId: string }
  | { strategy: "role"; role: string; name?: string; level?: number }
  | { strategy: "placeholder"; text: string }
  | { strategy: "css"; selector: string }
  | { strategy: "text"; text: string };

export function locatorStringFromSpec(spec: CandidateSpec): string {
  switch (spec.strategy) {
    case "testId":
      return `getByTestId(${JSON.stringify(spec.testId)})`;
    case "role": {
      const opts: string[] = [];
      if (spec.name !== undefined) {
        opts.push(`name: ${JSON.stringify(spec.name)}`, `exact: false`);
      }
      if (spec.level !== undefined) {
        opts.push(`level: ${spec.level}`);
      }
      if (opts.length === 0) {
        return `getByRole(${JSON.stringify(spec.role)})`;
      }
      return `getByRole(${JSON.stringify(spec.role)}, { ${opts.join(", ")} })`;
    }
    case "placeholder":
      return `getByPlaceholder(${JSON.stringify(spec.text)})`;
    case "css":
      return `locator(${JSON.stringify(spec.selector)})`;
    case "text":
      return `getByText(${JSON.stringify(spec.text)})`;
    default: {
      const _x: never = spec;
      return _x;
    }
  }
}
