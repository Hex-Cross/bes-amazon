# Your first Amazon review

The app helps you compare sales, ad spend, fees and refunds from supported exports. Start with the synthetic sample to learn how the summary, product estimates and findings fit together.

## Open the sample

1. Choose **Try sample review** in the analyzer.
2. Compare ordered sales with ad-attributed sales. These are separate measures. Adding them would overstate ordered sales.
3. Review the product estimates and check findings for missing costs or incomplete report periods.
4. Choose **Export summary CSV** and select a destination. The CSV contains review totals and counts. Keep the original files if you need to check details later.

[Animated walkthrough](media/guest-quick-start.gif) · [Sample financial overview](media/guest-overview.png)

## Review your files

1. Download the supported reports for one seller, marketplace, currency and reporting period. [Download instructions and supported formats](amazon-exports.md)
2. Enter the marketplace, report currency and the first and last dates of the review. Both dates are included. For undated exports, use the dates you selected on Amazon.
3. Select your CSV, TSV or tab-separated TXT files and run the review. Look at the detected report types to confirm that you selected the intended files.
4. Check ordered sales, attributed sales, ad spend, item fees and refunds separately.
5. Review product estimates and findings. Unavailable figures need more input or review. [Calculation guide](calculations.md)
6. Export the summary if you want to keep the figures after closing the app.

[Import screen](media/guest-import.png) · [Sample product estimates](media/guest-products.png)

## Troubleshooting

| What you see | What to check |
| --- | --- |
| A file is unsupported | Compare its English column headings with the [supported formats](amazon-exports.md). |
| A date falls outside the review period | Use files for the selected period. If settlement posting dates extend beyond the sales period, review that settlement separately. |
| A currency or seller does not match | Check the exporting account and separate the files by seller, marketplace and currency. |
| A product estimate is unavailable | Check the SKU and ASIN, your unit costs and the reporting period. |
| Settlement amounts need review | Use the original Flat File V2, including the summary line. Compare reported fees and refunds with your settlement. |
| A file is over the limit | Download a narrower period or fewer products while keeping the batch within a consistent date range. |
| The summary will not save | Choose a writable folder and close any existing copy of the CSV. |

## Frequently asked questions

**Can I use the app offline?** Yes. Download the reports from Amazon first, then open the downloaded files on your computer.

**Does the app need Amazon credentials?** No. It uses the report files you select.

**Does estimated contribution show net profit?** It uses ordered sales, unit costs and matching ad spend. Settlement fees, refunds and other expenses remain outside the estimate.

**Will I see this review when I restart?** Keep the originals and export the summary if you want a copy. You can import the files again to start a new review.

**Where can I report a problem?** Share the app version, operating system and reproduction steps with a synthetic file. Report security concerns through the private channel in [SECURITY.md](../SECURITY.md).
