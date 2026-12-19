#!/usr/bin/env bash
# Proves that a night killed with kill -9 mid-edit leaves no Tirion process
# behind, and that restarting resumes the same Omega run without redoing
# finished steps.
set -euo pipefail

bun test tests/integration/sigkill.test.ts

echo "plug test: passed"
