// Admin screen: needs a two-step code this session (the API checks it too).
import { AdminOnly } from "@/components/AdminOnly";
import { TwoStepGate } from "@/components/TwoStep";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <AdminOnly>
      <TwoStepGate what="set up kitchens and vendors" screen>
        {children}
      </TwoStepGate>
    </AdminOnly>
  );
}
