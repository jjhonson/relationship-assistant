import { randomUUID } from "node:crypto";
import { authorizePlan } from "../home/plan-actions";
import { relationshipToday } from "@/lib/relationship-cadence";

export default function PlanForm() {
  const today=relationshipToday();
  const end=new Date(Date.parse(today)+14*86400000).toISOString().slice(0,10);
  return <details className="ra-tile p-4"><summary>Use an upcoming plan on Home</summary>
    <form action={authorizePlan.bind(null,randomUUID())} className="mt-3 grid gap-3">
      <p className="text-sm">Home considers one plan at a time. Saving a new plan replaces the current one.</p>
      <label>Your plan <input required name="description" maxLength={140} placeholder="I am visiting Lisbon" className="border rounded p-1"/></label>
      <label>Planned date <input type="date" name="day" required min={today} max={end} className="border rounded p-1"/></label>
      <button name="approve" value="yes" className="ra-inline-link underline justify-self-start">Save plan and look for a private connection</button>
    </form></details>;
}
