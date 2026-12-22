"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@makola/ui";

export function NewProductButton() {
  const router = useRouter();
  return (
    <Button variant="primary" icon={<Plus aria-hidden="true" />} onClick={() => router.push("/kitchen/products/new")}>
      New product
    </Button>
  );
}
