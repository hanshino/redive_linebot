# Pudding (redive_linebot)

A LINE group chatbot with game features. Players earn and spend an in-game currency across many features.

## Language

### Currency

**女神石 (Goddess Stone)**:
The single in-game currency. Players earn it from features and spend it on others.
_Avoid_: god stone, money, coin, itemId 999

**帳本 (Ledger)**:
The sole record of every 女神石 movement and of each player's 餘額. Nothing else may change how many 女神石 a player holds.
_Avoid_: wallet, inventory, bank

**分錄 (Entry)**:
One line in the 帳本: a single grant or deduction for one player, with its 種類 and the 餘額 that resulted, like a line in a bank passbook. Entries are never edited or removed.
_Avoid_: transaction, record, log, inventory row

**餘額 (Balance)**:
How many 女神石 a player holds now. It always equals the sum of that player's 分錄 and never goes below zero.
_Avoid_: amount, money, stone count

**種類 (Entry Kind)**:
The named reason for a 分錄, such as a janken stake, a race payout or an achievement reward. Every 分錄 has exactly one.
_Avoid_: note, reason, source, type

**物品 (Item)**:
Something a player owns that is not currency, such as a character. 物品 are not part of the 帳本.
_Avoid_: inventory (for currency)
