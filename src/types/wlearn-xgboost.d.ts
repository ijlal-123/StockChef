declare module '@wlearn/xgboost' {
  export interface XGBModelParams {
    objective?: string;
    max_depth?: number;
    eta?: number;
    numRound?: number;
    subsample?: number;
    colsample_bytree?: number;
    lambda?: number;
    alpha?: number;
    verbosity?: number;
    coerce?: 'auto' | 'warn' | 'error';
  }

  export class XGBModel {
    static create(params?: XGBModelParams): Promise<XGBModel>;
    static load(buffer: Uint8Array): Promise<XGBModel>;
    fit(X: number[][] | { data: Float64Array; rows: number; cols: number }, y: number[] | Float64Array): this;
    predict(X: number[][] | { data: Float64Array; rows: number; cols: number }): Float64Array;
    save(): Uint8Array;
    dispose(): void;
  }
}
