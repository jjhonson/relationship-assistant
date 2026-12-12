import {cookies} from "next/headers";
import Link from "next/link";
import {notFound} from "next/navigation";
import {connectedPreview} from "@/lib/connected-plan";
import {introductionOptions} from "@/lib/private-introduction";
import {relationshipToday} from "@/lib/relationship-cadence";
import {listRelationships} from "@/lib/relationship-store";
import IntroductionReview from "../../moments/IntroductionReview";
export default async function IntroductionPage(){
  if (!connectedPreview()) notFound();
  const options=introductionOptions(await listRelationships(),relationshipToday());
  return <div className="ra-task-page"><Link className="ra-back" href="/">‹ Home</Link>
    <h1 className="ra-display">A private introduction</h1>
    {options.length>1 ? <IntroductionReview options={options} previous={(await cookies()).get("ra-fixture-introduction")?.value}/> : <p>No eligible pair of sources.</p>}</div>;
}
