# Strategy — BTC Ledger bot

## Idea in one paragraph

This bot is a **patient multi-horizon trend follower** on ETH, SOL and RAY
quoted in BTC. It stays in BTC (score 1.0, no drawdown) through chop and
only buys when an asset shows a real, multi-hour uptrend against BTC. It
sizes in once, adds once if the trend strengthens, and exits fast when the
trend breaks or a stop is hit. The score is `final BTC × (1 − worst
drawdown)`, so avoiding drawdown matters as much as catching upside: a
buy-and-hold of the practice window gains ~9% but suffers a ~10% drawdown
and scores below 1.0, while this bot scores **1.0407** on practice with a
1.92% worst drawdown.

## Signals (per asset, log closes in BTC terms)

- **Fast momentum** — log return over 16 candles (4 hours).
- **Slow momentum** — log return over 96 candles (24 hours).
- **Trend filter** — close vs a 48-candle EMA of log price.
- **Volatility filter** — rolling standard deviation of 15-minute log
  returns over 24 candles.

## Entry (flat in the asset)

Buy **35% of total holdings** when all of these hold:

- fast momentum > +2.0% and slow momentum > +0.5%,
- close above the 48-candle EMA,
- volatility < 1.2% per 15 minutes,
- equity drawdown from peak < 3%,
- at least 8 candles since this asset's last exit.

## Add-on (already holding)

Buy a further **25% of total holdings**, once per position, when fast
momentum > +2.0% and slow momentum > 0 and the position is still under 60%
of total holdings.

## Exit (holding)

Sell **100%** when any of these holds:

- fast momentum < −1.0% (trend turned),
- close below the 48-candle EMA (trend break),
- price more than 3% below the peak since entry (trailing stop),
- price more than 3% below the entry price (hard stop).

After an exit, the asset is on cooldown for 8 candles.

## Drawdown guard

Total holdings are tracked against their peak. New entries are blocked
while the equity drawdown exceeds 3% — the bot stops digging and waits for
recovery instead of averaging down into a falling market.

## Eligibility fallback

The rules require at least one filled trade to be prize-eligible. If no
trade has filled by step 240 (of 288), the bot buys **20% of total
holdings** in the relatively strongest asset (largest 24-hour momentum)
once. In the practice window this never fires (the first trade fills at
step 119). In a flat or falling final window it guarantees eligibility at
the cost of at most a small probe position; the normal exit rules still
apply to it.

## Execution model

The bot keeps a **shadow ledger** in exact integer pBTC arithmetic
(floor divisions, 0.3% fee, fills at the next candle's open), mirroring
the replay engine. A buy is only issued when the spend fits the BTC
balance less pending buys — crediting the expected proceeds of a sell that
filled at this step's opens — so the replay never rejects it for
insufficient BTC. A sell is only issued against a position the shadow
ledger actually holds. Orders are settled lazily per asset line (a pending
order fills at the next step's open, or is dropped if that asset has no
candle at the next step), exactly as the replay does.

## Why it should hold up on the final window

- **No overfitting to one move.** Parameters sit on plateaus, not peaks:
  varying the entry threshold 0.015–0.025, the fast horizon 12–24, the
  slow horizon 64–128, the trailing stop 0.02–0.06 or the buy size
  30–40% each keeps the practice score between ~1.01 and ~1.04.
- **It does not need the practice rally to repeat.** In flat or falling
  markets it mostly holds BTC, scores near 1.0, and the fallback still
  clears the one-trade bar.
- **It does not chase noise.** The 2% / 4-hour entry bar is ~6× the
  typical 15-minute volatility (0.3–0.45%), so single-candle spikes cannot
  trigger entries; the kit's single-candle momentum baseline, by contrast,
  trades 440 times and scores 0.62 on practice.
- **Deterministic.** No randomness, no clock, no network, no file reads.
  Two runs give identical decisions on every line.

## Practice-window result (grade-local, process driver)

| | score (pBTC) | final BTC | worst drawdown | trades |
|---|---|---|---|---|
| This bot | 1,040,661,279,599 | 1.061082 | 1.92% | 8 |
| Hold baseline | 1,000,000,000,000 | 1.000000 | 0.00% | 0 (ineligible) |
| Momentum baseline | 620,892,344,722 | 0.787967 | 21.20% | 440 |

Practice scores do not count toward the final places; the final window
(11–14 Dec 2026) is recorded after entries close.
