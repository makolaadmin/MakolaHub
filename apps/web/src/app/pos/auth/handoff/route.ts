import { handleHandoff } from "@/lib/auth/handoff-route";

// The target side of a workspace switch (SECURITY §12.4).
export function POST(request: Request) {
  return handleHandoff(request);
}
