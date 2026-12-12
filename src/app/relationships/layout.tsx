import DirectorySession from "./DirectorySession";

export default function PeopleLayout({children}:{children:React.ReactNode}) {
  return <DirectorySession>{children}</DirectorySession>;
}
