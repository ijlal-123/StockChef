# StockChef POS System

A modern point-of-sale system built with React, TypeScript, Vite, and Supabase. StockChef supports sales, inventory, customers, discounts, reports, role-based access, and on-device XGBoost demand forecasting for inventory planning.

## Features

### POS And Sales
- Multi-tab POS interface for serving multiple customers at the same time.
- Product search, category filtering, cart editing, draft sales, and customer selection.
- Cash, card, credit, and receipt-oriented sales workflows.
- Completed and credit sales are available for analytics and demand-model training.

### Inventory
- Product management with SKU, barcode, category, stock, minimum stock, pricing, and cost.
- Weight-based products, non-stock items, batch/expiry tracking, and low-stock visibility.
- Inventory CSV reports include forecast-ready metadata such as report period, start/end date, and export timestamp.

### Reports And Analytics
- Sales, customer, product, and inventory reporting with Recharts visualizations.
- CSV exports for sales and inventory.
- Demand training dataset export with product-level rows for model training.

### Predictions
- Admin/manager-only Predictions tab.
- Upload an inventory report CSV by drag-and-drop or file picker.
- Select forecast periods such as 7, 14, 30, 60, or 90 days.
- Train an on-device XGBoost model from local StockChef sales history.
- Upload a StockChef-format product-level training dataset when local sales history is insufficient.
- Store the trained XGBoost artifact, feature schema, history metadata, and model version in IndexedDB.
- Forecast demand, projected stock, recommended restock, stockout estimate, risk, confidence, and model source.
- Fall back to a clearly marked heuristic forecast for unseen products or when no model exists.

### Users And Access
- Supabase authentication.
- Role-based navigation and access for admin, manager, and cashier users.
- Predictions are shown only to admin and manager users.

## Technology Stack

- React 18
- TypeScript
- Vite
- Supabase
- Tailwind CSS
- Recharts
- Lucide React
- date-fns
- `@wlearn/xgboost` for browser-side XGBoost/WASM
- Vitest for model and evaluation tests

## Setup

### Prerequisites
- Node.js 18 or newer
- npm
- Supabase project

### Install

```bash
npm install
```

### Environment

Create `.env.local` in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

### Database

Run the SQL setup files in Supabase as needed:

- `supabase_init.sql` for the main schema and seed setup.
- `supabase_deals_migration.sql` for deal/discount support.

After setup, start the app and create/configure the first admin user.

## Development

Start the Vite dev server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Lint the project:

```bash
npm run lint
```

Note: this project currently has some pre-existing TypeScript/lint debt outside the demand prediction work. The changed prediction and evaluation files are lint-clean, and the production build passes.

## Demand Forecasting Workflow

### 1. Export Or Prepare Training Data

The model trains on product-level demand rows. Use the Demand Training Dataset export from Predictions/Reports, or provide a CSV with these columns:

```text
Date,Invoice Number,Product Name,SKU,Category,Quantity,Unit Price,Revenue,Cost Price,Current Stock,Min Stock,Active
```

Deal sales are represented as component product rows, with component quantity multiplied by deal quantity.

### 2. Train The Model

Open Predictions as an admin or manager:

1. Use **Train / Refresh Model** to train from existing StockChef sales history.
2. If local history is too small, upload a product-level training CSV.
3. The trained XGBoost model is stored locally in IndexedDB.
4. Use **Reset Model** to remove the local model artifact.

### 3. Forecast Demand

1. Upload an inventory report CSV.
2. Choose the forecast period.
3. If the report is legacy and has no report-period metadata, select the source report period manually.
4. Review forecast cards, charts, and the item-level prediction table.

The model uses day-by-day forecasts and then calculates stock risk:

```text
projectedStock = Current Stock - forecastDemand
recommendedRestock = max(0, forecastDemand + Min Stock - Current Stock)
```

Risk labels:

- `Critical`: projected stock is below zero.
- `Watch`: projected stock is at or below minimum stock.
- `Stable`: projected stock remains above minimum stock.

## Testing

The project uses Vitest for demand model tests and real-data model evaluation.

Run all tests:

```bash
npm run test
```

Run deterministic demand model tests only:

```bash
npm run test:model
```

Run the real StockChef holdout evaluation:

```bash
npm run eval:model
```

The default evaluation dataset is:

```text
stockchef-demand-training-dataset-2026-05-04.csv
```

To evaluate another StockChef demand training export:

```bash
DEMAND_EVAL_CSV=path/to/your-training-export.csv npm run eval:model
```

On Windows PowerShell:

```powershell
$env:DEMAND_EVAL_CSV="C:\path\to\your-training-export.csv"
npm run eval:model
```

### What The Tests Cover

`npm run test:model` verifies:

- Insufficient training data returns friendly warnings.
- Missing training CSV columns are rejected.
- Invalid training CSV values are rejected.
- Unseen SKUs use heuristic fallback.
- Prediction output includes stable stock/risk/restock/confidence fields.

`npm run eval:model` verifies:

- The real dataset can train an XGBoost model.
- The most recent 30 days are held out for future-like evaluation.
- Metrics are finite and structurally valid.
- WMAPE is below the initial guardrail threshold of `0.85`.

The evaluation prints:

```text
Rows
Train range
Holdout range
Evaluated/skipped SKUs
MAE
RMSE
WMAPE
Bias
```

Latest observed evaluation result on the included dataset:

```text
Rows: 19194 (17987 train, 1207 holdout)
Train range: 2025-01-01 to 2026-04-04
Holdout range: 2026-04-05 to 2026-05-04
SKUs: 6 evaluated, 0 skipped
MAE: 71.5000
RMSE: 90.2875
WMAPE: 0.0798 (threshold 0.8500)
Bias: -67.0000
```

## Project Structure

```text
src/
├── components/
│   ├── auth/
│   ├── customers/
│   ├── discounts/
│   ├── inventory/
│   ├── layout/
│   ├── pos/
│   ├── predictions/
│   ├── reports/
│   ├── settings/
│   ├── transactions/
│   └── users/
├── context/
├── lib/
│   ├── xgboostDemandModel.ts
│   ├── xgboostDemandEvaluation.ts
│   └── services.ts
├── types/
└── main.tsx
```

## Troubleshooting

### Supabase Connection Errors
- Check `.env.local`.
- Confirm the Supabase project is running.
- Confirm required tables were created by the SQL setup files.

### Build Warnings
- The XGBoost WASM package may produce Vite warnings about guarded `node:fs` and `node:crypto` imports. The production build currently completes successfully.
- Vite may warn about large chunks because the app and WASM runtime are bundled together.

### Test Dataset Missing

If `npm run eval:model` cannot find the default CSV, either restore `stockchef-demand-training-dataset-2026-05-04.csv` at the project root or set `DEMAND_EVAL_CSV`.

## License

This software is provided free of charge for personal, academic, and non-commercial use.

Commercial use, including proprietary software, paid services, or redistribution for profit, is not permitted without prior written consent from the project team.

For licensing questions, contact: **k226003@nu.edu.pk**.

## Acknowledgments

- Developed as a Final Year Project by:
  - Areeb-ur-Rehman (22K-5125)
  - Huzefa Saifuddin (22K-6003)
  - Ijlal Iqbal (22K-5034)
- Built with [React](https://react.dev/)
- Powered by [Supabase](https://supabase.com/)
- Styled with [Tailwind CSS](https://tailwindcss.com/)
- Charts by [Recharts](https://recharts.org/)
- Icons from [Lucide](https://lucide.dev/)

---

**Version**: 1.0.0  
**Last Updated**: May 2026  
**Developed by**: Areeb-ur-Rehman (22K-5125), Huzefa Saifuddin (22K-6003), and Ijlal Iqbal (22K-5034)  
**Contact**: k226003@nu.edu.pk
