# Download and prepare Amazon reports

Start with **Sales and Traffic by Child Item**. Add a Sponsored Products advertised product report and a unit-cost file when you want a product contribution estimate. Settlement details, returns and fee previews add supporting figures. Keep each original download and record the date range displayed when you generated it.

## Download from Amazon

1. In Seller Central, open **Business Reports**. Under the ASIN reports, select **Detail Page Sales and Traffic by Child Item**, choose the period and download the CSV. Choose the report with child ASINs, and include SKU when the export offers it. [Amazon Business Reports guide](https://sell.amazon.com/blog/amazon-business-reports)
2. In the Amazon Ads console, open **Measurement and Reporting → Reporting**. Select the seller account, marketplace, and Sponsored Products report type. Use the advertised product report for SKU-level ad spend. Keep original account-currency amounts and include spend and seller-attributed sales. Amazon announced retirement of the older Sponsored Ads reporting area by December 31, 2026. In Unified Reporting, compare the downloaded headers with the compatibility table before importing a new template or layout. [Amazon Ads reporting update](https://advertising.amazon.com/resources/whats-new/streamline-campaign-analysis-with-unified-reporting) · [Advertised product report](https://advertising.amazon.com/help/GYNVHW8R4QPYUS9H)
3. In Seller Central, open **Finance Report** in the new layout or **Payments → All Statements** in the legacy layout. Locate the settlement and choose **Download Flat File V2**. Keep the summary line. If settlement dates fall outside your sales period, review the settlement in its own batch. [Download payment reports](https://sellercentral.amazon.com/help/hub/reference/external/791) · [V2 settlement field reference](https://developer-docs.amazon/sp-api/docs/report-type-values-settlement)
4. In Seller Central, open **Fulfillment Reports**. Find **FBA Customer Returns** in the customer concessions section and **Fee Preview** in the payments section. Request the reports and choose the available text downloads. Fee Preview reflects estimated fees for active offers. [Seller Central fulfillment reports](https://sellercentral.amazon.com/gp/help/external/201074420) · [FBA report field reference](https://developer-docs.amazon/sp-api/docs/report-type-values-fba)
5. For your unit costs, create a CSV with the header `SKU,ASIN,Unit Cost,Currency`. Enter one row per SKU and ASIN combination for the selected period. Use a positive or zero cost only when you have confirmed that figure. Leave unknown products off the file so the app can flag them. Use your own cost source and check that the SKU matches the Amazon export.

Amazon may show different menus depending on region, account permissions and console version. Sign in to Amazon in your browser to request downloads. Once the files are on your device, the desktop app can process them offline.

## Compatible inputs

| Report | Fields used for detection | What the review shows |
| --- | --- | --- |
| Sales and Traffic by Child Item | `(Child) ASIN` or `Child ASIN`, `Units Ordered`, `Ordered Product Sales`. Include `SKU` for a reliable product-cost match. | Ordered sales and units by child listing. |
| Sponsored Products advertised product | `Advertised SKU`, `Advertised ASIN`, `Campaign Name`, `Ad Group Name`, `Spend` | Product ad spend and attributed sales when supplied. |
| Sponsored Products campaign | `Campaign Name`, `Budget`, `Impressions`, `Clicks`, `Spend` | Report-level ad spend. |
| Sponsored Products placement | `Campaign Name`, `Placement`, `Impressions`, `Clicks`, `Spend` | Report-level ad spend. |
| Sponsored Products targeting | `Campaign Name`, `Ad Group Name`, `Targeting`, `Match Type`, `Spend` | Report-level ad spend. |
| V2 flat file settlement | `settlement-id`, `currency`, `transaction-type`, `amount-type`, `amount-description`, `amount`, `posted-date` | Settlement item fees, refund principal and findings. |
| FBA Customer Returns | `return-date`, `order-id`, `sku`, `asin`, `quantity`, `status` | Units physically returned. |
| FBA Fee Preview | `sku`, `asin`, `currency`, `estimated-fee-total`, `amazon-store` | Estimated per-unit fees. |
| Seller unit costs | `SKU`, `ASIN`, `Unit Cost`, `Currency` | User-supplied unit costs for the contribution estimate. |

When several advertising report types are imported, the dashboard uses one for its ad totals to avoid adding overlapping figures. It uses advertised product first, then campaign, targeting and placement. Product rows use matching data from advertised product exports.

Ad reports can use `Cost` or `Total Cost` for spend and `Sales` or `7 Day Total Sales` for attributed sales. A header explicitly marked `($)` requires USD. Use original export fields and check for renamed or currency-converted columns in new templates. Recent clicks can receive attributed sales later in the standard seven-day seller attribution window. [Amazon Ads campaign report metrics](https://advertising.amazon.com/help/G4KJE82E7LDKAHZX)

Choose comma-delimited CSV or tab-delimited TSV/TXT in UTF-8 with English headers. Upload up to six files, 1 MiB per file, 2 MiB total and 500 data records per batch. Use one seller, one marketplace, one currency and one reporting period for a batch. USD uses cents and IDR uses whole rupiah. Review each single report type separately if you have multiple exports with potentially overlapping dates.

Use the original report currency. If your Ads console supplies only a spreadsheet, keep the original and export its matching report sheet as UTF-8 CSV. Check that the first row matches this table.
