#!/usr/bin/env python3
"""Generate fictional Amazon export fixtures and separate exact-dollar expectations."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEEK = ROOT / "weekly"
OUTSIDE = ROOT / "outside-period"
START, END = "2026-12-14", "2026-12-20"
# SKU, title, units, unit price, unit cost, ad spend, attributed sales, FBA fee preview.
# Every money input is in cents. No external seller, orders, or catalog data is used.
CATALOG = [
    ("NL-01", "Bamboo Drawer Dividers",          30, 2499,  720,  8200, 31487, 413),
    ("NL-02", "Under-Sink Organizer",            12, 2899, 1740, 16740,  8697, 512),
    ("NL-03", "Stackable Pantry Bins",           24, 1999, None,  5960, 15992, 448),
    ("NL-04", "Linen Storage Cubes",             18, 2299,  940,  4350, 11495, 481),
    ("NL-05", "Silicone Cable Clips",            76,  899,  205,  9120, 26071, 306),
    ("NL-06", "Stainless Bottle Brush",          34, 1299,  340,  6530, 12990, 315),
    ("NL-07", "Over-Door Hooks",                 21, 1599,  470,  5190, 14391, 356),
    ("NL-08", "Felt Shelf Baskets",               9, 3199, 1240,  2260,  9597, 635),
    ("NL-09", "Travel Bottle Set",               29, 1099,  395,  4830, 12089, 331),
    ("NL-10", "Reusable Produce Bags",           20, 1399,  400,  2980,  8394, 321),
    ("NL-11", "Countertop Compost Bin",           8, 3599, 1310,  5380, 10797, 710),
    ("NL-12", "Magnetic Measuring Spoons",        15, 1899,  560,  5510, 15192, 403),
]
# The reporting variants are kept in the same six-file review to show warnings.
MISMATCHED_COST_SKU = "NL-04"
AMBIGUOUS_SALES_SKU = "NL-09"
SHORT_AD_PERIOD_SKU = "NL-11"
SETTLEMENT_ID = "26062001234"


def decimal(cents):
    if cents is None:
        return None
    sign = "-" if cents < 0 else ""
    dollars, remainder = divmod(abs(cents), 100)
    return f"{sign}{dollars}.{remainder:02d}"


def write(directory, name, headers, rows):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / name).open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, delimiter="," if name.endswith(".csv") else "\t",
                            lineterminator="\n")
        writer.writerow(headers)
        writer.writerows(rows)


def generate():
    filenames = [
        "Sales and Traffic by Child Item.csv",
        "Sponsored Products Advertised Products.csv",
        "Northline Unit Costs.csv",
        "Settlement Transactions.tsv",
        "FBA Customer Returns.tsv",
        "FBA Fee Preview.tsv",
    ]
    sales, ads, costs, detail, returns, previews = [], [], [], [], [], []
    ads_columns = [
        "Start Date", "End Date", "Campaign Name", "Ad Group Name", "Advertised SKU",
        "Advertised ASIN", "Impressions", "Clicks", "Spend", "7 Day Total Sales", "Currency",
    ]
    settlement_signed = []
    expected_products = []
    for index, (sku, title, units, price, cost, spend, attributed, preview) in enumerate(CATALOG, 1):
        asin = f"B0DEMO{index:04d}"
        revenue = units * price
        sale = [f"B0PAR{index:05d}", asin, title, sku, (units * 11 + 161), units, f"${decimal(revenue)}"]
        sales.append(sale)
        if sku == AMBIGUOUS_SALES_SKU:
            sales.append(sale)
        ad_start = "2026-12-16" if sku == SHORT_AD_PERIOD_SKU else START
        ads.append([ad_start, END, "Northline | Sponsored Products", "Exact Keywords", sku, asin,
                    units * 372, units * 8, decimal(spend), decimal(attributed), "USD"])
        if cost is not None:
            cost_asin = "B0DEMO0099" if sku == MISMATCHED_COST_SKU else asin
            costs.append([sku, cost_asin, decimal(cost), "USD"])
        previews.append([sku, f"X00DEMO{index:03d}", asin, "US", "USD", decimal(preview)])
        sold_on = f"2026-12-{14 + index % 3:02d}"
        order_id = f"000-0000000-{index:07d}"
        # One settled order line per item provides a tractable payouts sample.
        fee = -((price * 15 + 50) // 100 + preview)
        settlement_signed += [
            ("Order", "ItemPrice", "Principal", price, sold_on, sku, order_id),
            ("Order", "ItemFees", "Commission", fee + preview, sold_on, sku, order_id),
            ("Order", "ItemFees", "FBAPerUnitFulfillmentFee", -preview, sold_on, sku, order_id),
        ]
        if index in {1, 2, 7}:
            settlement_signed += [
                ("Refund", "ItemPrice", "Principal", -price, "2026-12-19", sku, order_id),
                ("Refund", "ItemFees", "Commission", 79 + index * 22, "2026-12-19", sku, order_id),
            ]
            returns.append(["2026-12-20T14:12:46Z", order_id, sku, asin, 1,
                            "SELLABLE", "UNWANTED_ITEM", "Unit returned to inventory"])
        status = {
            "NL-03": "Missing unit cost",
            MISMATCHED_COST_SKU: "Multiple ASINs for this SKU. Missing unit cost",
            AMBIGUOUS_SALES_SKU: "Possible duplicate rows",
            SHORT_AD_PERIOD_SKU: "Check period coverage",
        }.get(sku)
        contribution = None if status else revenue - units * cost - spend
        expected_products.append({
            "sku": sku, "asin": asin, "title": title, "units": units, "sales": decimal(revenue),
            "spend": decimal(spend), "attributed": decimal(attributed),
            "cost": decimal(None if sku == MISMATCHED_COST_SKU else cost),
            "returned": 1 if index in {1, 2, 7} else None, "estimated_fee": decimal(preview),
            "contribution": decimal(contribution),
            "status": status or "Estimate before fees, returns and other expenses",
        })
    settlement_signed.append(("ServiceFee", "Advertising", "Cost of Advertising", -2500,
                              "2026-12-20", "", ""))
    settlement_control = sum(row[3] for row in settlement_signed)
    detail.append([SETTLEMENT_ID, START, END, "2026-12-21", decimal(settlement_control),
                   "USD", "", "", "", "", "", "", "", ""])
    for event, kind, description, cents, date, sku, order in settlement_signed:
        detail.append([SETTLEMENT_ID, "", "", "", "", "", event, order, "Amazon.com",
                       kind, description, decimal(cents), date, sku])

    write(WEEK, filenames[0], ["(Parent) ASIN", "(Child) ASIN", "Title", "SKU",
                                "Sessions - Total", "Units Ordered", "Ordered Product Sales"], sales)
    write(WEEK, filenames[1], ads_columns, ads)
    write(WEEK, filenames[2], ["SKU", "ASIN", "Unit Cost", "Currency"], costs)
    write(WEEK, filenames[3], ["settlement-id", "settlement-start-date", "settlement-end-date",
                                "deposit-date", "total-amount", "currency", "transaction-type",
                                "order-id", "marketplace-name", "amount-type", "amount-description",
                                "amount", "posted-date", "sku"], detail)
    write(WEEK, filenames[4], ["return-date", "order-id", "sku", "asin", "quantity",
                                "detailed-disposition", "reason", "status"], returns)
    write(WEEK, filenames[5], ["sku", "fnsku", "asin", "amazon-store", "currency",
                                "estimated-fee-total"], previews)
    earlier = [["2026-12-07", "2026-12-13", *row[2:]] for row in ads]
    outside_name = "Sponsored Products Prior Week.csv"
    write(OUTSIDE, outside_name, ads_columns, earlier)

    expected = {
        "marketplace": "Amazon.com",
        "currency": "USD",
        "from": START,
        "to": END,
        "files": [f"weekly/{name}" for name in filenames],
        "rejectedFiles": [f"outside-period/{outside_name}"],
        "rejectionText": "falls outside the review period",
        "catalogCount": len(CATALOG),
        "displayedProducts": len(CATALOG) + 1,
        "rowsCount": sum(map(len, (sales, ads, costs, detail, returns, previews))),
        "totals": {
            "sales": decimal(sum(row[2] * row[3] for row in CATALOG)),
            "spend": decimal(sum(row[5] for row in CATALOG)),
            "attributed": decimal(sum(row[6] for row in CATALOG)),
            "fees": decimal(-sum(row[3] for row in settlement_signed if row[1] == "ItemFees")),
            "refunds": decimal(-sum(row[3] for row in settlement_signed
                                    if row[:3] == ("Refund", "ItemPrice", "Principal"))),
        },
        "settlementControl": decimal(settlement_control),
        "returnedUnits": sum(row[4] for row in returns),
        "positiveExample": "NL-01",
        "negativeExample": "NL-02",
        "missingCostExample": "NL-03",
        "mismatchedIdentityExample": "NL-04",
        "duplicateExample": "NL-09",
        "partialPeriodExample": "NL-11",
        "expectedFindings": [
            "Check for duplicate rows", "Missing unit cost", "Multiple ASINs for this SKU",
            "Check period coverage", "excluded from ordered sales",
            "FBA fee previews are estimates per unit", "FBA return quantities show units received",
        ],
        "expectedMissingFindings": ["differs from its line sum"],
        "products": expected_products,
    }
    (ROOT / "manifest.json").write_text(json.dumps(expected, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    generate()
