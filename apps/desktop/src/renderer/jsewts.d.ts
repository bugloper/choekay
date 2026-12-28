declare module "jsewts" {
  const jsewts: {
    /** Wylie (EWTS) → Tibetan Unicode. Problems are appended to warns. */
    fromWylie(str: string, opts?: unknown, warns?: string[]): string;
    toWylie(str: string, escape?: boolean, warns?: string[]): string;
  };
  export default jsewts;
}
