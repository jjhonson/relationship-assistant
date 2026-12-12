# Design foundation (light-first)

The shared shell uses deep teal navigation, warm ivory surfaces and ember actions. Home, People and You are the primary destinations. Settings holds connection controls. On small screens the destinations sit below the workspace. The geometric portrait for each person is derived from their stable record ID.

Home opens with one composer. Enter a note, ask a question or type a request such as “Prepare for a conversation”. The attention feed combines available dated meetings with supported reasons to connect. With no supported opportunities the feed stays quiet. People retains its separate cumulative search and map. You uses the existing `/moments` route.

Acceptance: keyboard and mobile navigation, visible active section and dataset, honest empty states, long names and context wrap, existing capture/Q&A and draft/attachment/clarification behavior, source links and dismissals, directory search only, List/Map/radius behavior unchanged. Verify with fictional data only. Review actual rendered states and contrast before merge.

# Attention refinement (#101)

Done confirms the specific recorded user-owned commitment; Dismiss hides its suggestion from Home; optional Not important records a separate salience signal without changing the fact; Incorrect commitment retires the observed interpretation with provenance. A guarded mutation rechecks the exact displayed basis. Completion appears in History on the confirmation date, not as a new interaction or the actual completion date. Links inspect saved structured source context, not reconstructed quotes. Default cards show a linked person name, a brief reminder, a question-mark explanation on hover/focus or tap, a one-click dismiss icon, and Done only on user-owned commitments. Optional accuracy and salience feedback and undo appear in a transient post-dismiss receipt, not on every card. The receipt revalidates the entire post-dismiss record and original evidence token; stale feedback is refused. Undo removes only the current neutral suppression. No generalized preference inference, gestures, Gmail reconciliation, raw source retention, new provider calls or unsupported preparation/execution action in this slice.

## People

The map groups people around public city centers. Muted water, warm land, solid country borders and dashed regional boundaries keep attention on the markers. Filled accent circles indicate recorded cities. A dashed outline indicates a possible city, with text in the legend, marker name, city panel and list. The summary gives the filtered denominator. Unmapped reasons stay collapsed until requested. An unresolved person links directly to their home evidence and the existing scoped interaction. A separate action beside an unmapped or possible-city person opens a small inline city field. It closes after confirmation and keeps the map in place.

The map uses a taller frame on narrow screens and a uniform cartographic scale at either width. Zoom and fit controls sit outside the drawing. Arrow keys pan a focused viewport, plus and minus zoom, and the city selector provides a keyboard alternative to choosing a marker. [Geography and fictional acceptance](geography.md)

A birthday can appear within seven days when an unambiguous recorded date has a selected conversation source. Dismissal applies to that occurrence. A routine cadence suggestion can use a dated, attributable plan as its conversation starter. The person’s cadence setting remains separately editable in History.
