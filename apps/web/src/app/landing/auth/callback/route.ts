import { finishGoogleSignIn } from "@/lib/auth/google-callback";

// Return leg of "Continue with Google" (ADR-055). The one-time code is useless
// without the HttpOnly code-verifier cookie set when the customer left.
export function GET(request: Request) {
  return finishGoogleSignIn(request);
}
