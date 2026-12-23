"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@makola/ui";

export function NewRoleButton() {
  const router = useRouter();
  return (
    <Button variant="action" icon={<Plus aria-hidden="true" />} onClick={() => router.push("/roles/new")}>
      New role
    </Button>
  );
}
