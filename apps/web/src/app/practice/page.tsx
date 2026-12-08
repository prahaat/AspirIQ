import type { Metadata } from "next";
import PracticeDemo from "./PracticeDemo";

export const metadata: Metadata = {
  title: "Sample practice",
};

export default function PracticePage() {
  return <PracticeDemo />;
}
