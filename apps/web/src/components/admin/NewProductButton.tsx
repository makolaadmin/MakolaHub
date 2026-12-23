"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@makola/ui";
import { useDivision } from "./useDivision";

export function NewProductButton() {
  const router = useRouter();
  const { path } = useDivision();
  return (
    <Button variant="primary" icon={<Plus aria-hidden="true" />} onClick={() => router.push(path("/products/new"))}>
      New product
    </Button>
  );
}
