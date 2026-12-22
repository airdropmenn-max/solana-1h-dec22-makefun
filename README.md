![make.fun](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f.svg)
![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/airdropmenn-max/solana-1h-dec22-makefun/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/airdropmenn-max/solana-1h-dec22-makefun/reward.svg)

# Solana 1H Dec22 — staged basket, slow exposure control

Paper-trading bot for https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f

Staged equal-ish basket entry, resting gross exposure 0.75 with slow
asymmetric adjustment (re-risk faster than de-risk) driven by basket
24h momentum and realised volatility, small inverse-volatility /
relative-strength tilts, 8-bar rebalance reviews gated by a 2.5%
per-symbol threshold to limit churn. No crash-exit.
