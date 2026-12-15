import type { Metadata } from "next";
import ParentPortal from "./ParentPortal";

export const metadata: Metadata = { title: "Family Portal | Future of Music", robots: { index: false, follow: false } };
export default function Page() {
  return <ParentPortal />;
}
