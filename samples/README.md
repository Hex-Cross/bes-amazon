# Try a fictional Amazon review

These sample exports describe 12 fictional Northline Home products. The product identifiers, names and order numbers were generated for demonstration. The files contain no Amazon customer records.

1. In Import Reports, choose the built-in example or manually select the six files in `weekly/`.
2. For manual import, set the marketplace to Amazon.com, currency to USD and period to December 14 through 20, 2026.
3. Run the review and compare the results below.
4. To see reporting-period validation, try `outside-period/Sponsored Products Prior Week.csv` in a separate batch with the same review period.

| Measure | USD |
| --- | ---: |
| Ordered product sales | 4,911.04 |
| Advertising spend in the supplied ad records | 770.50 |
| Seven-day ad-attributed sales in the supplied ad records | 1,771.92 |
| Settlement item fees after 4.57 of credits | 84.79 |
| Settlement refund principal | 69.97 |

The settlement control total is USD 67.12. It reflects its own signed lines, including one settled example order per product, refunds, fee credits and an unallocated advertising billing line. It does not represent total ordered product sales. Three FBA units were returned. FBA fee previews show estimates per unit.

NL-01 comes to an estimated USD 451.70 (749.70 − 30 × 7.20 − 82.00); NL-02 comes to an estimated negative USD 28.32 (347.88 − 12 × 17.40 − 167.40). Fees, refunds and other expenses are outside those estimates. The missing cost for NL-03 prevents an estimate. The review lists 13 identities for 12 products because two sources disagree on the ASIN for NL-04. Duplicate sales rows for NL-09 and shorter-than-selected advertising coverage for NL-11 also withhold estimates.

To recreate the files and their independently calculated expectations, run `python3 samples/generate.py` from the repository root. The generator calculates money in integer minor units and does not import the desktop or production engine.
