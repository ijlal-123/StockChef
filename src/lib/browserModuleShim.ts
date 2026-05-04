import createXGBoost from '../../node_modules/@wlearn/xgboost/wasm/xgboost.cjs';

export function createRequire() {
  return () => createXGBoost;
}
