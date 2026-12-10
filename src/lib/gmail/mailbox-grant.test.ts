import {expect,it,vi} from "vitest";
import {fictionalGmail} from "../../../fixtures/connected-gmail";
import {mailboxGrantReader,type MailboxGrant} from "./mailbox-grant";

it("binds metadata and selected bodies to one account epoch independently of the other account",async()=>{
  const account="archive@example.test",scope={personId:"rowan",mailboxAddress:account,confirmedAddresses:["rowan@example.test"]};
  const grant:MailboxGrant={purpose:"person-correspondence",scope,epoch:"fictional-archive",expires:Date.now()+60000};
  let live:MailboxGrant|null=grant;
  const provider=fictionalGmail(""),message=vi.fn(provider.message);
  const reader=mailboxGrantReader(grant,()=>live,{...provider,message},["s1"],true);
  expect((await reader.headers(scope,20)).messages.length).toBeGreaterThan(0);
  await expect(reader.headers(scope,20)).rejects.toThrow();
  await expect(reader.message("studio@example.test","s1","full")).rejects.toThrow();
  await expect(reader.message(account,"s2","full")).rejects.toThrow();
  await expect(mailboxGrantReader(grant,()=>live,{...provider,message},["s1"],false).message(account,"s1","full")).rejects.toThrow();
  expect(message).not.toHaveBeenCalled();
  await expect(reader.message(account,"s1","full")).rejects.toThrow();
  live={...grant,epoch:"replacement"};
  await expect(reader.profile(account)).rejects.toThrow();
  live=grant;
  const changing=mailboxGrantReader(grant,()=>live,{...provider,message:async(...args)=>{if(args[2]==="full")live=null;return provider.message(...args);}},["s1"],true);
  await changing.message(account,"s1","metadata");
  await expect(changing.message(account,"s1","full")).rejects.toThrow();
  expect(()=>changing.check()).toThrow();
});
