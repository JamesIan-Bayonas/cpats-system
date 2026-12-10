# CPATS workflow design

Use this guide when redesigning or reviewing a CPATS queue, dashboard, form, or record detail. Read [AGENTS.md](./AGENTS.md), [FEATURE_IMPLEMENTATION.md](./FEATURE_IMPLEMENTATION.md), and [STATUS.md](./STATUS.md) for workflow constraints and implementation scope.

## Design goal

Staff opening a workspace should be able to answer three questions quickly. Which record needs my attention? What information do I need to act? What happens after I act?

The defense feedback calls for shorter explanations, clearer decisions, more visible new and corrected work, and easier access to content below the fold. Ma'am Joy's Business Office feedback makes scanning and scrolling a priority. The layouts below are starting hypotheses for staff review. Add new panelist references or staff observations as they become available, and label their role and source.

## Start with a staff task

1. Choose one role, one page, and one task, such as “Find a corrected request and read what changed before evaluating it.” Trace its entry, record, evidence, action, and result in the current source. Identify the required fields, permissions, and outcomes before moving controls.
2. Capture the current page with representative data where a browser is available. Record where the next action, request reference, feedback, or status gets lost. Use layouts and screenshots the team supplies to identify specific patterns worth borrowing, such as queue density or action placement.
3. For a substantial layout change, sketch the content order using the same representative record and copy. Compare two arrangements only when they answer a real design question, such as side-by-side review versus stacked review. Explain what each arrangement makes easier to scan and how it reflows on a phone.
4. Implement the agreed or scoped direction with existing CPATS components, typography, spacing, and colors. Show before and after at comparable widths and states. Ask an office representative to attempt the task when one is available. Label any design choice awaiting staff feedback as provisional.

## Layout and writing

- **Use the first screen for work.** Give the page a compact title, show the active queue, form, or record immediately, and place secondary links in the relevant toolbar. For Admin review, keep the provisional online purchase shortcut visible without giving it a full-width introductory block.
- **Keep the selected record identifiable.** Show its reference, office, and current status near the top of the detail. Use a compact list alongside detail where there is room. Stack the list and detail on smaller screens and make it easy to return to the list with selection and filters intact.
- **Put decision evidence near the decision.** Keep justification, evaluator feedback, required fields, and evidence easy to reach. Group optional detail and history under meaningful headings. Signal content below the fold with a visible heading or a clearly named jump link.
- **Use action labels that say what will happen.** Style an outcome choice, a navigation link, and the final submit control according to their purpose. Pair the submit label with the selected outcome. Place the return reason beside the action. Use short helper text only when it clarifies the decision, a requirement, or the next step.
- **Reserve visual emphasis for meaning.** Use status labels, readable timestamps, spacing, and typography to establish hierarchy. Use boxes where they group related content, and badges where they communicate a state. Keep enough space for touch, focus, readable text, and long real records. Use visual examples to choose density before changing shared styles.
- **Keep state and history legible.** Distinguish unread updates, work requiring action, the current status, and a previous office decision. Show history as read-only. Put errors near the affected control and explain how to recover from a stale record or failed submission.
- **Use tighter spacing in decision history.** Keep each timeline label close to its card and use compact spacing for the outcome, saved evidence, and audit details. Let long notes wrap and keep the current status distinct from earlier decisions.

## CPATS scenarios to design against

| Workspace | Test task | What the interface should communicate |
| --- | --- | --- |
| Requesting Office · Track Requests | Open a returned request from a notification, find the evaluator's reason, and start the correction. | Unread update and required action are distinct. Correction opens the same request. Reuse of a declined request opens a new form with the original details. |
| Business Office · Evaluate requests | Find a just-resubmitted request among new submissions and Admin-return follow-ups. | The queue shows why each entry is here and when it arrived in this stage. The selected record exposes its justification, fiscal context, and available outcomes. |
| Admin Office · Review requisitions | Find the decision section, choose Return, and explain what to correct. | The selection and final action are distinct. The reason field is easy to find. Staff can tell the difference between returning the same request and closing it through Decline. |
| Purchasing · Prepare a PO | Choose a payment method and identify the action that saves the PO. | The helper text reads as guidance. The submit label and next step match the selected payment method. |
| Purchasing and Receiving · Prepare RR/MR | Open the correct new form or resume a saved one. | RR and MR have visible names and an explicit choice before a new editor opens. Saved series and revisions remain easy to reach. |

The Business Office's explicit attestations and the Admin Office's authority to decline are separate office decisions. Record the office's direction before changing what staff must attest to or which outcomes are available. Follow the existing approval, notification, correction, and audit rules during layout work.

## Get the human input that matters

For the current and proposed layouts, give a staff member an office task using representative data. State the goal and let them find their route without coaching. Record their first action, any point where they pause or open the wrong control, information they look for, and what they expect to happen after submitting. Ask what information they would need back on the first screen. Capture the role, page, viewport, and exact words when useful. When a staff session is unavailable, record the browser walkthrough as an internal check and retain the open question for staff.

For the first design pilot, use **Admin requisition review** with one active request and one historical decision. Compare whether staff can find the existing online-purchase shortcut, locate the evidence, and explain the difference between Return and Decline. Reuse patterns on Business Office only after checking its different evidence and decision needs.

## Check the rendered result

- At **360 px**, check stacked controls, long text, touch actions, navigation back to the queue, and no page-level horizontal overflow. At **768 px**, check wrapping and access to the selected record. At **1440 px**, inspect queue and detail together and check that the action is easy to locate.
- Use keyboard-only navigation to verify focus order, visible focus, jump targets, and dialog return. Use text as well as color for status cues. Check loading, empty, failed, stale, and read-only states where applicable.
- Run the workflow with isolated fixtures when available. Verify that the same eligible actions, evidence, feedback, and audit outcomes are present. Document which checks ran and which still need browser or staff validation.

## Design references

- **Project context** comes from the [defense feedback](https://chatgpt.com/library?file_id=libfile_a2fb27e74e1c81919cd672a7e8c23b7e&account_id=personal), the [implementation plan](https://chatgpt.com/library?file_id=libfile_169ad0d6faec819189bef0ad25cd9f1b&account_id=personal), current source, and future staff review.
- **Oil UI** is a reference for comparing layouts and reviewing rendered screenshots alongside a task walkthrough. [Upstream skill](https://github.com/oil-oil/oil-ui/blob/main/SKILL.md)
- **Impeccable** is a reference for focused critique, responsive review, and content clarity. [Project documentation](https://github.com/pbakaus/impeccable)
- **Taste Skill** is a reference for critique of generic layouts and reference-led visual exploration. Apply its suggestions where they support the staff task and fit CPATS patterns. [Project documentation](https://github.com/Leonxlnx/taste-skill)
