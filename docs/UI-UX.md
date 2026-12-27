# UI and UX guidelines

ZWEI uses a mobile-first interface with an adaptive layout for larger screens. The design prioritizes the daily actions, private information and shared activities that users need.

## Research and application

| Principle | Implementation in ZWEI |
| --- | --- |
| Visibility of system status | Text feedback for saves, authentication and product searches. Progress indicators identify the goal and its current value. |
| Match the user's mental model | Five stable, labeled destinations for daily overview, activity, nutrition, shared plans and account settings. |
| Control and freedom | Confirm destructive actions, offer edit and remove controls and keep recovery options accessible. |
| Consistency | Common typography, spacing, surface styles, navigation icons, form controls and primary action colors. |
| Error prevention and recovery | Native input constraints, clear fields, meaningful error messages and explicit confirmation for clearing the calculator. |
| Recognition over recall | Visible tab labels and section shortcuts for longer screens. |
| Efficiency | Quick access to logs, routines, shopping, plans and account settings. |
| Minimalism and hierarchy | A single page heading, clear primary buttons, prominent summary cards and grouped related information. |
| Help | Contextual field hints, empty states and data source links. |
| Accessibility | Keyboard focus indicators, a working skip link, labeled controls, comfortable touch targets and layouts that adapt to narrow screens. |

The accessibility baseline is WCAG 2.2 Level AA, including contrast, keyboard operability, reflow, visible focus and minimum target size. Interactive controls aim for a 48 CSS pixel height where practical. The baseline requires ongoing verification across browsers, devices and assistive technologies.

Errors keep the current screen and the entered values whenever the server has answered. Only a failed connection hides private data, with a clear explanation, automatic reconnection and the unsaved entry restored afterwards. On touch devices, invitations, data exports and calendar files open the system share sheet, with a download as the fallback. Confirmations disappear after a few seconds, while errors stay visible. Existing plans appear before the form for a new one, and a partner's open proposal can be answered from Today.

Account setup is dismissible and can be reopened. Users can increase text size and contrast from Profile. Date planning clearly identifies the device time zone and displays the partner's corresponding time only when they have chosen to share it. The private weight chart places recorded measurements at their actual dates and includes a textual history.

## References

- [Nielsen Norman Group: Ten Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
- [Apple Human Interface Guidelines: Tab Bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WCAG 2.2 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)
- [WCAG 2.2 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow)
