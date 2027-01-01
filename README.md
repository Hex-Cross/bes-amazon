![BES Amazon Community Edition, built by DAZ Solution](docs/media/bes-amazon-banner.png)

# BES Amazon Community Edition

An offline desktop analyzer for supported Amazon Seller Central and Amazon Ads exports. Compare ordered sales, advertising, settlement fees and refunds, inspect estimated product contribution, and export a summary CSV. No account or API key is required.

[Downloads](https://github.com/Hex-Cross/bes-amazon/releases) · [Installation](docs/install.md) · [Run from source](docs/development.md) · [BES Amazon on the web](https://bes.dazsolution.com/amazon)

![Community Edition overview with synthetic Amazon reports](docs/media/guest-overview.png)

[Watch the sample review](docs/media/guest-quick-start.gif).

## Try a review

1. Open the app and choose **Try sample review**.
2. Check the financial summary, product estimates, detected report types and findings.
3. Select **Export summary CSV** to keep the totals.
4. For your own review, open **Import Reports** and choose supported UTF-8 CSV, TSV or tab-separated TXT reports for one seller, marketplace, currency and reporting period. The app supports USD and IDR.

Estimated contribution excludes settlement fees, refunds and other business expenses. Review missing or uncertain values before using the figures. [Calculation guide](docs/calculations.md) · [First review tutorial](docs/user-guide.md)

## Amazon seller reporting tutorials

- [Review Amazon PPC exports](docs/discovery/amazon-ppc-reports.md)
- [Review settlement fees and refunds](docs/discovery/amazon-settlement-fees-refunds.md)
- [Estimate SKU contribution with your unit costs](docs/discovery/amazon-sku-contribution.md)
- [Download supported report formats](docs/amazon-exports.md)

## Privacy

Files are processed on your device. The app keeps the current review in memory and writes a summary CSV only when you choose where to save it. [Local data and privacy](docs/privacy.md)

## Verification and maintenance

The financial tests check synthetic exports against expected figures, cover duplicate reports and mismatched periods, and verify the summary CSV. The build also checks the application and runtime file lists. [Test and build instructions](docs/development.md) · [Desktop architecture](docs/architecture.md) · [Changelog](CHANGELOG.md)

## Contributing and support

Synthetic fixtures, documentation corrections and accessibility fixes are welcome. See the [contribution guide](CONTRIBUTING.md), [developer setup](docs/development.md) and [security reporting process](SECURITY.md).

For product support, use [GitHub Issues](https://github.com/Hex-Cross/bes-amazon/issues) or [contact DAZ Solution](https://dazsolution.com).

BES Amazon Community Edition is unaffiliated with Amazon. Amazon, Amazon Ads and Amazon Seller Central are names used to identify compatible reports and services.

## License

Apache-2.0. Built by Paul Gunawan and DAZ Solution. [License](LICENSE) · [Notice](NOTICE)
