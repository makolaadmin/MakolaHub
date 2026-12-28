import { EnvError, readServerEnv } from "@makola/config";
import { supabaseServerEnvProblems } from "@makola/database";

// A misconfigured environment stops the server with a readable list of problems
// instead of starting half-configured.
try {
  const env = readServerEnv();
  // A shop server's image is built without its secret key (ADR-157), so it is asked for here.
  if (env.deployment === "site" && env.appEnv !== "development") {
    const problems = supabaseServerEnvProblems(process.env);
    if (problems.length > 0) throw new EnvError(problems);
  }
} catch (error) {
  if (error instanceof EnvError) {
    console.error(
      `\n${error.message}\n\nSee docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §4. Copy .env.example to .env.local at the repository root.\n`,
    );
    process.exit(1);
  }
  throw error;
}
