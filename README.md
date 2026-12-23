# Next steps for stopped AutoPay plans

A concept demo by Rahul Sinha.

**Open it:** https://viroinrahul.github.io/RazorpayPrototype/

When a UPI AutoPay payment fails and every retry fails too, a small subscription business cannot tell who has really left and whose payment just failed. In this demo, AI judges each stopped customer and suggests one next step. The merchant decides.

**How it was made:** read the [AI build log](BUILD_LOG.md).

**This is not a Razorpay product.** The merchant, customers, messages and outcomes are invented. AI answers are stored, not live. Nothing is sent or charged.

## What you can do

You are Rajan, the invented owner of a stories app. A small guide at the top leads you through one short journey. You can skip it and try anything.

1. **Home:** how many plans stopped this month.
2. **Next steps:** one suggested step for each customer. Open a customer to see why, what points the other way, and what a fixed rule would do. Approve, edit, reject or undo. Stop the whole queue at any time.
3. **Review:** check the counts, then confirm. You can still stop the messages.
4. **Results:** what happened 30 days later, and where the AI was wrong.
5. **Learning:** choose if the AI should use a note next month.

Anything marked "Demo" is there for the demo only. A real product would not have it.

A refresh resets the demo.

## Run it on your computer

You need Python 3, or any other static web server. There is nothing to install or build.

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly from a folder will not work, because browsers block the data file.

To run the tests, you need Node.js 22 or later:

```
node --test
```

## What is real and what is simulated

| Part | In this demo |
|---|---|
| Safety rules, annoyance risk, pre-selection, message checks and counts | Real code. It runs in your browser on each customer |
| AI answers | Stored. Written earlier by Claude Opus 5.6 with [this prompt](prompts/next_step_v1.md) |
| Merchant, customers and messages | Invented |
| What happens after 30 days | Invented and stored. Your choices decide which outcomes you see |
| Payments, messages and payment links | Not connected to anything |
| ₹2,990 a month | An illustration built on assumptions, not a result |

## Files

| Path | What it holds |
|---|---|
| `js/rules.js` | Every rule before and after the AI |
| `js/state.js` | The merchant's choices, the counts and the 30-day results |
| `js/guide.js` | The guided path |
| `js/views.js`, `js/text.js`, `js/icons.js` | The screens, their words and icons |
| `js/app.js` | Clicks, focus and moving between screens |
| `data/sample_customers.json` | 12 invented customers with stored AI answers |
| `prompts/next_step_v1.md` | The AI prompt and output fields |
| `docs/architecture.md` | How the parts fit, and the design choices |
| `BUILD_LOG.md` | How AI was used to make this, and what was not tested |
| `tests/rules.test.mjs` | Tests for the rules and the counts |

## Limits

- Accuracy is unknown. The AI's judgement has not been tested on real customers. The first test should use past stopped plans with known outcomes.
- The 12 customers were picked to show different cases. They say nothing about how common each case is.
- These limits are starting values, not tested ones: 10 minutes to stop messages, 7 days to wait for a reply, a 60-day longest pause, and 2 or 3 messages for Medium or High risk.
- The fixed rule used for comparison is simple. A stronger rule could also use the last app use.
- Hiding contact details in customer messages covers emails, UPI IDs and long numbers. It would not catch a name typed in a message.
- Suggested notes use fixed wording. One appears after a clear AI mistake, or after three changes for the same reason (a starting value).

## Credits

Idea and product decisions: Rahul Sinha. Code: written with Claude Code (Claude Opus 5.6). The [AI build log](BUILD_LOG.md) shows how AI was used, what it got wrong and who decided what. Fonts: [Inter](https://github.com/rsms/inter) and [Noto Sans Devanagari](https://github.com/notofonts/devanagari), under the SIL Open Font License (see `fonts/`).
