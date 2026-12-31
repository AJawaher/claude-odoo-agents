# Lessons learned: automating Odoo 19 for documentation and video

These are the problems the agents hit while producing the examples in this repo, how each was diagnosed, and the fix that went back into the agent instructions. All of them were found in real runs against Odoo 19.0 (Community and Enterprise addons) on Windows 11 with WSL2.

## Driving the Odoo web client

| Problem | Root cause | Fix |
|---|---|---|
| Every wait took 5 s and the first video ran 2:18 instead of 1:38 | Odoo keeps a long-lived **bus (longpolling/websocket) connection** open, so Playwright's `networkidle` never fires | Wait for the specific element the next step needs. If you use `networkidle` at all, cap it at about 1 s. |
| The first click on the apps menu timed out | Odoo 17+ can land on the full-screen **home menu** (`.o_home_menu`), where the navbar toggle exists but is hidden | Click the app icon when the home menu is visible, otherwise the visible toggle |
| A second capture run showed "This order might be a duplicate" | `sale.order._fetch_duplicate_orders` flags same customer + same Customer Reference | Timestamp the reference on every run (and document the behaviour in the FAQ) |
| Overlay headings turned black on a dark card | Odoo's stylesheet overrides plain `h1`/`p` rules | `!important` on every overlay rule (or a shadow DOM) |
| `fullPage: true` captured only the visible part of the form | Odoo scrolls inside `.o_content`, not the document | Use a taller viewport or scroll and crop |
| `name=` selector missed **Create Invoice** | Button rendered without the expected attribute | Match by visible text, using Odoo's own label |
| A README brief said `sale_management` adds the Quote Builder tab | It comes from the auto-installed `sale_pdf_quote_builder`; Odoo 19 replaced "optional products" with **optional sections** | Rule: *the code is the source of truth, even over the brief*. Trace every claim to a model, view or method. |
| Report screenshots had to be taken from a PDF | No browser-renderable PDF capture | Capture `/report/html/<report>/<ids>` (`div.page`), check that `/report/pdf/...` returns 200 |

Selectors that worked first time on Odoo 19: `.o_field_widget[name="partner_id"] input`, `.o-autocomplete--dropdown-menu .dropdown-item`, `.o_field_x2many_list_row_add a`, `tr.o_selected_row [name="product_template_id"] input`, `.o_form_button_save`, `.o_form_statusbar button[name="action_confirm"]:visible`, `.o_statusbar_status .o_arrow_button_current`, `.o_switch_view.o_pivot`.

## Keeping a voice-over in sync

- **Recording starts after the page opens.** Playwright starts writing the video slightly **after** `context.newPage()` returns. The offset is negative and varies between takes (−35 to −314 ms measured). Measure it on every take as `videoDuration − (closeTime − t0)` and shift every clip by it. Checked on 25 fps frame strips: caption changes land within 0–1 frame of the voice.
- **Synthesise first, then record.** Generating and measuring every clip before recording lets each step stay on screen until its line has finished plus 0.4 s, so the next action never cuts off the voice.
- **Don't delay the first page load.** A deliberate lead-in that also delayed navigation produced about 1 s of blank white frames. Start loading the page, then wait.
- **Piper on Windows:** use absolute paths (a relative `--output_file` silently writes nothing), and write the text to stdin as UTF-8 from Node, not through PowerShell 5.1, which mangles "é".
- **Quality checks without ears:** an `ffprobe` stream check, `silencedetect` (each speech start within about 0.1 s of plan, no overlaps), and frame extraction at each line's start. A person still has to listen for pronunciation.

## Building Word documents

- **TOC:** a real TOC field plus `updateFields` in `settings.xml`. Word offers to refresh it when the file is opened, and the PDF export updates it through COM first.
- **Layout:** forced page breaks before every Heading 1, and figures 6" wide, left half-empty pages (14 pages). Capping figure height at about 4.5–5" and dropping the breaks brought it to 12.
- **Word COM from PowerShell 5.1:** `Close`/`Quit` take `[ref]` arguments and often fail with `RPC_E_DISCONNECTED` after `ExportAsFixedFormat`. Record the `WINWORD` process IDs before starting and stop only the new ones, so a Word the user has open is never killed.

## Screenshot hygiene

- Badges must never cover a label. Use several badge positions, boxes around text only for wide widgets, and boxes drawn beneath badges.
- Red marks *this module's* additions, blue marks context from Odoo or the dependencies.
- Hide UI added by auto-installed companion modules, so the images match the text.
- Crop to the region the step is about. A 1440 px wide list shrunk to 6" or to a GitHub column can't be read.

## Safety rails that proved useful

- Credentials come from environment variables only. Login happens in an unrecorded context, and the `storageState` file (a session cookie) is deleted after every run.
- Only throwaway or test databases are used, and every record created is tagged (`[TRAINING]`, `[DOC]`, `[README]`) and listed in the final report.
- Outward-facing actions are never clicked (Send by email, payments to real banks). They are described instead.
- Module source is read-only. READMEs for core or vendor modules go to a mirror folder, and nothing is committed automatically.
