# BES Amazon Community Edition maintenance

The desktop app imports supported Amazon reports, calculates an offline guest summary and exports the totals as CSV. Use the bundled synthetic examples to exercise the same workflow as a local file import.

Run `npm ci`, `npm test` and `python3 distribution/check-source.py` before preparing a release. Use [developer setup](docs/development.md) for the PHP runtime and [packaging](packaging/README.md) for platform checks. The build verifies the exact application and bundled runtime file lists.
