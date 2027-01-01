# Financial verification

Run with PHP 8.3 or newer (64-bit, with the extensions listed in the engine documentation) and Node.js.

```sh
node --test tests/financial/review.test.mjs
```

Set `BES_TEST_PHP` to the PHP executable when it is outside your PATH. Thirteen tests run without a website checkout or network access. No production systems, accounts, or files are needed.

The six-file example combines 95 USD source records, with expected ordered sales of 4,911.04, advertising spend of 770.50, separate seven-day attributed sales of 1,771.92, net settlement item fees of 84.79, and refund principal of 69.97. An independent Python generator calculates expected values from the synthetic inputs in integer minor units. The tests verify exact decimal equality, positive and negative estimates, ambiguous identity and duplicate warnings, missing unit costs, coverage requirements, fee versus refund boundaries, and the distinct attribution measure. Separate cases verify whole IDR amounts, value preservation beyond the JavaScript safe integer range, malformed input, and workload limits.

The worker output is tested against an explicit guest-only field list. The tests reject row-level records, raw report contents, source hashes and general analysis metadata at that interface. The CSV check verifies exact aggregate amounts and confirms that product identities, input filenames and transaction IDs stay outside the export.
