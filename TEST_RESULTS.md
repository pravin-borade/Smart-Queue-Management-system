# Validation results

Verified locally against a real PostgreSQL server started in the development environment.

| Check | Result |
| --- | --- |
| Prisma client generation and initial migration | Passed |
| JWT signature, role authorization, invalid cookie, cross-origin write checks | Passed |
| bcrypt login and operator creation | Passed |
| Concurrent independent issuance and cross-counter recovery | Passed |
| Two different operators competing to call one token | Passed (one success, one conflict) |
| FIFO call, complete, no-show, data anonymization | Passed |
| Dynamic counter creation, rename, disable guard | Passed |
| Staff edit/delete session revocation and logout | Passed |
| Socket.IO WebSocket change notification | Passed |
| Analytics calculation and Swagger/health endpoints | Passed |
| Chromium browser workflow (customer, admin, operator, TV display, history, counter creation/rename) | Passed |

Automated API integration output: 5 tests including the parent suite, 5 passed, 0 failed.
Testing used temporary, disposable databases. No actual cloud deployment or live Firebase data transfer was performed. External translation and font requests were blocked during the browser smoke test. This has not been load-tested at production scale.
