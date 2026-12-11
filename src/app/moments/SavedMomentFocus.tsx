"use client";

import {useEffect} from "react";

// App Router can insert a saved record after the browser processed the fragment.
export default function SavedMomentFocus({id}:{id:string}) {
  useEffect(()=>{
    if(window.location.hash!=="#moment-"+id) return;
    const row=document.getElementById("moment-"+id);
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:"center"});
  },[id]);
  return null;
}
