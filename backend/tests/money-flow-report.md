# Driver money-flow test report

Run: 2026-12-12T09:19:05.374Z
**738 correct, 0 wrong** across 19 scenarios.


## ✅ S1 Direct advances (no trip) from admin, manager and owner  (17/17 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| [admin] Balance Master: in hand − need to pay | 5700 | 5700 | ✅ |
| [admin] Balance Master: total advance given | 5700 | 5700 | ✅ |
| [admin] Balance Master: total expenses | 0 | 0 | ✅ |
| [owner] Balance Master: in hand − need to pay | 5700 | 5700 | ✅ |
| [manager] Balance Master: in hand − need to pay | 5700 | 5700 | ✅ |
| [admin] Driver Statement: surplus − deficit | 5700 | 5700 | ✅ |
| [admin] Driver Statement: total advance given | 5700 | 5700 | ✅ |
| [admin] Driver Statement: total expenses | 0 | 0 | ✅ |
| [owner] Driver Statement: surplus − deficit | 5700 | 5700 | ✅ |
| [manager] Driver Statement: surplus − deficit | 5700 | 5700 | ✅ |
| [manager] Mobile Home: driver balance | 5700 | 5700 | ✅ |
| [manager] Mobile Home: total advance given | 5700 | 5700 | ✅ |
| [owner] Mobile Home: driver balance | 5700 | 5700 | ✅ |
| [admin] Mobile Home: driver balance | 5700 | 5700 | ✅ |
| [operator] Mobile Home: driver balance | 5700 | 5700 | ✅ |
| [admin] Manager wallet: available balance | 7500 | 7500 | ✅ |
| [manager] Mobile Home: wallet balance | 7500 | 7500 | ✅ |

## ✅ S2 Trip: advance 5000, expenses 3000 → driver holds 2000  (34/34 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | -2000 | -2000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Settlement status | SETTLED | SETTLED | ✅ |
| Settlement net_balance_to_driver (− = in hand) | -2000 | -2000 | ✅ |
| [admin] Balance Master: in hand − need to pay | 2000 | 2000 | ✅ |
| [admin] Balance Master: total advance given | 5000 | 5000 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 2000 | 2000 | ✅ |
| [manager] Balance Master: in hand − need to pay | 2000 | 2000 | ✅ |
| [admin] Driver Statement: surplus − deficit | 2000 | 2000 | ✅ |
| [admin] Driver Statement: total advance given | 5000 | 5000 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 2000 | 2000 | ✅ |
| [manager] Driver Statement: surplus − deficit | 2000 | 2000 | ✅ |
| [manager] Mobile Home: driver balance | 2000 | 2000 | ✅ |
| [manager] Mobile Home: total advance given | 5000 | 5000 | ✅ |
| [owner] Mobile Home: driver balance | 2000 | 2000 | ✅ |
| [admin] Mobile Home: driver balance | 2000 | 2000 | ✅ |
| [admin] Settlements list: driver_current_balance | 2000 | 2000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 2000 | 2000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 2000 | 2000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 2000 | 2000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 2000 | 2000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 2000 | 2000 | ✅ |
| [admin] Manager wallet: available balance | 5000 | 5000 | ✅ |
| [manager] Mobile Home: wallet balance | 5000 | 5000 | ✅ |

## ✅ S3 Trip: expenses 3500 > advance 2000, manager pays 1500 cash  (37/37 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 1500 | 1500 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Settlement owed before payment | 1500 | 1500 | ✅ |
| Settlement status after full cash | SETTLED | SETTLED | ✅ |
| Slip: shortfall for this trip (balance_to_driver) is kept | 1500 | 1500 | ✅ |
| Slip: paid amount | 1500 | 1500 | ✅ |
| Slip: nothing left owed | 0 | 0 | ✅ |
| [admin] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [admin] Balance Master: total advance given | 2000 | 2000 | ✅ |
| [admin] Balance Master: total expenses | 3500 | 3500 | ✅ |
| [owner] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [manager] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [admin] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [admin] Driver Statement: total advance given | 2000 | 2000 | ✅ |
| [admin] Driver Statement: total expenses | 3500 | 3500 | ✅ |
| [owner] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [manager] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [manager] Mobile Home: driver balance | 0 | 0 | ✅ |
| [manager] Mobile Home: total advance given | 2000 | 2000 | ✅ |
| [owner] Mobile Home: driver balance | 0 | 0 | ✅ |
| [admin] Mobile Home: driver balance | 0 | 0 | ✅ |
| [admin] Settlements list: driver_current_balance | 0 | 0 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 0 | 0 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 0 | 0 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Manager wallet: available balance | 8000 | 8000 | ✅ |
| [manager] Mobile Home: wallet balance | 8000 | 8000 | ✅ |

## ✅ S4 Owed 3000, owner gives driver 5000, next trip expense 1000 → holds 1000  (36/36 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | -1000 | -1000 | ✅ |
| Trip #2 draft preview: in hand before trip | 2000 | 2000 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip 2 settlement net_balance_to_driver (− = in hand) | -1000 | -1000 | ✅ |
| [admin] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Balance Master: total advance given | 5000 | 5000 | ✅ |
| [admin] Balance Master: total expenses | 4000 | 4000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [manager] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [admin] Driver Statement: total advance given | 5000 | 5000 | ✅ |
| [admin] Driver Statement: total expenses | 4000 | 4000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [manager] Mobile Home: total advance given | 5000 | 5000 | ✅ |
| [owner] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip report: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip list: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |

## ✅ S5 Partial cash payment: owed 3000, paid 1000 → still owes 2000  (36/36 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip 1 status after partial payment | PENDING | PENDING | ✅ |
| Trip 1 remaining owed | 2000 | 2000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | 500 | 500 | ✅ |
| Trip #2 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 0 | 0 | ✅ |

## ✅ S5 Partial cash payment: owed 3000, paid 1000 → still owes 2000 (+trip 2 expense 500)  (27/27 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| [admin] Balance Master: in hand − need to pay | -2500 | -2500 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 3500 | 3500 | ✅ |
| [owner] Balance Master: in hand − need to pay | -2500 | -2500 | ✅ |
| [manager] Balance Master: in hand − need to pay | -2500 | -2500 | ✅ |
| [admin] Driver Statement: surplus − deficit | -2500 | -2500 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 3500 | 3500 | ✅ |
| [owner] Driver Statement: surplus − deficit | -2500 | -2500 | ✅ |
| [manager] Driver Statement: surplus − deficit | -2500 | -2500 | ✅ |
| [manager] Mobile Home: driver balance | -2500 | -2500 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -2500 | -2500 | ✅ |
| [admin] Mobile Home: driver balance | -2500 | -2500 | ✅ |
| [admin] Settlements list: driver_current_balance | -2500 | -2500 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -2500 | -2500 | ✅ |
| [admin] Trip report: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -2500 | -2500 | ✅ |
| [admin] Trip list: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -2500 | -2500 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -2500 | -2500 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -2500 | -2500 | ✅ |

## ✅ S6 Extra driver advance linked to a trip that already had an advance  (37/37 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | -500 | -500 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Settlement net_balance_to_driver (− = in hand) | -500 | -500 | ✅ |
| Slip: advance for this trip (trip advance + extra advance) | 3000 | 3000 | ✅ |
| [admin] Settlements row: advance for this trip | 3000 | 3000 | ✅ |
| [admin] Settlements row: advance given total | 3000 | 3000 | ✅ |
| [admin] Balance Master: in hand − need to pay | 500 | 500 | ✅ |
| [admin] Balance Master: total advance given | 3000 | 3000 | ✅ |
| [admin] Balance Master: total expenses | 2500 | 2500 | ✅ |
| [owner] Balance Master: in hand − need to pay | 500 | 500 | ✅ |
| [manager] Balance Master: in hand − need to pay | 500 | 500 | ✅ |
| [admin] Driver Statement: surplus − deficit | 500 | 500 | ✅ |
| [admin] Driver Statement: total advance given | 3000 | 3000 | ✅ |
| [admin] Driver Statement: total expenses | 2500 | 2500 | ✅ |
| [owner] Driver Statement: surplus − deficit | 500 | 500 | ✅ |
| [manager] Driver Statement: surplus − deficit | 500 | 500 | ✅ |
| [manager] Mobile Home: driver balance | 500 | 500 | ✅ |
| [manager] Mobile Home: total advance given | 3000 | 3000 | ✅ |
| [owner] Mobile Home: driver balance | 500 | 500 | ✅ |
| [admin] Mobile Home: driver balance | 500 | 500 | ✅ |
| [operator] Mobile Home: driver balance | 500 | 500 | ✅ |
| [admin] Settlements list: driver_current_balance | 500 | 500 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 500 | 500 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 500 | 500 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 500 | 500 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 500 | 500 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 500 | 500 | ✅ |
| [admin] Manager wallet: available balance | 8000 | 8000 | ✅ |
| [manager] Mobile Home: wallet balance | 8000 | 8000 | ✅ |

## ✅ S7 Draft trip discarded after its advance auto-paid an earlier trip  (34/34 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip 1 status after draft discarded | PENDING | PENDING | ✅ |
| Trip 1 still owed | 3000 | 3000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -3000 | -3000 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -3000 | -3000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -3000 | -3000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -3000 | -3000 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -3000 | -3000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -3000 | -3000 | ✅ |
| [manager] Mobile Home: driver balance | -3000 | -3000 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -3000 | -3000 | ✅ |
| [admin] Mobile Home: driver balance | -3000 | -3000 | ✅ |
| [admin] Settlements list: driver_current_balance | -3000 | -3000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -3000 | -3000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -3000 | -3000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -3000 | -3000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -3000 | -3000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -3000 | -3000 | ✅ |
| [admin] Manager wallet: available balance | 10000 | 10000 | ✅ |
| [manager] Mobile Home: wallet balance | 10000 | 10000 | ✅ |

## ✅ S8 Cash payment deleted → settlement must reopen  (32/32 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 2000 | 2000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Status after payment deleted | PENDING | PENDING | ✅ |
| Owed after payment deleted | 2000 | 2000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 2000 | 2000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 2000 | 2000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |

## ✅ S9 Owner advance deleted after it auto-settled a trip  (32/32 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Status after advance deleted | PENDING | PENDING | ✅ |
| Owed after advance deleted | 3000 | 3000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -3000 | -3000 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -3000 | -3000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -3000 | -3000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -3000 | -3000 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -3000 | -3000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -3000 | -3000 | ✅ |
| [manager] Mobile Home: driver balance | -3000 | -3000 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -3000 | -3000 | ✅ |
| [admin] Mobile Home: driver balance | -3000 | -3000 | ✅ |
| [admin] Settlements list: driver_current_balance | -3000 | -3000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -3000 | -3000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -3000 | -3000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -3000 | -3000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -3000 | -3000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -3000 | -3000 | ✅ |

## ✅ S10 Settlements generated out of date order  (37/37 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | -5000 | -5000 | ✅ |
| Trip #2 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| [admin] Balance Master: in hand − need to pay | 2000 | 2000 | ✅ |
| [admin] Balance Master: total advance given | 5000 | 5000 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 2000 | 2000 | ✅ |
| [manager] Balance Master: in hand − need to pay | 2000 | 2000 | ✅ |
| [admin] Driver Statement: surplus − deficit | 2000 | 2000 | ✅ |
| [admin] Driver Statement: total advance given | 5000 | 5000 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 2000 | 2000 | ✅ |
| [manager] Driver Statement: surplus − deficit | 2000 | 2000 | ✅ |
| [manager] Mobile Home: driver balance | 2000 | 2000 | ✅ |
| [manager] Mobile Home: total advance given | 5000 | 5000 | ✅ |
| [owner] Mobile Home: driver balance | 2000 | 2000 | ✅ |
| [admin] Mobile Home: driver balance | 2000 | 2000 | ✅ |
| [admin] Settlements list: driver_current_balance | 2000 | 2000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 2000 | 2000 | ✅ |
| [admin] Trip report: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 2000 | 2000 | ✅ |
| [admin] Trip list: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 2000 | 2000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 2000 | 2000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 2000 | 2000 | ✅ |
| [admin] Manager wallet: available balance | 5000 | 5000 | ✅ |
| [manager] Mobile Home: wallet balance | 5000 | 5000 | ✅ |

## ✅ S11 "Pay driver balance" button with 1000 when two trips owe 3000 + 2000  (36/36 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | 2000 | 2000 | ✅ |
| Trip #2 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Σ owed on pending settlements | 4000 | 4000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -4000 | -4000 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 5000 | 5000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -4000 | -4000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -4000 | -4000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -4000 | -4000 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 5000 | 5000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -4000 | -4000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -4000 | -4000 | ✅ |
| [manager] Mobile Home: driver balance | -4000 | -4000 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -4000 | -4000 | ✅ |
| [admin] Mobile Home: driver balance | -4000 | -4000 | ✅ |
| [admin] Settlements list: driver_current_balance | -4000 | -4000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -4000 | -4000 | ✅ |
| [admin] Trip report: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -4000 | -4000 | ✅ |
| [admin] Trip list: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -4000 | -4000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -4000 | -4000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -4000 | -4000 | ✅ |

## ✅ S12 Full mixed flow: owner, admin, manager advances + 3 trips by 3 roles  (43/43 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | -1000 | -1000 | ✅ |
| Trip #1 draft preview: in hand before trip | 3500 | 3500 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | 200 | 200 | ✅ |
| Trip #2 draft preview: in hand before trip | 1000 | 1000 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip #3 slip has ledger after generate | true | true | ✅ |
| Trip #3 draft expense preview = slip balance | 0 | 0 | ✅ |
| Trip #3 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #3 draft preview: advance used for prior dues | 200 | 200 | ✅ |
| [admin] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [admin] Balance Master: total advance given | 7500 | 7500 | ✅ |
| [admin] Balance Master: total expenses | 7500 | 7500 | ✅ |
| [owner] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [manager] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [admin] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [admin] Driver Statement: total advance given | 7500 | 7500 | ✅ |
| [admin] Driver Statement: total expenses | 7500 | 7500 | ✅ |
| [owner] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [manager] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [manager] Mobile Home: driver balance | 0 | 0 | ✅ |
| [manager] Mobile Home: total advance given | 7500 | 7500 | ✅ |
| [owner] Mobile Home: driver balance | 0 | 0 | ✅ |
| [admin] Mobile Home: driver balance | 0 | 0 | ✅ |
| [operator] Mobile Home: driver balance | 0 | 0 | ✅ |
| [admin] Settlements list: driver_current_balance | 0 | 0 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Trip report: rows found for every settlement | 3 | 3 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Trip list: rows found for every settlement | 3 | 3 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 0 | 0 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #3 slip breakdown adds up | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 0 | 0 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Manager wallet: available balance | 16000 | 16000 | ✅ |
| [manager] Mobile Home: wallet balance | 16000 | 16000 | ✅ |

## ✅ S13 Permissions: who may change driver money  (11/11 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 2000 | 2000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip cannot be marked SETTLED directly while driver is still owed | HTTP 400/403/409 | HTTP 403 | ✅ |
| Expense on a finalized trip cannot be edited | HTTP 400/403/409 | HTTP 403 | ✅ |
| Other owner cannot settle this owner's trip | HTTP 403/404 | HTTP 403 | ✅ |
| Expense on a finalized trip cannot be deleted by manager | HTTP 400/403/409 | HTTP 409 | ✅ |
| Invalid paid amount is rejected | HTTP 400 | HTTP 400 | ✅ |
| Admin can settle | HTTP 200 | HTTP 200 | ✅ |
| Same settlement cannot be paid twice | HTTP 400/409 | HTTP 409 | ✅ |

## ✅ S14 Everything on the same day: trip owes, owner advance, next trip clears it  (37/37 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 500 | 500 | ✅ |
| Trip #1 draft preview: in hand before trip | 1500 | 1500 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | -500 | -500 | ✅ |
| Trip #2 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 500 | 500 | ✅ |
| Trip 1 status (dues cleared by owner advance + trip 2 advance) | SETTLED | SETTLED | ✅ |
| Trip 2 settlement net_balance_to_driver (− = in hand) | -500 | -500 | ✅ |
| [admin] Balance Master: in hand − need to pay | 500 | 500 | ✅ |
| [admin] Balance Master: total advance given | 4500 | 4500 | ✅ |
| [admin] Balance Master: total expenses | 4000 | 4000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 500 | 500 | ✅ |
| [manager] Balance Master: in hand − need to pay | 500 | 500 | ✅ |
| [admin] Driver Statement: surplus − deficit | 500 | 500 | ✅ |
| [admin] Driver Statement: total advance given | 4500 | 4500 | ✅ |
| [admin] Driver Statement: total expenses | 4000 | 4000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 500 | 500 | ✅ |
| [manager] Driver Statement: surplus − deficit | 500 | 500 | ✅ |
| [manager] Mobile Home: driver balance | 500 | 500 | ✅ |
| [manager] Mobile Home: total advance given | 4500 | 4500 | ✅ |
| [owner] Mobile Home: driver balance | 500 | 500 | ✅ |
| [admin] Mobile Home: driver balance | 500 | 500 | ✅ |
| [admin] Settlements list: driver_current_balance | 500 | 500 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 500 | 500 | ✅ |
| [admin] Trip report: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 500 | 500 | ✅ |
| [admin] Trip list: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 500 | 500 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 500 | 500 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 500 | 500 | ✅ |

## ✅ S15 Operator (mobile login) funded by owner: direct advance, own trip, pays the balance  (60/60 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 700 | 700 | ✅ |
| Trip #1 draft preview: in hand before trip | 800 | 800 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Owed after trip | 700 | 700 | ✅ |
| [admin] Balance Master: in hand − need to pay | -700 | -700 | ✅ |
| [admin] Balance Master: total advance given | 1800 | 1800 | ✅ |
| [admin] Balance Master: total expenses | 2500 | 2500 | ✅ |
| [owner] Balance Master: in hand − need to pay | -700 | -700 | ✅ |
| [manager] Balance Master: in hand − need to pay | -700 | -700 | ✅ |
| [admin] Driver Statement: surplus − deficit | -700 | -700 | ✅ |
| [admin] Driver Statement: total advance given | 1800 | 1800 | ✅ |
| [admin] Driver Statement: total expenses | 2500 | 2500 | ✅ |
| [owner] Driver Statement: surplus − deficit | -700 | -700 | ✅ |
| [manager] Driver Statement: surplus − deficit | -700 | -700 | ✅ |
| [manager] Mobile Home: driver balance | -700 | -700 | ✅ |
| [manager] Mobile Home: total advance given | 1800 | 1800 | ✅ |
| [owner] Mobile Home: driver balance | -700 | -700 | ✅ |
| [admin] Mobile Home: driver balance | -700 | -700 | ✅ |
| [operator] Mobile Home: driver balance | -700 | -700 | ✅ |
| [admin] Settlements list: driver_current_balance | -700 | -700 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -700 | -700 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -700 | -700 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -700 | -700 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -700 | -700 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -700 | -700 | ✅ |
| Status after operator pays | SETTLED | SETTLED | ✅ |
| [admin] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [admin] Balance Master: total advance given | 1800 | 1800 | ✅ |
| [admin] Balance Master: total expenses | 2500 | 2500 | ✅ |
| [owner] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [manager] Balance Master: in hand − need to pay | 0 | 0 | ✅ |
| [admin] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [admin] Driver Statement: total advance given | 1800 | 1800 | ✅ |
| [admin] Driver Statement: total expenses | 2500 | 2500 | ✅ |
| [owner] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [manager] Driver Statement: surplus − deficit | 0 | 0 | ✅ |
| [manager] Mobile Home: driver balance | 0 | 0 | ✅ |
| [manager] Mobile Home: total advance given | 1800 | 1800 | ✅ |
| [owner] Mobile Home: driver balance | 0 | 0 | ✅ |
| [admin] Mobile Home: driver balance | 0 | 0 | ✅ |
| [operator] Mobile Home: driver balance | 0 | 0 | ✅ |
| [admin] Settlements list: driver_current_balance | 0 | 0 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 0 | 0 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 0 | 0 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 0 | 0 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 0 | 0 | ✅ |

## ✅ S16 Manager goes back and resubmits a draft with a smaller advance  (37/37 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | 3000 | 3000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip 1 settled by the draft advance | SETTLED | SETTLED | ✅ |
| Trip 1 reopened after resubmit | PENDING | PENDING | ✅ |
| Trip 1 still owed after resubmit | 2000 | 2000 | ✅ |
| Old draft removed | 0 | 0 | ✅ |
| New trip records ₹1000 used for old dues | 1000 | 1000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Balance Master: total advance given | 1000 | 1000 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [admin] Driver Statement: total advance given | 1000 | 1000 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [manager] Mobile Home: total advance given | 1000 | 1000 | ✅ |
| [owner] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Manager wallet: available balance | 9000 | 9000 | ✅ |
| [manager] Mobile Home: wallet balance | 9000 | 9000 | ✅ |

## ✅ S17 Expense corrected after the slip was generated  (62/62 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | -2000 | -2000 | ✅ |
| Trip #1 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Manager cannot change expense after slip | HTTP 409 | HTTP 409 | ✅ |
| Manager cannot add expense after slip | HTTP 409 | HTTP 409 | ✅ |
| Slip total expenses refreshed | 4000 | 4000 | ✅ |
| Driver now holds | -1000 | -1000 | ✅ |
| [admin] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Balance Master: total advance given | 5000 | 5000 | ✅ |
| [admin] Balance Master: total expenses | 4000 | 4000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [manager] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [admin] Driver Statement: total advance given | 5000 | 5000 | ✅ |
| [admin] Driver Statement: total expenses | 4000 | 4000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [manager] Mobile Home: total advance given | 5000 | 5000 | ✅ |
| [owner] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| Slip reopened after admin adds expense | PENDING | PENDING | ✅ |
| Owed after admin adds expense | 1000 | 1000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -1000 | -1000 | ✅ |
| [admin] Balance Master: total advance given | 5000 | 5000 | ✅ |
| [admin] Balance Master: total expenses | 6000 | 6000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -1000 | -1000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -1000 | -1000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -1000 | -1000 | ✅ |
| [admin] Driver Statement: total advance given | 5000 | 5000 | ✅ |
| [admin] Driver Statement: total expenses | 6000 | 6000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -1000 | -1000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -1000 | -1000 | ✅ |
| [manager] Mobile Home: driver balance | -1000 | -1000 | ✅ |
| [manager] Mobile Home: total advance given | 5000 | 5000 | ✅ |
| [owner] Mobile Home: driver balance | -1000 | -1000 | ✅ |
| [admin] Mobile Home: driver balance | -1000 | -1000 | ✅ |
| [admin] Settlements list: driver_current_balance | -1000 | -1000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -1000 | -1000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -1000 | -1000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -1000 | -1000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -1000 | -1000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -1000 | -1000 | ✅ |

## ✅ S18 Truck advance deleted, trip date moved, settlement deleted  (93/93 correct)

| Check | Expected | Actual | |
|---|---|---|---|
| Trip #1 slip has ledger after generate | true | true | ✅ |
| Trip #1 draft expense preview = slip balance | -1000 | -1000 | ✅ |
| Trip #1 draft preview: in hand before trip | 3000 | 3000 | ✅ |
| Trip #1 draft preview: advance used for prior dues | 0 | 0 | ✅ |
| Trip 1 covered by truck advance | SETTLED | SETTLED | ✅ |
| Trip 1 reopened after truck advance deleted | PENDING | PENDING | ✅ |
| Trip 1 owed after truck advance deleted | 2000 | 2000 | ✅ |
| [admin] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Balance Master: total advance given | 0 | 0 | ✅ |
| [admin] Balance Master: total expenses | 2000 | 2000 | ✅ |
| [owner] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [manager] Balance Master: in hand − need to pay | -2000 | -2000 | ✅ |
| [admin] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [admin] Driver Statement: total advance given | 0 | 0 | ✅ |
| [admin] Driver Statement: total expenses | 2000 | 2000 | ✅ |
| [owner] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Driver Statement: surplus − deficit | -2000 | -2000 | ✅ |
| [manager] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [manager] Mobile Home: total advance given | 0 | 0 | ✅ |
| [owner] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Mobile Home: driver balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | -2000 | -2000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | -2000 | -2000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | -2000 | -2000 | ✅ |
| Trip #2 slip has ledger after generate | true | true | ✅ |
| Trip #2 draft expense preview = slip balance | -1000 | -1000 | ✅ |
| Trip #2 draft preview: in hand before trip | 0 | 0 | ✅ |
| Trip #2 draft preview: advance used for prior dues | 2000 | 2000 | ✅ |
| Trip 1 cleared by trip 2 advance | SETTLED | SETTLED | ✅ |
| Trip 2 (now first) in hand after it | -3000 | -3000 | ✅ |
| Trip 1 (now second) in hand after it | -1000 | -1000 | ✅ |
| [admin] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Balance Master: total advance given | 4000 | 4000 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [manager] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [admin] Driver Statement: total advance given | 4000 | 4000 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [manager] Mobile Home: total advance given | 4000 | 4000 | ✅ |
| [owner] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip report: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip list: rows found for every settlement | 2 | 2 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #2 slip breakdown adds up | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Balance Master: total advance given | 4000 | 4000 | ✅ |
| [admin] Balance Master: total expenses | 3000 | 3000 | ✅ |
| [owner] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [manager] Balance Master: in hand − need to pay | 1000 | 1000 | ✅ |
| [admin] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [admin] Driver Statement: total advance given | 4000 | 4000 | ✅ |
| [admin] Driver Statement: total expenses | 3000 | 3000 | ✅ |
| [owner] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Driver Statement: surplus − deficit | 1000 | 1000 | ✅ |
| [manager] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [manager] Mobile Home: total advance given | 4000 | 4000 | ✅ |
| [owner] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Mobile Home: driver balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip report: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip report: need to pay matches settlement per trip | ok | ok | ✅ |
| [admin] Trip report: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
| [admin] Trip list: rows found for every settlement | 1 | 1 | ✅ |
| [admin] Trip list: per-trip ledger matches settlement | ok | ok | ✅ |
| [admin] Trip list: driver_current_balance | 1000 | 1000 | ✅ |
| [admin] Expense screen: balance matches ledger | ok | ok | ✅ |
| Trip #1 slip breakdown adds up | ok | ok | ✅ |
| [owner] Settlements list: driver_current_balance | 1000 | 1000 | ✅ |
| [owner] Settlements list: latest in hand − Σ need to pay | 1000 | 1000 | ✅ |
