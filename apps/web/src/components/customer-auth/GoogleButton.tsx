import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { GoogleButtonView } from "./GoogleButtonView";

/** "Continue with Google" (ADR-055), shown only when the server has it switched on. */
export function GoogleButton({ next }: { next?: string | null }) {
  return googleSignInEnabled() ? <GoogleButtonView next={next} /> : null;
}
