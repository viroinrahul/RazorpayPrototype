# Architecture

## How one customer moves through the system

```
Plan status is "halted" (every retry failed)
        |
Rules before the AI     drop cancelled and paused plans
                        opted out? leave alone, and do not call the AI
                        remove the name and contact details
        |
AI (stored here)        judgement, reasons, evidence against, one step, draft, tone
        |
Rules after the AI      reject broken or disallowed answers
                        check dates and the message
                        set annoyance risk; pre-select Low risk only
        |
Merchant                approve, edit, reject, undo, stop
        |
Outcome after 30 days   saved next to the judgement; mistakes are shown
        |
Note for next month     used only if the merchant accepts it
```

## What the AI does and what code does

| AI | Code |
|---|---|
| Reads messages in Hindi, English or both | Decides who enters the queue |
| Weighs messages, app use and payment history together | Counts messages and sets the lowest possible annoyance risk |
| Suggests one step and drafts the message | Blocks amounts, links and unknown placeholders in a message |
| Says how sure it is and what points the other way | Fills in the price, link and date, and adds the opt-out line |
| Reads the tone, which can only raise the risk | Pre-selects, counts and enforces one message per failed payment |

The AI has no way to send, charge or give a discount. Its answer is only data that the code checks.

## Main choices

- **The higher risk wins.** Code counts messages, and the AI reads the tone. The screen shows the higher level, so the AI can never make a customer look safer to message.
- **A broken answer is never guessed.** The row says "Could not read this one. Please decide yourself." and nothing is selected. No sample customer triggers this. The tests do.
- **Customer text is evidence, not instruction.** The customer Harish shows an attempt to give the AI orders. The prompt says to ignore it, the row is never pre-selected, and the AI has no power to act on it.
- **Undo clears a choice completely.** The customer goes back to "Not decided", so nothing happens by accident.
- **Mistakes are calculated.** "We got Imran wrong" comes from comparing "has left" judgements with payments. If you reject Imran, the demo no longer claims to know the outcome.

## Code

Plain HTML, CSS and JavaScript modules. No framework, build step, server, database, key, cookie or tracking. `rules.js` and `state.js` never touch the page, so the tests can run them directly. `views.js` turns the current state into HTML, and `app.js` is the only file that changes the state after a click. All paths are relative, so the site works from a subfolder on GitHub Pages.

The sample file also holds risk levels and fixed-rule results that were calculated earlier. The app does not use them. The tests compare them with what `rules.js` calculates.

## Open questions for a real version

- Razorpay can pause only `active` plans ([docs](https://razorpay.com/docs/payments/subscriptions/faqs.md)). Here, a pause means a hold in this queue and in the merchant's app.
- Razorpay's pages differ on what happens when a customer cancels a UPI mandate: `cancelled` ([FAQ](https://razorpay.com/docs/payments/subscriptions/faqs.md)), or a failed debit that can end in `halted` ([retries](https://razorpay.com/docs/payments/subscriptions/payment-retries.md)). No sample customer uses this case.
- App access while a plan is stopped is decided by the merchant's app.
