"use client";
import { DemoSignIn } from "@/components/demo/DemoSignIn";
import { RealSignIn } from "@/components/RealSignIn";
import { dataSource } from "@/lib/supabase";

export default function SignIn() {
  return dataSource === "supabase" ? <RealSignIn /> : <DemoSignIn />;
}
