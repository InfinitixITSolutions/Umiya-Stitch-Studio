# One-sheet Excel for the shop

Date: 2026-12-29. Layout approved from a sample workbook. Replaces the workbook described in "PR 3: Excel download" of
`2026-12-22-shop-requests-design.md`.

## Why

The owner downloads the shop's data from Settings and cannot use it. The file has 12 sheets, one per database table, with
raw column names, id codes and money in paise. Reading one order means matching ids across five sheets, and what a customer
still owes is not there at all.

## Goal

One sheet, one row per order, that the owner reads like the slip book, with everything about the order on its row,
measurements included. All of it correct to the paisa and the quarter inch.

**Not goals:** a file to restore from (the JSON backup is that), a printable report (16 columns are small on A4; the app
prints slips), importing the file back.

**It has failed if** it says something different from the order page about the same order, or if a problem with the sheet
costs the shop its backup.

## Where it is used

- Settings → Download Excel (`GET /api/export`), file name `umiya-data-<date>.xlsx` as before.
- The weekly Drive backup, file name `umiya-backup-<date>.xlsx` as before. The `.json` beside it is unchanged: every table, for a restore.

## The sheet

One worksheet named `Orders`.

- Row 1: `<shop name>: all orders`. Row 2: `Downloaded 29 Dec 2026 · Newest slip first · + means loose`, and the totals of
  Balance due and Refund due. The totals add up only the rows a filter leaves showing.
- Row 3: headings, with a filter on every column. Rows 1 to 3 and the first two columns stay in view while scrolling.
- Then orders, newest slip first, then customer rows (below), by customer number.

| Column | Holds |
| --- | --- |
| Slip no. | The slip number. Gaps are normal: a deleted order's number is not used again. |
| Customer | Each person on the order once, `Name (#customer number)`, one per line; `, removed` inside the brackets for a removed one |
| Mobile, Other mobile | The order's account. Numbers, not text, so typing ten digits finds them. |
| Booked on, Delivery | Real dates, `28 Dec 2026` |
| Status | Booked, Ready, Delivered, Cancelled, or a customer row's status |
| Items | One line per item: `Shirt × 2 @ ₹600 = ₹1,200`, `Pant × 1 = ₹700`, `Kurta × 1, price not set`. With several people on the order the person comes first: `Father B, Shirt × 1`. `given 24 Dec 2026` under a piece that was handed over. Then `Discount −₹200` or `Extra ₹750`. |
| Total ₹, Paid ₹ | Rupees. Total says `Not priced` while it is zero. |
| Balance due ₹, Refund due ₹ | Whichever applies, else blank. Two columns, so a refund never lowers what there is to collect. |
| Payments | One line each, oldest first: `28 Dec 2026: ₹500 Cash (Advance)` |
| Measurements | One block per item: `Shirt: Length 28.25 \| Shoulder 18 \| Stomach 38.25+` |
| Tailor | The name kept on the order, listed or typed once |
| Notes | The order's note, then `Shirt: <item note>`, then `Customer: <note>` |

Details that are easy to get wrong:

- **Money** is exact. Paise show whenever there are any (`850.50`), in Indian grouping (`1,25,000`).
- **Measurements** use the app's own wording (`displayValue`): quarters as `.25`, `.5`, `.75`, loose as `+`. Fields are
  separated by ` | `, because a dot beside a decimal is easy to misread. Lines break only between fields, never between a
  label and its number.
- Labels and garment names on an order are the ones frozen on it when it was saved.

### Customer rows

Rows with no slip number, so measurements that no order shows are not lost:

- `No order yet`: a person who is on no order. All their current measurements, if any.
- `Latest measurements`: a person who has orders, but whose current measurements for a garment are not what the sheet shows
  on their newest slip with that garment measured. Only those garments.

## The five rules

They come from the states the app keeps without naming them.

1. **One reading.** Everything on the sheet comes from one SQL statement, so it is one moment in the database. Read table by
   table, a payment saved midway would make a row disagree with itself.
2. **The backup does not depend on the sheet.** The weekly job uploads the JSON first, then makes and uploads the sheet. If
   the sheet fails, the backup still counts as made, and the run is recorded with `The Excel was not saved: <reason>`.
   Settings stays green, and says under it that the data is safe but the Excel was not saved.
3. **Latest measurements are compared by value** with the newest slip that has that garment measured for that person. Whether
   a set is linked to an order does not answer it: editing an older slip makes its measurements the current ones.
4. **A one-total order has no item prices, discount or extra.** The database ignores them on such an order, so the sheet
   does not print them.
5. **Money on a cancelled order is said, not guessed.** Balance and Refund due stay blank, as in the app, and Notes says
   `₹500 was paid on this cancelled order`. The app does not know whether it was given back.

Also: an order with no price has no balance, even with an advance paid. The app's Home and Orders lists call it "Paid" or
"Refund due"; that is a bug, fixed separately on the `fix-unpriced-badge` branch, so that the app and the sheet agree.

## Approaches

- **One row per order, details in cells (chosen).** Reads like the slip book and the money columns add up. Cells hold several lines.
- **One row per garment.** Measurements fit better, but an order spreads over rows and its total repeats or goes missing. Rejected: finding who owes money matters more.
- **One friendly sheet per subject.** Less work, still several sheets, which is the complaint.

For the data: one SQL statement returning JSON (chosen, rule 1), or a read-only transaction around several queries (the
`DB` type has no transactions; adding them for this is more change than it is worth), or reusing the rows the JSON backup
reads (table by table, so rule 1 fails).

## Left out of the sheet

Deleted payments, measurement sets that were replaced, the shop's settings, garments and tailor list. All are in the JSON backup.

## Limits

- An Excel cell holds 32,767 letters and a file that goes over does not open. Longer text is cut at 32,000 and ends `… (see the app)`.
- An Excel row is at most 409 points high. A very long order shows the rest when the row's cell is opened.

## Testing

- Unit: what each row says, the workbook read back from its bytes, the order of the backup job.
- Database: the statement against real orders, compared with `getOrder`.
- Every behaviour starts with a failing test.
