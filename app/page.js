"use client";
import dynamic from "next/dynamic";

const ProgramManager = dynamic(() => import("@/components/ProgramManager"), { ssr: false });

export default function Page() {
  return <ProgramManager />;
}
