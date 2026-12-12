import {getRelationship} from "@/lib/relationship-store";
import {notFound} from "next/navigation";
import { granolaConnection } from "@/lib/granola/connection";
import {pilotRequested} from "@/lib/granola/mode";
import {pilotConnection} from "@/lib/granola/pilot-connection";
import GranolaPilot from "./GranolaPilot";
import GranolaImport from "./GranolaImport";
export const dynamic="force-dynamic";
export default async function GranolaPage({searchParams}:{searchParams:Promise<{person?:string}>}) {
  if (pilotRequested()) {
    let fixture:boolean|undefined;
    try {fixture=pilotConnection().fixture;} catch { /* No provider or database access on navigation. */ }
    return fixture===undefined ? <section className="p-4"><h1>Granola read-only pilot</h1><p>The private pilot configuration is unavailable.</p></section> :
      <GranolaPilot fixture={fixture}/>;
  }
  let available=false, fictional=false,modeled=false;
  try {const config=granolaConnection();fictional=config.fictional;modeled=!!config.model;available=true;} catch { /* Disabled profiles can inspect status only. */ }
  const {person:id}=await searchParams;
  const person=id ? await getRelationship(id) : null;
  if (id && !person) notFound();
  return <GranolaImport person={person ? {id:person.id,label:person.personLabel} : undefined} available={available} fictional={fictional} modeled={modeled}/>;
}
