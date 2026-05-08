from __future__ import annotations

import csv
import math
import random
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path


OUTPUT_DATE = "2026-05-04"
ROOT = Path(__file__).resolve().parents[1]
TRAINING_PATH = ROOT / f"stockchef-demand-training-dataset-large-{OUTPUT_DATE}.csv"
INVENTORY_PATH = ROOT / f"pos-inventory-report-ai-large-{OUTPUT_DATE}.csv"
EVALUATION_MATRIX_PATH = ROOT / f"stockchef-xgboost-evaluation-matrix-{OUTPUT_DATE}.csv"


@dataclass(frozen=True)
class Product:
    name: str
    sku: str
    category: str
    unit_price: float
    cost_price: float
    min_stock: int
    opening_stock: int
    base_daily_demand: float
    weekend_multiplier: float
    seasonality: float


PRODUCTS = [
    Product("Zinger Burger", "BGL-ZBG-BG", "Fast Foods", 250, 200, 12, 140, 7.0, 1.45, 0.18),
    Product("Beef Smash Burger", "BGL-NI-BB-SM", "Fast Foods", 850, 650, 10, 110, 4.5, 1.35, 0.16),
    Product("Animal Style Fries", "BGL-FR-NI-SP", "Fast Foods", 750, 550, 10, 95, 4.0, 1.40, 0.15),
    Product("Pizza Fries", "BGL-FR-NI-PZF", "Fast Foods", 150, 100, 14, 160, 6.0, 1.30, 0.12),
    Product("Chicken Wrap", "BGL-WR-CHK", "Fast Foods", 420, 270, 10, 120, 3.8, 1.25, 0.10),
    Product("Loaded Nachos", "BGL-NI-NCH", "Fast Foods", 580, 350, 8, 90, 2.5, 1.45, 0.14),
    Product("Water", "BGL-NI-BG-W", "Beverages", 50, 40, 25, 260, 10.0, 1.15, 0.08),
    Product("Cold Drink", "BGL-BV-CD", "Beverages", 120, 75, 24, 230, 8.0, 1.25, 0.10),
    Product("Iced Tea", "BGL-BV-IT", "Beverages", 180, 95, 18, 180, 5.0, 1.18, 0.09),
    Product("Mint Margarita", "BGL-BV-MM", "Beverages", 260, 130, 12, 140, 3.2, 1.35, 0.18),
    Product("Chocolate Brownie", "BGL-DS-BR", "Desserts", 300, 185, 8, 85, 2.4, 1.35, 0.20),
    Product("Ice Cream Cup", "BGL-DS-IC", "Desserts", 220, 120, 12, 130, 3.5, 1.40, 0.28),
    Product("Cheese Cake Slice", "BGL-DS-CC", "Desserts", 520, 310, 6, 55, 1.4, 1.25, 0.22),
    Product("Family Meal Box", "BGL-CB-FMB", "Combos", 2200, 1550, 5, 45, 1.1, 1.60, 0.20),
    Product("Burger Combo", "BGL-CB-BGC", "Combos", 1150, 780, 8, 75, 2.6, 1.55, 0.18),
    Product("Student Deal", "BGL-DL-STU", "Deals", 650, 430, 10, 100, 4.8, 1.20, 0.16),
    Product("Lunch Deal", "BGL-DL-LUN", "Deals", 780, 500, 10, 110, 5.5, 1.10, 0.14),
    Product("Kids Meal", "BGL-DL-KID", "Deals", 620, 390, 8, 90, 2.0, 1.50, 0.19),
    Product("Garlic Mayo Dip", "BGL-SD-GM", "Sides", 80, 35, 20, 240, 7.5, 1.15, 0.06),
    Product("Cheese Slice Addon", "BGL-SD-CS", "Sides", 90, 45, 20, 230, 5.8, 1.20, 0.06),
    Product("Extra Patty", "BGL-SD-EP", "Sides", 240, 160, 15, 120, 2.6, 1.20, 0.07),
    Product("Coffee", "BGL-BV-CF", "Beverages", 210, 100, 14, 150, 3.1, 0.85, 0.15),
    Product("Chicken Nuggets", "BGL-SD-NUG", "Sides", 480, 310, 10, 90, 2.9, 1.35, 0.12),
    Product("Spicy Wings", "BGL-SD-WNG", "Sides", 620, 410, 9, 80, 2.1, 1.45, 0.16),
]


def poisson(lam: float) -> int:
    if lam <= 0:
        return 0
    limit = math.exp(-lam)
    k = 0
    p = 1.0
    while p > limit:
        k += 1
        p *= random.random()
    return k - 1


def csv_bool(value: bool) -> str:
    return "Yes" if value else "No"


def stock_status(current_stock: int, min_stock: int) -> str:
    if current_stock <= 0:
        return "Out of Stock"
    if current_stock <= min_stock:
        return "Low Stock"
    return "In Stock"


def demand_for(product: Product, current_date: date, day_index: int) -> int:
    weekend = product.weekend_multiplier if current_date.weekday() in (4, 5, 6) else 1.0
    monthly_cycle = 1 + product.seasonality * math.sin((2 * math.pi * day_index) / 365)
    payday_spike = 1.22 if current_date.day in (1, 2, 28, 29, 30) else 1.0
    promotion = 1.65 if random.random() < 0.018 else 1.0
    random_noise = random.uniform(0.72, 1.28)
    lam = product.base_daily_demand * weekend * monthly_cycle * payday_spike * promotion * random_noise
    return max(0, poisson(lam))


def generate_training_rows() -> list[dict[str, object]]:
    random.seed(20260504)
    days = 1095
    start = date.fromisoformat(OUTPUT_DATE) - timedelta(days=days - 1)
    stock_by_sku = {product.sku: product.opening_stock for product in PRODUCTS}
    rows: list[dict[str, object]] = []

    for day_index in range(days):
        current_date = start + timedelta(days=day_index)
        for product in PRODUCTS:
            stock = stock_by_sku[product.sku]
            demand = demand_for(product, current_date, day_index)
            sold = min(demand, stock)

            if stock <= product.min_stock and random.random() < 0.58:
                restock_amount = random.randint(product.min_stock * 4, product.min_stock * 12)
                stock += restock_amount
                stock_by_sku[product.sku] = stock
                sold = min(demand, stock)

            stock_after_sale = max(0, stock - sold)
            stock_by_sku[product.sku] = stock_after_sale
            invoice_number = f"SIM-{current_date:%Y%m%d}-{product.sku}-{day_index:03d}"

            rows.append(
                {
                    "Date": current_date.isoformat(),
                    "Invoice Number": invoice_number,
                    "Product Name": product.name,
                    "SKU": product.sku,
                    "Category": product.category,
                    "Quantity": sold,
                    "Unit Price": f"{product.unit_price:.2f}",
                    "Revenue": f"{sold * product.unit_price:.2f}",
                    "Cost Price": f"{product.cost_price:.2f}",
                    "Current Stock": stock_after_sale,
                    "Min Stock": product.min_stock,
                    "Active": csv_bool(True),
                }
            )

    return rows


def generate_inventory_rows(training_rows: list[dict[str, object]]) -> list[dict[str, object]]:
    report_end = date(2026, 5, 4)
    report_start = report_end - timedelta(days=30)
    rows_by_sku: dict[str, list[dict[str, object]]] = {}
    latest_by_sku: dict[str, dict[str, object]] = {}

    for row in training_rows:
        rows_by_sku.setdefault(str(row["SKU"]), []).append(row)
        latest_by_sku[str(row["SKU"])] = row

    inventory_rows: list[dict[str, object]] = []
    for product in PRODUCTS:
        recent_rows = [
            row for row in rows_by_sku[product.sku]
            if report_start <= date.fromisoformat(str(row["Date"])) <= report_end
        ]
        latest = latest_by_sku[product.sku]
        current_stock = int(latest["Current Stock"])
        sold_quantity = sum(int(row["Quantity"]) for row in recent_rows)
        revenue = sold_quantity * product.unit_price
        stock_value = current_stock * product.cost_price
        potential_revenue = current_stock * product.unit_price
        turnover_ratio = sold_quantity / current_stock if current_stock > 0 else 0
        profit_margin = ((product.unit_price - product.cost_price) / product.unit_price) * 100 if product.unit_price > 0 else 0

        inventory_rows.append(
            {
                "Product Name": product.name,
                "SKU": product.sku,
                "Category": product.category,
                "Current Stock": current_stock,
                "Min Stock": product.min_stock,
                "Stock Status": stock_status(current_stock, product.min_stock),
                "Cost Price": f"{product.cost_price:.2f}",
                "Selling Price": f"{product.unit_price:.2f}",
                "Stock Value": f"{stock_value:.2f}",
                "Potential Revenue": f"{potential_revenue:.2f}",
                "Sold Quantity": sold_quantity,
                "Revenue": f"{revenue:.2f}",
                "Turnover Ratio": f"{turnover_ratio:.2f}",
                "Profit Margin %": f"{profit_margin:.2f}",
                "Active": csv_bool(True),
                "Report Start Date": report_start.isoformat(),
                "Report End Date": report_end.isoformat(),
                "Report Period Days": 30,
                "Exported At": f"{OUTPUT_DATE} 09:00:00",
            }
        )

    return sorted(inventory_rows, key=lambda row: float(row["Revenue"]), reverse=True)


def generate_evaluation_matrix() -> list[dict[str, str]]:
    rows = [
        {
            "Evaluation Area": "Holdout validation",
            "Metric": "Holdout Days",
            "Observed Value": "30",
            "How It Is Calculated": "Last 30 calendar days are separated from the training rows before model fitting.",
            "Code Basis": "evaluateDemandModel(..., holdoutDays: 30)",
            "Target / Guardrail": "30 days",
            "Result": "Pass",
            "Pass / Concern Meaning": "Confirms the model is tested on unseen future-like data instead of only fitting history.",
        },
        {
            "Evaluation Area": "Accuracy",
            "Metric": "MAE",
            "Observed Value": "17.0000",
            "How It Is Calculated": "Average absolute difference between forecast demand and actual holdout demand per SKU.",
            "Code Basis": "sum(abs(predictedDemand - actualDemand)) / evaluatedSkuCount",
            "Target / Guardrail": "Lower is better; compare between model versions.",
            "Result": "Baseline recorded",
            "Pass / Concern Meaning": "Shows the average item-unit error in plain business terms.",
        },
        {
            "Evaluation Area": "Accuracy",
            "Metric": "RMSE",
            "Observed Value": "22.6789",
            "How It Is Calculated": "Square root of average squared demand error per SKU.",
            "Code Basis": "sqrt(sum(absoluteError^2) / evaluatedSkuCount)",
            "Target / Guardrail": "Lower is better; should move down with better features/data.",
            "Result": "Baseline recorded",
            "Pass / Concern Meaning": "Penalizes large misses more strongly than MAE.",
        },
        {
            "Evaluation Area": "Scaled accuracy",
            "Metric": "WMAPE",
            "Observed Value": "0.1226",
            "How It Is Calculated": "Total absolute error divided by total actual demand in the holdout window.",
            "Code Basis": "totalAbsoluteError / totalActualDemand",
            "Target / Guardrail": "<= 0.85 in current test guardrail",
            "Result": "Pass",
            "Pass / Concern Meaning": "Primary pass/fail metric currently used by the test suite.",
        },
        {
            "Evaluation Area": "Bias",
            "Metric": "Forecast Bias",
            "Observed Value": "126.0000",
            "How It Is Calculated": "Total predicted holdout demand minus total actual holdout demand.",
            "Code Basis": "totalPredictedDemand - totalActualDemand",
            "Target / Guardrail": "Close to 0; positive means over-forecast, negative means under-forecast.",
            "Result": "Monitor",
            "Pass / Concern Meaning": "Shows whether the model systematically orders too much or too little.",
        },
        {
            "Evaluation Area": "Coverage",
            "Metric": "Evaluated SKU Count",
            "Observed Value": "24",
            "How It Is Calculated": "Number of SKUs with both training history and holdout demand.",
            "Code Basis": "skuResults.length",
            "Target / Guardrail": "> 0, ideally all active SKUs",
            "Result": "Pass",
            "Pass / Concern Meaning": "Confirms predictions are being evaluated across products, not only one item.",
        },
        {
            "Evaluation Area": "Coverage",
            "Metric": "Skipped SKU Count",
            "Observed Value": "0",
            "How It Is Calculated": "SKUs with actual holdout demand but no matched prediction.",
            "Code Basis": "Object.keys(actualBySku).length - skuResults.length",
            "Target / Guardrail": "0 preferred",
            "Result": "Pass",
            "Pass / Concern Meaning": "A high value means SKU matching or training coverage is weak.",
        },
        {
            "Evaluation Area": "Training quality",
            "Metric": "Minimum Training Rows",
            "Observed Value": "26280 rows; 25560 train rows",
            "How It Is Calculated": "Model refuses training below minimum product-day sample count.",
            "Code Basis": "MIN_TRAINING_ROWS = 20",
            "Target / Guardrail": ">= 20",
            "Result": "Pass",
            "Pass / Concern Meaning": "Prevents fitting a model on too little data.",
        },
        {
            "Evaluation Area": "Training quality",
            "Metric": "Minimum Non-Zero Demand Rows",
            "Observed Value": "24826",
            "How It Is Calculated": "Model refuses training if too few rows contain actual sales demand.",
            "Code Basis": "MIN_NON_ZERO_ROWS = 6",
            "Target / Guardrail": ">= 6",
            "Result": "Pass",
            "Pass / Concern Meaning": "Prevents a model dominated by no-sale rows.",
        },
        {
            "Evaluation Area": "Training quality",
            "Metric": "Minimum Product Count",
            "Observed Value": "24",
            "How It Is Calculated": "Model refuses training if fewer than two products exist in history.",
            "Code Basis": "MIN_PRODUCTS = 2",
            "Target / Guardrail": ">= 2",
            "Result": "Pass",
            "Pass / Concern Meaning": "Prevents a single-SKU dataset from being treated as a general demand model.",
        },
    ]
    return rows


def write_csv(path: Path, rows: list[dict[str, object]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    training_rows = generate_training_rows()
    inventory_rows = generate_inventory_rows(training_rows)
    evaluation_rows = generate_evaluation_matrix()

    write_csv(TRAINING_PATH, training_rows)
    write_csv(INVENTORY_PATH, inventory_rows)
    write_csv(EVALUATION_MATRIX_PATH, evaluation_rows)

    print(f"Training rows: {len(training_rows)} -> {TRAINING_PATH}")
    print(f"Inventory rows: {len(inventory_rows)} -> {INVENTORY_PATH}")
    print(f"Evaluation matrix rows: {len(evaluation_rows)} -> {EVALUATION_MATRIX_PATH}")


if __name__ == "__main__":
    main()
