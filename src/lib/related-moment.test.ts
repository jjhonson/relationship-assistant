import { expect,it } from "vitest";
import { createPersonalMoment } from "./personal-moment";
import { earlierRelatedMoment } from "./related-moment";

const make = (description:string,url="")=>createPersonalMoment({description,url},new Date("2026-01-01T12:00:00Z"));
it("recognizes a named documentary across different reactions without altering either",()=>{
  const a=make('I disliked the guitar documentary “River Strings”.');
  const b=make('The documentary called "River Strings" stayed with me. This time I noticed the sound editing.');
  expect(earlierRelatedMoment(b,[a])).toBe(a);
  expect(b.description).toContain("sound editing");
  expect(a.consideration).toBe("private");
  expect(earlierRelatedMoment(b,[b])).toBeUndefined();
  expect(earlierRelatedMoment(make('I saw the guitar documentary “Forest Strings”.'),[a])).toBeUndefined();
  expect(earlierRelatedMoment(make("I started guitar lessons."),[a])).toBeUndefined();
});
it("compares a bounded set of precise references without fetching them",()=>{
  const a=make("A first reaction.","https://example.test/film?id=1");
  expect(earlierRelatedMoment(make("A second reaction.",a.url),[a])).toBe(a);
  expect(earlierRelatedMoment(make("Another film.","https://example.test/film?id=2"),[a])).toBeUndefined();
  expect(earlierRelatedMoment(make("A second reaction.",a.url),[a,...Array.from({length:80},()=>make("Something else."))])).toBeUndefined();
});
