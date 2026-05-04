declare module '*.cjs' {
  const createXGBoost: (options?: Record<string, unknown>) => Promise<unknown>;
  export default createXGBoost;
}
