# Car park

A small car park registers the cars that enter and leave. Times are whole minutes since the day began and arrive in every call that needs one. A plate is any text and is given by the caller.

- **R1** A plate that is already inside cannot enter again (`ALREADY_INSIDE`).
- **R2** The car park has two places. A car cannot enter while both are taken (`FULL`); a place is free again when its car leaves.
- **R3** Only a plate that is inside can leave (`NOT_INSIDE`).
- **R4** Leaving returns the fee: 5 for each hour started. A stay of exactly 60 minutes is one hour.
