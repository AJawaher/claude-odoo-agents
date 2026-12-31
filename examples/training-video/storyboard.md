# Storyboard - Sales (Odoo 19.0 Community)

Audience: sales staff. Language: English. Resolution: 1280x720.

## Lesson 01 - Create and confirm a quotation

**Learning goal:** After this video you can create a quotation for an existing customer, add products, and confirm it into a Sales Order.

**Prerequisites / data:** Demo data. Existing demo customer (company record, e.g. "Deco Addict"), demo products (e.g. "Desk Combination", "Large Cabinet"). No setup step needed. The quotation gets the customer reference `[TRAINING] Lesson 01 voice <UTC timestamp>` (unique per run, which avoids Odoo's duplicate-order banner) so it can be found and cleaned up later.

**Steps**

| # | Action | Menu path / location | Caption |
|---|---|---|---|
| 0 | Title card | - | "Sales: create and confirm a quotation" / goal |
| 1 | Open the apps menu and click Sales | Home menu › Sales | "Open the Sales app from the main menu." |
| 2 | Show the Quotations list | Sales › Orders › Quotations | "This is the list of your quotations." |
| 3 | Click New | Quotations › New | "Click New to start a quotation." |
| 4 | Choose the customer | Customer field | "Choose the customer. Type a few letters and pick it from the list." |
| 5 | Add first product, set quantity | Order Lines › Add a product | "Add a product to the order lines." / "Set the quantity." |
| 6 | Add second product, set quantity | Order Lines › Add a product | "Add a second product the same way." |
| 7 | Fill the customer reference | Other Info tab › Customer Reference | "In Other Info, you can note the customer's reference." |
| 8 | Save | Save icon (cloud) | "Save the quotation." |
| 9 | Confirm | Confirm button | "When the customer agrees, click Confirm. (Do not use Send by email in this lesson.)" |
| 10 | Show the result | Status bar | "The quotation is now a Sales Order." |
| 11 | End card | - | Summary |

**Expected end state:** A new record S000xx in state "Sales Order", customer = demo customer, 2 order lines, customer reference "[TRAINING] Lesson 01". No email sent.

**Narration (English voice-over, voice `en_US-lessac-medium`)**

One line per beat. The lesson script calls each beat by its id, in this order; the next beat never starts before the previous line has finished. `lib/narration.js` reads these lines from this file, so edit them here only. Order numbers are deliberately not spoken, because they change on every run.

- `intro` say: "In this video, you will learn how to create a quotation for a customer, add products, and confirm it as a sales order."
- `open-sales` say: "First, open the Sales app from the main menu."
- `list` say: "Here you see all your quotations and sales orders."
- `new` say: "Click New to start a new quotation."
- `customer` say: "Now choose the customer. Type the first few letters of the name, then pick the right customer from the list."
- `customer-filled` say: "Odoo fills in the customer's address and payment terms for you."
- `line1` say: "Next, add the products. Click Add a product, search for the product, and set the quantity."
- `price` say: "The unit price and the amount are filled in automatically."
- `line2` say: "Add a second product in the same way."
- `qty2` say: "Then type the quantity the customer wants."
- `total` say: "The total of the quotation is always kept up to date."
- `reference` say: "In the Other Info tab, you can write down the customer's own reference, for example their purchase order number."
- `save` say: "Now save the quotation with the cloud icon. Odoo gives it its own number."
- `confirm` say: "When the customer agrees, click Confirm."
- `done` say: "That's it. Your quotation is now a confirmed sales order."
- `outro` say: "To recap: open Sales, click New, choose the customer, add your products, save, and confirm."
