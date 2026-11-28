# @keen/corpus

Synthetic, labelled call scripts used to build and evaluate the Keen engine.

- `data/all/`: every script, one JSON object per line.
- `data/train/`, `data/dev/`, `data/heldout/`: deterministic split. The held-out split is frozen at creation and never used for tuning.
- No real victims, no real phone numbers, UPI IDs or officials' names.
- Licensed under CC BY 4.0 (see `LICENSE`). The code in this repository is MIT.

The schema and datasheet are added with the corpus itself.
