# Claude Code agents for Odoo: development, QA, documentation and training

Ten AI agents for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) that cover the Odoo project lifecycle: **port** modules to new versions, **review** code, **write tests**, run **UAT** in a real browser, **translate**, write **release notes**, **migrate client data**, and produce **end-user material** (narrated training videos, Word user guides, GitHub READMEs). Each agent works on copies and throwaway databases, verifies its own output against the code and a running Odoo, and reports exactly what it did.

![Narrated training video produced by the agent: choosing a customer and adding products in Odoo 19](docs/media/training-video-demo.gif)

*An excerpt from [`examples/training-video`](examples/training-video/). Captions, click highlights and a visible cursor are added automatically, and the [full MP4](examples/training-video/videos/01-create-confirm-quotation.mp4) has an offline AI voice-over synced to within one frame.*

## The agents

### Development and delivery

| Agent | You ask for… | You get | Field-tested on (Odoo 19) |
|---|---|---|---|
| [**odoo-module-porter**](.claude/agents/odoo-module-porter.md) | "Port this module from 15.0 to 19.0" | A ported **copy**, a porting plan, version-by-version changes verified against the target source, install + functional checks + UI smoke test in a throwaway database, and a report with the decisions left to you | A 15.0 stock/sales/MRP module: clean install, 21/21 functional checks, 19/19 UI checks; found **2 runtime crashes** and **3 undeclared dependencies** a clean install didn't reveal |
| [**odoo-code-reviewer**](.claude/agents/odoo-code-reviewer.md) | "Review my module / this merge request" | `REVIEW.md`: Odoo-specific findings (ACLs, record rules, `sudo()`, SQL, compute deps, N+1, multi-company, view inheritance, accounting rules), each with a failure scenario, evidence and a fix. Read-only | A withholding-tax localisation module: 1 high, 3 medium, 7 low, incl. legal certificates printable for unbooked withholdings |
| [**odoo-test-writer**](.claude/agents/odoo-test-writer.md) | "Write tests for this module" | A ready-to-merge `tests/` folder (TransactionCase, `Form`, access rights, localisation setup), run until green, **mutation checks** to prove the tests bite, and real bugs kept visible as `known_bug` tests | A stamp-tax module: 46 tests green, 6/6 mutations caught, **3 real bugs** found (incl. a refund overcharge) |
| [**odoo-uat-tester**](.claude/agents/odoo-uat-tester.md) | "Run these UAT scenarios" (plain text, Markdown or Excel) | Playwright runs with screenshot evidence, UI **and** database checks, honest classification (passed / failed / blocked / needs clarification), HTML report, JSON and JUnit | [`examples/uat-tester`](examples/uat-tester/): 5 sales/stock scenarios; caught a deliberately wrong expected value and flagged an untestable one |
| [**odoo-translator**](.claude/agents/odoo-translator.md) | "Translate this module into French and Arabic" | Merged, validated `.po` files + regenerated `.pot`, core Odoo wording reused, placeholders checked, loaded in Odoo and screenshotted (incl. **right-to-left**), and a review table of legal terms | A withholding-tax module: 74/74 terms in fr and ar, fixed an invalid `.po`, found RTL layout bugs |
| [**odoo-release-notes**](.claude/agents/odoo-release-notes.md) | "Release notes from v1.4 to v1.5" | Client-facing notes (any language) with **before/after screenshots**, and deployer notes: modules to upgrade in order, dependencies, migration rehearsal, risks | A 2-week range of a real repo: found a commit that silently reverted another, rehearsed 2 migrations |
| [**odoo-data-importer**](.claude/agents/odoo-data-importer.md) | "Import the client's customers, products and stock from Excel" | Profiling, mapping to real fields, cleaned import files with stable external IDs, test imports to **zero errors**, idempotency and totals verified, data-quality report and production runbook | [`examples/data-importer`](examples/data-importer/): a deliberately messy fictitious export; 0 errors, 296/296 values verified, found that UI re-imports **double opening stock** |

### Documentation and training

| Agent | You ask for… | You get |
|---|---|---|
| [**odoo-training-recorder**](.claude/agents/odoo-training-recorder.md) | "Training videos for Inventory: receipts and adjustments, in French" | Storyboard, one **MP4 per lesson** with narration ([Piper](https://github.com/rhasspy/piper) TTS, offline), `.srt` subtitles, and re-runnable Playwright scripts |
| [**odoo-module-documenter**](.claude/agents/odoo-module-documenter.md) | "A user guide for the Purchase module" | A **Word (.docx) guide**: cover, real TOC, procedures with numbered steps matching numbered screenshot markers, field reference tables built from the source code's help texts, FAQ, glossary, plus a PDF |
| [**odoo-readme-writer**](.claude/agents/odoo-readme-writer.md) | "A README for my custom module" | A **README.md** with badges, features traced to the code, install, configuration and usage, technical tables (models, security, crons, routes) and screenshots stored inside the module |

## Sample outputs (Odoo 19, generated end to end by the agents)

| Training video | Word user guide | Module README |
|---|---|---|
| [![Video title card](docs/media/training-video-title.png)](examples/training-video/) | [![User guide procedure page](docs/media/user-guide-procedure-05.png)](examples/user-guide/) | [![README screenshot: quotation template](examples/readme-writer/sale_management/static/description/screenshots/02-quotation-template-form.png)](examples/readme-writer/sale_management/README.md) |
| [MP4 + SRT, 1:52, 16 narrated steps](examples/training-video/) | [12-page .docx + PDF, 9 figures](examples/user-guide/) | [`sale_management` README, 6 screenshots](examples/readme-writer/sale_management/README.md) |

## How it works

```mermaid
flowchart LR
    U([Your request]) --> A[Agent in Claude Code]
    A -->|read only| S[(Module source:<br/>manifest, models,<br/>views, security)]
    A --> P[Plan: storyboard /<br/>outline / shot list]
    P -->|approval| C[Playwright drives<br/>Odoo in Chromium]
    C --> O{{Overlays: captions,<br/>highlights, numbered badges}}
    O --> R[Screenshots /<br/>video recording]
    R --> B[Build: ffmpeg + Piper<br/>docx library / Markdown]
    B --> V[Self-check: frames,<br/>sync, links, rendered pages]
    V --> D([Deliverable + report<br/>of records created])
```

Design principles built into the agents:

- **Ground truth from the code.** Features, field descriptions and roles come from the module's Python and XML. In testing, an agent corrected a wrong brief because the code showed the feature belonged to another module.
- **Checks its own work.** It views every screenshot, compares extracted video frames with the narration, checks image links, verifies that every named model and field exists, and renders the documents to look at the pages.
- **Safe by default.** Test databases only, credentials from environment variables only, the session cookie deleted after each run, no emails or payments clicked, module source read-only, nothing committed automatically.
- **Re-runnable without AI.** Everything the agents build is ordinary Node.js. Re-record a video after an Odoo upgrade with `node lessons/01-....js`, or rebuild a guide after editing `content/guide.json`.

The [engineering notes](docs/lessons-learned-odoo19.md) cover the Odoo 19 automation pitfalls found and fixed while building these: bus connections that defeat `networkidle`, negative recording offsets for A/V sync, Word COM cleanup, and more.

## Quick start

**Prerequisites:** Claude Code, Node.js 18+, an Odoo 17–19 **test** database (demo data recommended), ffmpeg for videos, Microsoft Word (optional) for the PDF check. The porter, test writer, translator, release-notes and data-importer agents also need an Odoo source tree with its Python venv (to install modules in throwaway databases). Developed on Windows 11 + WSL2; the scripts also run on Linux and macOS.

```bash
git clone https://github.com/AJawaher/claude-odoo-agents.git
cd claude-odoo-agents

# 1. Make the agents available in every project (or keep them in this repo's .claude/agents)
cp .claude/agents/*.md ~/.claude/agents/            # Windows: copy .claude\agents\*.md %USERPROFILE%\.claude\agents\

# 2. Point the agents at this repo's reference implementations
export ODOO_AGENTS_HOME="$PWD"                        # PowerShell: [Environment]::SetEnvironmentVariable("ODOO_AGENTS_HOME",$PWD,"User")

# 3. Voice-over engine (training videos only)
bash tools/setup-piper.sh                             # Windows: powershell -File tools\setup-piper.ps1

# 4. Odoo credentials, read by the scripts and never written to files
export ODOO_URL=http://localhost:8069 ODOO_DB=demo ODOO_USER=admin ODOO_PASSWORD=admin
```

Then, in Claude Code:

```text
Use odoo-training-recorder to make two videos for the Inventory module: receiving goods and an inventory adjustment. Odoo 19, English.
Use odoo-module-documenter to write a user guide for the Purchase module.
Use odoo-readme-writer to write a README for the module in ~/odoo/custom/my_module.
Use odoo-module-porter to port ~/odoo15/custom/my_module to 19.0.
Use odoo-code-reviewer to review ~/odoo19/custom/my_module.
Use odoo-test-writer to write tests for ~/odoo19/custom/my_module.
Use odoo-uat-tester to run the scenarios in uat/sales.xlsx against my test database.
Use odoo-translator to translate my_module into French and Arabic.
Use odoo-release-notes to write release notes for my repo between v1.4.0 and v1.5.0, in French for the client.
Use odoo-data-importer to prepare the import of clients.xlsx (customers and products) into my test database.
```

## Repository layout

```
.claude/agents/          the ten agent definitions (Markdown + YAML front matter)
examples/
  training-video/        narrated MP4 + SRT, storyboard, lesson script, overlay and narration libraries
  user-guide/            .docx + PDF, guide.json content, capture scripts, docx builder, Word checks
  readme-writer/         sale_management README + screenshots, and the capture/verify/preview project
  uat-tester/            UAT runner (Playwright + JSON-RPC), 5 scenarios, evidence, HTML/JSON/JUnit reports
  data-importer/         messy fictitious source files, transform/import/verify/rollback scripts, reports, runbook
tools/                   setup-piper.ps1 / setup-piper.sh (offline TTS, Windows/Linux/macOS)
docs/                    engineering notes and README media
```

## Tech stack

Claude Code subagents · Playwright (Chromium) · Node.js · Piper neural TTS (ONNX, offline) · ffmpeg · `docx` · Microsoft Word COM automation · Markdown / `marked` · Odoo 19 (Python and XML source analysis, JSON-RPC for test data) · PowerShell · WSL2.

## Notes

- Not affiliated with or endorsed by Odoo S.A. "Odoo" is a trademark of Odoo S.A. The screenshots show Odoo's standard **demo data**.
- Piper and its voices are downloaded by the setup scripts and are not redistributed here. See their licenses: [Piper](https://github.com/rhasspy/piper), [voices](https://huggingface.co/rhasspy/piper-voices).
- The narration is synthetic. Have a person listen before publishing training material.
- The field tests above ran on private client modules; only their results are described here, and no client code is included. The data-importer example uses entirely fictitious data.
- Agents propose; people decide. Review ports, tests, translations of legal terms and import runbooks before using them in production.

## License

[MIT](LICENSE)
