export type AttachedRange = {name:string; start:number; end:number};

/** Track the contiguous imported text through an edit. Text entered before or
 * after the attachment remains in the draft when the attachment is removed. */
export function editedAttachment(range:AttachedRange, before:string, after:string):AttachedRange {
  let first = 0;
  while (first < before.length && first < after.length && before[first] === after[first]) first++;
  let oldEnd = before.length, newEnd = after.length;
  while (oldEnd > first && newEnd > first && before[oldEnd-1] === after[newEnd-1]) { oldEnd--; newEnd--; }
  const delta = after.length-before.length;
  if (oldEnd <= range.start) return {...range,start:range.start+delta,end:range.end+delta};
  if (first >= range.end) return range;
  return {...range,start:Math.min(first,range.start),end:Math.max(newEnd,range.end+delta)};
}

