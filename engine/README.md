# Amazon analysis engine

The Community Edition worker reads supported local reports and calculates guest summaries using integer minor units. It has no server dependency.

## Runtime and protocol

Run `php -n engine/review.php` with PHP 8.3 or later (64-bit) and the `mbstring` and `fileinfo` extensions. For distribution builds that ship these as shared extensions, load the bundled extensions explicitly when starting PHP.

Send one UTF-8 JSON object to standard input, then close the pipe:

```json
{
  "marketplace": "Amazon.com",
  "currency": "USD",
  "from": "2026-12-14",
  "to": "2026-12-20",
  "files": [{"name": "sales.csv", "base64": "<standard base64 file contents>"}]
}
```

The worker returns one JSON object on standard output. `{"ok":true,"analysis":{...}}` contains the review and `{"ok":false,"error":"..."}` contains a displayable validation message. A caller should check the `ok` property, enforce a process timeout and cap captured output. The worker does not need a home directory, service credentials, a database, a network connection or writable temporary storage.

A batch accepts at most six files in UTF-8 CSV, TSV or tab-separated TXT format. Each file must be at most 1 MiB. The combined limit is 2 MiB, with at most 500 nonempty data rows and a 32 KiB bound per delimited record. Use one marketplace, one currency (USD or IDR), and a reporting period of up to 367 inclusive days. Reports that mix currencies, periods, identity grains or overlapping versions of the same source need review.

## Result interpretation

The result contains the marketplace, currency, period start and end, totals, products, findings, and a row count. Each detected source contains a filename, format identifier and row count. Amounts are decimal strings. A missing amount is `null`; a reported zero is `"0.00"` for USD or `"0"` for IDR. The worker uses file digests in memory to detect duplicate imports within a batch.

Attributed advertising sales are separate from ordered sales. Estimated product contribution subtracts recorded ad spend and ordered units times unit cost from ordered sales, before fees, refunds and other expenses. Fees and refund principal from supported settlement records are separate from that estimate. Incomplete or ambiguous product rows have no contribution figure. This is a financial review, with no accounting ledger writes.

The financial tests check summary amounts calculated separately from the worker. Use synthetic exports when adding new report fixtures.
