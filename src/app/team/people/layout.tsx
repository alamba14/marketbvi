// Admin screen: needs a two-step code this session (the API checks it too).
import { TwoStepGate } from "@/components/TwoStep";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <TwoStepGate what="manage people and access" screen>
      {children}
    </TwoStepGate>
  );
}
