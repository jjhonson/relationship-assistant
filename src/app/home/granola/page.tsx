import { granolaConnection } from "@/lib/granola/connection";
import GranolaImport from "./GranolaImport";
export const dynamic="force-dynamic";
export default function GranolaPage() {
  let available=false, fictional=false;
  try {fictional=granolaConnection().fictional;available=true;} catch { /* Disabled profiles can inspect status only. */ }
  return <GranolaImport available={available} fictional={fictional}/>;
}
