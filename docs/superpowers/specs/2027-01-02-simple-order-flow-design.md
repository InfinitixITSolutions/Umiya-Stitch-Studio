# Simple order flow: one measurement page, then quantity and payment

Date: 2027-01-02. Status: waiting for review.

## Goal

The owner finds today's order form complicated: he picks garments first, then measures each one on its own card. In his paper book (slip 1744) every measurement is on one page, and what a shirt and a kurta share is written once. He wants the app to work the same way.

Today's flow stays in the product for other shops. A setting picks between the two.

Success means:

- He books an order on two pages: measurements, then quantity and payment.
- A chest or shoulder measurement is typed once, even when a shirt and a kurta are both ordered.
- No current feature is lost, and nothing changes for a shop that leaves the setting alone.

## What was agreed

- **Order flow** in Settings: **Detailed** (today's three steps, the default) or **Simple** (two pages).
- Page 1 has measurements only. Page 2 has quantity, payment and everything else, the tailor included.
- Quantities start at 0. A filled measurement does not mean the garment is ordered.
- The whole measurement sheet is saved with the order and printed once on the slip.
- An order is edited in the flow it was made in, whatever the setting is now.

## Not included

- Gujarati labels. Field labels are free text in Settings, so the shop can already type them in Gujarati.
- Changes to the Detailed flow, or to measuring from the customer page.
- Copying a shared value into other garments' saved measurements (see "Shared measurements").
- Converting a saved order from one flow to the other.

## Page 1: Measurements

- **Blocks follow Settings.** A garment with two or more fields gets its own block (Pant and Shirt in the starting data). Garments with exactly one field sit together in one compact "Other garments" block, one box each, labelled with the garment name (and the field label when it is not "Length"). Garments with no fields are left out. Order is the shop's garment order.
- **All blocks are open.** There are no cards to expand.
- **Starting values** are the person's current measurements, as today. Any box can stay blank.
- **Typing** uses the same inputs and shop notation as today (39.5, 19.5+). Next on the keypad moves through the whole page, across blocks.
- **Several family members:** name chips at the top switch the sheet, one sheet per person. With one person there are no chips.
- **Next** checks the numbers. One that cannot be read shows today's message and takes the focus, switching to that person's sheet if needed. An empty sheet is allowed.

### Shared measurements

The app does not need to know which garments share what. Shoulder, chest and the rest are typed in the Shirt block, a kurta adds only its length, and the karigar reads both from one printed sheet, as on paper.

This depends on the garment list: if Kurta also has its own Chest field in Settings, Kurta gets a full block and Chest appears twice. **Before switching the shop to Simple, check that Kurta, Koti, Blazer and the others have only Length**, and add Sherwani if it is missing. Archiving an extra field also hides it in the Detailed flow; saved values are kept.

## Page 2: Quantity and payment

From top to bottom:

1. **Quantity.** Every garment in use, with `− 0 +`. With several family members, name chips pick whose quantities are shown, and lines already added for others stay listed with their name.
   - At 1 or more, the row opens its rate (when the shop prices each item) and its note.
   - Back to 0 takes the line off the order, with its rate and note.
   - "Other" adds a named line, such as an alteration, as today.
2. **Dates and payment.** Today's last step, unchanged: booking and delivery dates, tailor, discount or extra, one total (when the shop prices that way), advance and its method, notes.
3. **Save order.** With every quantity at 0 and no "Other" line, saving stops with today's "no items" message at the quantity list.

The step header shows two steps: "1 Measurements" and "2 Quantity & payment".

When editing, a garment that was archived after the order was booked still shows its row, so the line is not lost.

## Drafts

- The draft kept on the phone records which flow it was typed in. Drafts saved before this change count as Detailed.
- If the setting changed in between, the draft opens on the first page of the current flow with its items, measurements and payment details kept. Both flows store these the same way.
- A draft with only measurements typed now counts as worth keeping. Today a draft without items, notes, dates or amounts is thrown away, which would lose page 1.

## Data

One new migration. It only adds columns and replaces functions; no saved row is rewritten.

- `shop_settings.order_flow text not null default 'detailed' check (order_flow in ('detailed', 'simple'))`
- `orders.measurement_sheet jsonb`, null by default. **Null means a Detailed order; anything else, an empty list included, means a Simple one.** Shape:

```json
[
  {
    "person_id": "…",
    "garments": [
      { "garment_type_id": "…", "garment": "Shirt", "fields": [{ "id": "…", "label": "Chest", "type": "number", "value": { "v": 33.5, "loose": false } }] }
    ]
  }
]
```

Each garment entry has the shape `private.item_snapshot` already makes, plus its id, so labels and values are frozen at booking time as they are on items.

**Whose sheet is saved:** everyone with a line on the order, and anyone whose measurements were changed on page 1. Garments without values are left out.

**Items** keep their own garment's frozen values as today (a kurta keeps its length), so the order page and delivery tracking need no special case.

### Save functions

- `create_order` and `update_order` get a last argument, `p_sheet jsonb default null`.
  - In `create_order`, null books a Detailed order.
  - In `update_order`, null leaves the saved sheet as it is. The version of the app that is live while the migration runs therefore keeps working.
- The sheet is checked like items are: each person belongs to the account, each garment exists, and each field belongs to its garment with a well-formed value. It uses the existing error codes.
- Only garments whose measurements were changed on page 1 become the person's current measurements (the form marks each garment `changed`), through the existing `save_order_measurements`. This includes garments that were measured but not ordered. The rest of the sheet is kept on the order only: it may be older than what was measured since on another phone.
- On an edit, a garment must also differ from the order's saved sheet. Opening and saving an old order must not replace newer measurements.
- As today, clearing every box of a garment does not erase the customer's current measurements.

Deleting an order removes its sheet with it; the customer's measurements stay.

## Order page and slip

- **Order page:** a Simple order gets one "Measurements" section with the full sheet per person, in place of the measurements under each piece. The pieces keep quantity, rate, note and delivery.
- **Measurements print:** for each person with a garment on the order, first what is ordered ("Shirt ×2, Kurta ×1") with item notes, then the sheet once: full blocks, then the single lengths together. It prints every filled garment, ordered or not, because a kurta needs the Shirt block.
- **Bill:** unchanged. With "Include measurements" on, the sheet prints once under the items instead of a line under each.
- This holds for A5 and for both thermal rolls with their text sizes. The Measurements tab shows when the sheet has any value to print.
- Detailed orders look and print exactly as they do now.

## Settings

An "Order flow" choice between Detailed and Simple, next to the pricing switch, built like the slip paper picker. Hint: "Simple: all measurements on one page, then quantity and payment. Saved orders stay as they are."

## Backup

The JSON backup must include the new columns, and a restore must bring them back. The Excel keeps its layout: a person's current measurements, which include everything measured on a sheet, are already in it.

## Code shape

- `OrderForm` keeps the draft, autosave, errors and saving for both flows. The flow decides which steps it shows.
- New components: a measurement sheet step, and a quantity list that sits above the existing `PaymentStep`.
- The rate, note and quantity inputs in `items-step.tsx` are shared with the quantity list, not copied.
- Grouping garments into full blocks and single lengths is one function, used by the form, the order page and the slip.

## Going live

1. Run the migration on the live database, then merge. The setting stays Detailed, so the shop sees no change.
2. Check the garment list in Settings, as described above.
3. Switch the shop to Simple and book one test order with the owner.

Switching back to Detailed is safe at any time. Simple orders stay readable, printable and editable.

## Testing

Each behaviour starts with a failing test.

- **Unit:** grouping of garments; drafts moving between flows; a measurements-only draft being kept; which people and garments go on the sheet.
- **Component:** both pages, with one and several people; quantity from 0 to 1 and back; both pricing modes; an unreadable number on another person's sheet; the setting with a failed save; A5 and roll slips. Existing Detailed tests must pass unchanged.
- **Database:** sheet saved and frozen; measured but not ordered garments become current; an edit that changes nothing leaves newer measurements alone; `p_sheet` left out keeps the sheet; a person from another account, an unknown field and a bad value are refused; a repeated save returns the same order.
- **Browser:** switch to Simple, book a kurta without a shirt, and see the chest on the order page and in the print; edit it after switching back to Detailed.
